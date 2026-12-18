import { randomBytes } from 'node:crypto';
import type { AiLevel, MarkedCard, RoundState, RuleSet } from '@6chong/game-core';
import {
  aiThinkDelayMs,
  applyPass,
  applyPlay,
  applyTimeout,
  createRound,
  decideFirstLead,
  decideMove,
  dealRound,
  seedCommitOf,
  toPlayerView,
} from '@6chong/game-core';
import type {
  RoomDto,
  SeatDto,
  ServerEventPayloads,
  ServerEventType,
  SnapshotDto,
  SeatViewDto,
} from '@6chong/protocol';
import { createId, MAX_SEATS, MIN_HUMANS_MULTI } from '@6chong/shared';
import type { AppConfig } from '../../common/config';
import { fail } from '../../common/errors';
import type { AppLogger } from '../../infra/logger.service';
import type { PersistenceService } from '../../infra/persistence/persistence.service';
import type {
  MatchRecord,
  RoomRecord,
  RoundRecord,
  RoundResultRecord,
} from '../../infra/persistence/types';
import type {
  RoomEventRecord,
  RoomRuntimeSnapshot,
  SnapshotService,
} from '../../infra/snapshot.service';
import type { Principal } from '../auth/auth.service';
import { AI_PROFILES, aiProfileById, aiProfileByLevel } from './ai-profiles';
import type { PendingTakeoverState, RoomState, SeatState } from './room.types';

export type ActorEvent = { seq: number; t: ServerEventType; d: unknown; to?: string };
export type EmitFn = (roomId: string, event: ActorEvent) => void;

export type ActorDeps = {
  config: AppConfig;
  persistence: PersistenceService;
  snapshots: SnapshotService;
  logger: AppLogger;
  ruleSet: RuleSet;
  emit: EmitFn;
};

/** 从 Redis 快照恢复 Actor 时带入的运行时状态（见 SnapshotService）。 */
export type RestorePayload = {
  round?: RoundState | null;
  idempotency?: Array<[string, number]>;
  events?: RoomEventRecord[];
};

const AI_LINES = ['这把稳了', '别急，慢慢出', '好牌', '再想想', '过'];
const IDEMPOTENCY_LIMIT = 64;
const EVENT_BUFFER_LIMIT = 200;

/**
 * RoomActor：每个房间一个串行状态机（01 文档 §4.1）。
 * - 所有写操作进同一队列，保证 seq 单调、无并发写；
 * - AI/计时器/落库都通过队列或异步 side-channel，不阻塞主流程；
 * - 手牌只存在于 state.round.hands，视图按座位裁剪。
 */
export class RoomActor {
  private queue: Promise<unknown> = Promise.resolve();
  private events: ActorEvent[] = [];
  private idempotency = new Map<string, number>();
  private turnTimer: NodeJS.Timeout | null = null;
  private aiTimer: NodeJS.Timeout | null = null;
  private nextRoundTimer: NodeJS.Timeout | null = null;
  private trusteeTimers = new Map<string, NodeJS.Timeout>();
  private ownerTransferTimer: NodeJS.Timeout | null = null;
  private round: RoundState | null = null;
  private disposed = false;
  /** DB 写入串行链：保证 rooms → matches → rounds → round_results 的外键顺序 */
  private dbChain: Promise<unknown> = Promise.resolve();

  constructor(
    readonly state: RoomState,
    private readonly deps: ActorDeps,
    restored?: RestorePayload,
  ) {
    // 兼容旧快照：pendingTakeovers 是本轮新增字段
    if (!Array.isArray(this.state.pendingTakeovers)) this.state.pendingTakeovers = [];
    if (restored?.round) this.round = restored.round;
    if (restored?.idempotency) {
      for (const [key, ts] of restored.idempotency) this.idempotency.set(key, ts);
    }
    if (restored?.events) {
      // 事件流按 seq 恢复；t 在存储层是 string，回到 Actor 内按协议事件类型使用
      this.events = [...restored.events]
        .sort((a, b) => a.seq - b.seq)
        .slice(-EVENT_BUFFER_LIMIT) as unknown as ActorEvent[];
    }
  }

  /* ------------------------------ 队列 ------------------------------ */

  run<T>(fn: () => T | Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimers();
    for (const timer of this.trusteeTimers.values()) clearTimeout(timer);
    this.trusteeTimers.clear();
  }

  /* ------------------------------ 读取 ------------------------------ */

  seatOfUser(userId: string): SeatState | null {
    return this.state.seats.find((seat) => seat.userId === userId) ?? null;
  }

  get seq(): number {
    return this.state.seq;
  }

  get roomId(): string {
    return this.state.id;
  }

  handOf(seatNo: number): number[] {
    return this.round ? [...(this.round.hands[seatNo] ?? [])] : [];
  }

  eventsSince(lastSeq: number): ActorEvent[] {
    return this.events.filter((event) => event.seq > lastSeq);
  }

  snapshot(seatNo: number | null): SnapshotDto {
    const seats = this.state.seats.slice(0, MAX_SEATS).map((seat) => this.toSeatView(seat));
    return {
      room: {
        id: this.state.id,
        code: this.state.code,
        status: this.state.status,
        mode: this.state.config.mode,
        ruleSetId: this.state.ruleSetId,
        ruleVersion: this.state.ruleVersion,
        bgmPresetId: this.state.config.bgmPresetId,
        plannedRounds: this.state.config.plannedRounds,
        playerCount: this.state.config.playerCount,
        baseScore: this.state.config.baseScore,
        allowVoice: this.state.config.allowVoice,
        ownerId: this.state.ownerId,
        minHumans: this.minHumans,
      },
      seats,
      match: this.state.matchId
        ? {
            id: this.state.matchId,
            roundNo: this.state.roundNo,
            status: this.state.matchStatus ?? 'PLAYING',
            plannedRounds: this.state.config.plannedRounds,
          }
        : null,
      round: this.round
        ? {
            roundNo: this.round.roundNo,
            phase: this.round.phase,
            turnSeat: this.round.turnSeat,
            deadlineAt: this.round.deadlineAt,
            leadCombo: this.round.leadCombo,
            leadSeat: this.round.leadSeat,
            passedSeats: this.round.passedSeats,
            finishOrder: this.round.finishOrder,
            seedCommit: this.round.seedCommit,
            markedCard: this.round.markedCard,
          }
        : null,
      scores: this.state.scores.map((totalPoints, seat) => ({
        seatNo: seat,
        team: seat % 2,
        totalPoints,
      })),
      rounds: this.state.rounds,
      self: seatNo === null ? null : { seatNo, hand: this.handOf(seatNo) },
      watcher: seatNo === null,
      seq: this.state.seq,
    };
  }

  toRoomDto(): RoomDto {
    return {
      id: this.state.id,
      code: this.state.code,
      status: this.state.status,
      ownerId: this.state.ownerId,
      mode: this.state.config.mode,
      ruleSetId: this.state.ruleSetId,
      ruleVersion: this.state.ruleVersion,
      playerCount: this.state.config.playerCount,
      plannedRounds: this.state.config.plannedRounds,
      baseScore: this.state.config.baseScore,
      bgmPresetId: this.state.config.bgmPresetId,
      allowVoice: this.state.config.allowVoice,
      aiFill: this.state.config.aiFill,
      minHumans: this.minHumans,
      seats: this.state.seats.map((seat) => this.toSeatDto(seat)),
      currentMatchId: this.state.matchId,
      roundNo: this.state.roundNo,
      createdAt: this.state.createdAt,
    };
  }

  private toSeatView(seat: SeatState): SeatViewDto {
    return {
      seatNo: seat.seatNo,
      team: seat.team,
      occupantType: seat.occupantType,
      userId: seat.userId,
      nickname: seat.nickname,
      avatarUrl: seat.avatarUrl,
      ready: seat.ready,
      online: seat.online,
      trustee: seat.trustee,
      isOwner: seat.isOwner,
      isBench: seat.isBench,
      totalPoints: this.state.scores[seat.seatNo] ?? 0,
      handCount: this.round && seat.seatNo < this.round.playerCount
        ? this.round.hands[seat.seatNo]?.length ?? 0
        : null,
      aiLevel: seat.aiLevel,
      pendingTakeover: this.pendingTakeoverOf(seat.seatNo),
    };
  }

  private pendingTakeoverOf(seatNo: number): {
    userId: string;
    nickname: string;
    effectiveRound: number;
  } | null {
    const pending = this.state.pendingTakeovers.find((item) => item.seatNo === seatNo);
    if (!pending) return null;
    return {
      userId: pending.userId,
      nickname: pending.nickname,
      effectiveRound: pending.effectiveRound,
    };
  }

  /** M2 好友房至少 2 名真人；M1 单人房 1 人即可 */
  private get minHumans(): number {
    return this.state.config.mode === 'solo' ? 1 : MIN_HUMANS_MULTI;
  }

  private toSeatDto(seat: SeatState): SeatDto {
    return {
      ...this.toSeatView(seat),
      aiProfileId: seat.aiProfileId,
    };
  }

  /* ------------------------------ 座位命令 ------------------------------ */

  join(user: Principal, seatNo?: number): Promise<void> {
    return this.run(() => this.doJoin(user, seatNo));
  }

  /** 开局前状态：WAITING/READY/MATCH_END 都允许座位与 AI 调整 */
  private get isPreGame(): boolean {
    const status = this.state.status;
    return status === 'WAITING' || status === 'READY' || status === 'MATCH_END';
  }

  private doJoin(user: Principal, seatNo?: number): void {
    const existing = this.seatOfUser(user.userId);
    if (existing) {
      if (seatNo !== undefined && seatNo !== existing.seatNo) {
        if (this.isPreGame) {
          this.moveSeat(existing, seatNo);
        } else {
          this.doTakeover(user, seatNo);
          return;
        }
      }
      this.setOnline(user.userId, true);
      this.emit('room.snapshot', null);
      this.broadcastSeat(existing.seatNo);
      return;
    }
    if (this.state.status === 'CLOSED') fail('ROOM_CLOSED', '房间已关闭');
    if (
      this.state.status === 'PLAYING' ||
      this.state.status === 'SETTLING' ||
      this.state.status === 'ROUND_END'
    ) {
      // 对局中进房：指定 AI 座位则申请接管（下一轮生效），否则以观战身份进房
      if (seatNo !== undefined) {
        this.doTakeover(user, seatNo);
        return;
      }
      this.emit('room.snapshot', null);
      return;
    }
    const target =
      seatNo !== undefined && this.state.seats[seatNo]?.occupantType !== 'human'
        ? this.state.seats[seatNo]
        : this.findFreeSeat();
    if (!target) fail('ROOM_FULL', '房间已满');
    if (target.occupantType === 'ai') this.replaceAiWithHuman(target, user, false);
    else this.occupySeat(target, user, false);
    this.emit('room.snapshot', null);
    this.broadcastSeat(target.seatNo);
    void this.persistRoom();
  }

  sit(user: Principal, seatNo: number): Promise<void> {
    return this.run(() => {
      const seat = this.state.seats[seatNo];
      if (!seat) fail('VALIDATION_FAILED', '座位号不合法');
      if (this.state.status === 'CLOSED') fail('ROOM_CLOSED', '房间已关闭');
      const existing = this.seatOfUser(user.userId);
      if (existing && existing.seatNo === seatNo) return;
      if (
        this.state.status === 'PLAYING' ||
        this.state.status === 'SETTLING' ||
        this.state.status === 'ROUND_END'
      ) {
        // 对局中只能接管 AI 座位，且下一轮生效
        if (seat.occupantType === 'ai' && !existing) {
          this.doTakeover(user, seatNo);
          return;
        }
        fail('ROOM_STARTED', '对局已开始，不可换座');
      }
      if (seat.occupantType === 'human') fail('SEAT_OCCUPIED', '该座位已被占用');
      if (seat.occupantType === 'ai') {
        if (existing) this.clearSeat(existing);
        this.replaceAiWithHuman(seat, user, existing?.isOwner ?? false);
      } else if (existing) {
        this.moveSeat(existing, seatNo);
      } else {
        this.occupySeat(seat, user, this.state.ownerId === user.userId);
      }
      this.emit('room.snapshot', null);
      this.broadcastSeat(seatNo);
      void this.persistRoom();
    });
  }

  /**
   * 接管 AI 座位：等待态立即替换；对局中登记为待生效，下一轮发牌前生效，
   * 并保留该座位已累计的队伍分（PRD F3-4）。
   */
  takeover(user: Principal, seatNo: number): Promise<'immediate' | 'pending'> {
    return this.run(() => this.doTakeover(user, seatNo));
  }

  private doTakeover(user: Principal, seatNo: number): 'immediate' | 'pending' {
    const seat = this.state.seats[seatNo];
    if (!seat) fail('VALIDATION_FAILED', '座位号不合法');
    if (this.state.status === 'CLOSED') fail('ROOM_CLOSED', '房间已关闭');
    if (seat.occupantType === 'human') fail('SEAT_OCCUPIED', '该座位已是真人');
    const existing = this.seatOfUser(user.userId);
    if (existing) fail('ALREADY_SEATED', '你已在座位上，无需接管');
    if (seat.occupantType === 'empty') fail('SEAT_EMPTY', '空位请直接入座');
    const waiting = this.isPreGame;
    if (waiting) {
      this.replaceAiWithHuman(seat, user, false);
      this.emit('room.snapshot', null);
      this.broadcastSeat(seatNo);
      void this.persistRoom();
      return 'immediate';
    }
    if (this.state.pendingTakeovers.some((item) => item.seatNo === seatNo)) {
      fail('SEAT_OCCUPIED', '该座位已有玩家申请接管');
    }
    if (this.state.pendingTakeovers.some((item) => item.userId === user.userId)) {
      fail('VALIDATION_FAILED', '你已申请接管一个座位，请等待下一轮生效');
    }
    const pending: PendingTakeoverState = {
      seatNo,
      userId: user.userId,
      nickname: user.nickname,
      avatarUrl: null,
      requestedAt: new Date().toISOString(),
      effectiveRound: this.state.roundNo + 1,
    };
    this.state.pendingTakeovers.push(pending);
    this.emit('room.takeover.pending', {
      seatNo,
      userId: user.userId,
      nickname: user.nickname,
      effectiveRound: pending.effectiveRound,
    });
    this.emit('room.snapshot', null);
    this.broadcastSeat(seatNo);
    void this.persistRoom();
    return 'pending';
  }

  /** 房主踢人：等待态清座，对局中该座位转 AI 托管并保留累计分 */
  kick(user: Principal, seatNo: number): Promise<string | null> {
    return this.run(() => {
      this.requireOwner(user.userId);
      const seat = this.state.seats[seatNo];
      if (!seat) fail('VALIDATION_FAILED', '座位号不合法');
      if (seat.occupantType !== 'human' || !seat.userId) fail('SEAT_EMPTY', '该座位没有真人');
      if (seat.userId === user.userId) fail('VALIDATION_FAILED', '不能踢出自己');
      const kickedUserId = seat.userId;
      const playing =
        this.state.status === 'PLAYING' ||
        this.state.status === 'SETTLING' ||
        this.state.status === 'ROUND_END';
      if (playing) {
        this.convertSeatToAi(seat);
      } else {
        this.clearSeat(seat);
      }
      // 该用户的待生效接管申请一并撤销
      this.state.pendingTakeovers = this.state.pendingTakeovers.filter(
        (item) => item.userId !== kickedUserId,
      );
      this.emit('auth.kicked', { reason: 'owner_kicked' }, kickedUserId);
      this.emit('room.snapshot', null);
      this.broadcastSeat(seatNo);
      void this.persistRoom();
      if (playing) this.scheduleTurn();
      return kickedUserId;
    });
  }

  /** 房主移交 */
  transferOwner(user: Principal, seatNo: number): Promise<void> {
    return this.run(() => {
      this.requireOwner(user.userId);
      const seat = this.state.seats[seatNo];
      if (!seat) fail('VALIDATION_FAILED', '座位号不合法');
      if (seat.occupantType !== 'human' || !seat.userId) fail('SEAT_EMPTY', '只能移交给在座真人');
      if (seat.userId === this.state.ownerId) return;
      this.applyOwner(seat);
      void this.persistRoom();
    });
  }

  stand(user: Principal): Promise<void> {
    return this.run(() => {
      if (!this.isPreGame) fail('ROOM_STARTED', '开局后不可起座，可选择托管');
      const seat = this.seatOfUser(user.userId);
      if (!seat) fail('SEAT_EMPTY', '你还没有入座');
      this.clearSeat(seat);
      this.emit('room.snapshot', null);
      this.broadcastSeat(seat.seatNo);
      void this.persistRoom();
    });
  }

  ready(user: Principal, ready: boolean): Promise<void> {
    return this.run(() => {
      const seat = this.seatOfUser(user.userId);
      if (!seat) fail('SEAT_EMPTY', '请先入座');
      if (seat.occupantType !== 'human') fail('SEAT_NOT_OWNED', 'AI 座位无需准备');
      seat.ready = ready;
      this.recomputeStatus();
      this.broadcastSeat(seat.seatNo);
      void this.persistRoom();
    });
  }

  fillAi(user: Principal, seatNo: number, action: 'fill' | 'remove', profileId?: string): Promise<void> {
    return this.run(() => {
      this.requireOwner(user.userId);
      const seat = this.state.seats[seatNo];
      if (!seat) fail('VALIDATION_FAILED', '座位号不合法');
      if (!this.isPreGame) {
        fail('ROOM_STARTED', '开局后不可增减 AI');
      }
      if (action === 'remove') {
        if (seat.occupantType !== 'ai') fail('SEAT_EMPTY', '该座位不是 AI');
        this.clearSeat(seat);
      } else {
        if (seat.occupantType !== 'empty') fail('SEAT_OCCUPIED', '该座位已被占用');
        const used = this.state.seats
          .filter((s) => s.occupantType === 'ai' && s.aiProfileId)
          .map((s) => s.aiProfileId as string);
        // 指定了档案就用指定档案，但同桌不能重名；被占用时自动换一个未使用的
        const requested = aiProfileById(profileId);
        const profile =
          requested && !used.includes(requested.id)
            ? requested
            : aiProfileByLevel(this.state.config.aiLevel as AiLevel, used);
        this.state.seats[seatNo] = {
          ...seat,
          occupantType: 'ai',
          aiProfileId: profile.id,
          nickname: profile.name,
          avatarUrl: profile.avatarUrl,
          aiLevel: profile.level,
          ready: true,
          online: true,
          trustee: false,
          userId: null,
          isOwner: false,
          joinedAt: new Date().toISOString(),
        };
      }
      this.recomputeStatus();
      this.emit('room.snapshot', null);
      this.broadcastSeat(seatNo);
      void this.persistRoom();
    });
  }

  resume(user: Principal): Promise<void> {
    return this.run(() => {
      const seat = this.seatOfUser(user.userId);
      if (!seat) fail('SEAT_EMPTY', '你还没有入座');
      seat.trustee = false;
      this.setOnline(user.userId, true);
      this.emit('room.snapshot', null);
      this.broadcastSeat(seat.seatNo);
      if (this.state.status === 'PLAYING') this.scheduleTurn();
    });
  }

  leave(user: Principal): Promise<void> {
    return this.run(() => {
      // 撤销该用户尚未生效的 AI 接管申请
      const pendingSeats = this.state.pendingTakeovers
        .filter((item) => item.userId === user.userId)
        .map((item) => item.seatNo);
      if (pendingSeats.length > 0) {
        this.state.pendingTakeovers = this.state.pendingTakeovers.filter(
          (item) => item.userId !== user.userId,
        );
        for (const seatNo of pendingSeats) this.broadcastSeat(seatNo);
        this.emit('room.snapshot', null);
      }
      const seat = this.seatOfUser(user.userId);
      if (!seat) {
        if (pendingSeats.length > 0) void this.persistRoom();
        return;
      }
      if (this.state.status === 'PLAYING') {
        seat.trustee = true;
        seat.online = false;
        this.broadcastSeat(seat.seatNo);
        this.emit('room.snapshot', null);
        this.scheduleTurn();
        if (seat.isOwner) this.scheduleOwnerTransfer();
        return;
      }
      this.clearSeat(seat);
      this.emit('room.snapshot', null);
      this.broadcastSeat(seat.seatNo);
      void this.persistRoom();
    });
  }

  updateSettings(user: Principal, patch: { bgmPresetId?: string; allowVoice?: boolean }): Promise<void> {
    return this.run(() => {
      this.requireOwner(user.userId);
      if (patch.bgmPresetId !== undefined) this.state.config.bgmPresetId = patch.bgmPresetId;
      if (patch.allowVoice !== undefined) {
        if (!this.isPreGame) fail('ROOM_STARTED', '开局后不可修改语音开关');
        this.state.config.allowVoice = patch.allowVoice;
      }
      this.emit('bgm.changed', { presetId: this.state.config.bgmPresetId ?? '', tracks: [] });
      this.emit('room.snapshot', null);
      void this.persistRoom();
    });
  }

  dissolve(user: Principal): Promise<void> {
    return this.run(() => {
      this.requireOwner(user.userId);
      this.state.status = 'CLOSED';
      if (this.state.matchId && this.state.matchStatus === 'PLAYING') {
        this.state.matchStatus = 'ABORTED';
        const matchId = this.state.matchId;
        const endedAt = new Date().toISOString();
        this.enqueueDb(
          () => this.deps.persistence.port.updateMatch(matchId, { status: 'ABORTED', endedAt }),
          'updateMatch(ABORTED)',
        );
      }
      this.clearTimers();
      this.emit('room.closed', { reason: 'owner_dissolved' });
      void this.deps.snapshots.deleteRoom(this.state.id).catch(() => undefined);
      void this.persistRoom();
    });
  }

  /* ------------------------------ 开局 ------------------------------ */

  start(user: Principal): Promise<void> {
    return this.run(() => {
      this.requireOwner(user.userId);
      if (this.state.status === 'PLAYING' || this.state.status === 'SETTLING') {
        fail('ROOM_STARTED', '对局已开始');
      }
      const check = this.canStart();
      if (!check.ok) fail(check.code, check.reason);
      this.startMatch();
    });
  }

  private canStart(): { ok: true } | { ok: false; code: 'NOT_ENOUGH_PLAYERS' | 'NOT_ALL_READY'; reason: string } {
    const active = this.state.seats.slice(0, this.state.config.playerCount);
    const empty = active.filter((seat) => seat.occupantType === 'empty').length;
    if (empty > 0) {
      return { ok: false, code: 'NOT_ENOUGH_PLAYERS', reason: `还差 ${empty} 人，可用 AI 补位后开局` };
    }
    const humans = this.state.seats.filter(
      (seat) => seat.occupantType === 'human' && seat.seatNo < this.state.config.playerCount,
    );
    if (humans.length < this.minHumans) {
      return {
        ok: false,
        code: 'NOT_ENOUGH_PLAYERS',
        reason: `好友房至少需要 ${this.minHumans} 名真人，还差 ${this.minHumans - humans.length} 人`,
      };
    }
    const notReady = humans.filter((seat) => !seat.ready && !seat.isOwner);
    if (notReady.length > 0) {
      return { ok: false, code: 'NOT_ALL_READY', reason: '还有玩家未准备' };
    }
    return { ok: true };
  }

  private startMatch(): void {
    this.state.matchId = createId();
    this.state.matchSeq += 1;
    this.state.matchStatus = 'PLAYING';
    this.state.roundNo = 0;
    this.state.rounds = [];
    this.state.scores = Array.from({ length: MAX_SEATS }, () => 0);
    const seed = randomBytes(32);
    this.state.seedHex = seed.toString('hex');
    this.state.seedCommit = seedCommitOf(seed);
    this.state.status = 'PLAYING';
    for (const seat of this.state.seats) seat.ready = true;
    this.emit('room.started', {
      matchId: this.state.matchId,
      roundNo: 1,
      dealerSeat: 0,
    });
    this.emit('room.snapshot', null);
    this.persistMatch();
    void this.persistRoom();
    this.startRound();
  }

  private startRound(): void {
    if (!this.state.matchId || !this.state.seedHex) return;
    // 上一轮登记的接管申请在发牌前生效，避免中途换手牌
    this.applyPendingTakeovers();
    const roundNo = this.state.roundNo + 1;
    const playerCount = this.state.config.playerCount;
    const rule = this.deps.ruleSet.config;
    const seed = Buffer.from(this.state.seedHex, 'hex');
    const deal = dealRound(
      seed,
      this.state.matchId,
      roundNo,
      playerCount,
      rule.deck.decks,
      rule.deck.dealMode,
    );

    // 首出权（§6.2）：首局亮牌持有者；第 2 局起由上一局大贡首出
    let markedCard: MarkedCard | null = null;
    if (roundNo === 1 && deal.markedCardId !== null && deal.markedSeat !== null) {
      markedCard = { cardId: deal.markedCardId, seat: deal.markedSeat };
    }
    const leadSeat = decideFirstLead({
      roundNo,
      firstLead: rule.turn.firstLead,
      firstLeadNextRounds: rule.turn.firstLeadNextRounds,
      markedSeat: rule.deck.markedCard.enabled ? deal.markedSeat : null,
      lastDazhongSeat: this.state.lastDazhongSeat,
    });

    this.state.roundNo = roundNo;
    this.state.roundId = createId();
    this.state.status = 'PLAYING';
    this.round = createRound({
      roundNo,
      hands: deal.hands,
      leadSeat,
      seedCommit: deal.seedCommit,
      ruleVersion: this.state.ruleVersion,
      deadlineAt: Date.now() + rule.turn.turnTimeoutSec * 1000,
      markedCard,
    });

    this.emit('game.round.started', {
      roundNo,
      leadSeat,
      dealerSeat: leadSeat,
      seedCommit: deal.seedCommit,
      markedCard,
    });
    this.recordEvent('game.round.started', {
      roundNo,
      leadSeat,
      dealerSeat: leadSeat,
      seedCommit: deal.seedCommit,
      markedCard,
    });
    this.emit('game.dealt', {
      hand: [],
      handCounts: deal.hands.map((hand) => hand.length),
      roundNo,
      markedCard,
    });
    // 审计事件只记张数，绝不落他人手牌
    this.recordEvent('game.dealt', {
      roundNo,
      handCounts: deal.hands.map((hand) => hand.length),
    });
    this.emitTurn();
    this.emit('room.snapshot', null);
    this.scheduleTurn();
    void this.persistRound(leadSeat);
  }

  /* ------------------------------ 出牌 ------------------------------ */

  play(user: Principal, cards: number[], cmdId: string): Promise<void> {
    return this.run(() => {
      const seat = this.requirePlayingSeat(user.userId);
      if (this.replayIfDuplicate(seat.seatNo, cmdId)) return;
      if (!this.round) fail('ROUND_NOT_PLAYING', '本轮不在出牌阶段');
      const result = applyPlay(this.round, seat.seatNo, cards, this.deps.ruleSet, Date.now());
      if (!result.ok) fail(result.error.code, result.error.message);
      this.round = result.value.state;
      const combo = result.value.combo;
      this.emit('game.played', {
        seatNo: seat.seatNo,
        combo: { rank: combo.rank, count: combo.count },
        remaining: this.round.hands[seat.seatNo]?.length ?? 0,
      });
      this.recordEvent('game.played', { seatNo: seat.seatNo, combo, cards });
      if (result.value.roundOver) {
        this.settle();
        return;
      }
      this.emitTurn();
      this.scheduleTurn();
      this.maybeAiSay(seat.seatNo);
    });
  }

  pass(user: Principal, cmdId: string): Promise<void> {
    return this.run(() => {
      const seat = this.requirePlayingSeat(user.userId);
      if (this.replayIfDuplicate(seat.seatNo, cmdId)) return;
      if (!this.round) fail('ROUND_NOT_PLAYING', '本轮不在出牌阶段');
      const result = applyPass(this.round, seat.seatNo, this.deps.ruleSet, Date.now());
      if (!result.ok) fail(result.error.code, result.error.message);
      this.round = result.value.state;
      this.emit('game.passed', { seatNo: seat.seatNo });
      this.recordEvent('game.passed', { seatNo: seat.seatNo });
      this.emitTurn();
      this.scheduleTurn();
    });
  }

  hint(user: Principal): Promise<Array<{ rank: string; count: number; cards: number[] }>> {
    return this.run(() => {
      const seat = this.seatOfUser(user.userId);
      if (!seat) fail('SEAT_EMPTY', '请先入座');
      if (!this.round || this.round.phase !== 'PLAYING') fail('ROUND_NOT_PLAYING', '当前不能出牌');
      if (this.round.turnSeat !== seat.seatNo) fail('NOT_YOUR_TURN', '还没轮到你');
      return this.deps.ruleSet
        .hint(toPlayerView(this.round, seat.seatNo))
        .map((item) => ({ rank: item.combo.rank, count: item.combo.count, cards: item.cards }));
    });
  }

  chat(user: Principal, text: string): Promise<void> {
    return this.run(() => {
      const seat = this.seatOfUser(user.userId);
      this.emit('chat.message', {
        seatNo: seat?.seatNo ?? null,
        userId: user.userId,
        text: text.slice(0, 200),
        voice: false,
      });
    });
  }

  /* ------------------------------ 结算 ------------------------------ */

  private settle(): void {
    if (!this.round) return;
    const round = this.round;
    round.phase = 'SETTLED';
    const teams = Array.from({ length: round.playerCount }, (_, seat) =>
      this.deps.ruleSet.seatTeam(seat),
    );
    const score = this.deps.ruleSet.scoreRound({
      ruleVersion: this.state.ruleVersion,
      teams,
      finishOrder: round.finishOrder,
      seats: this.state.seats
        .slice(0, round.playerCount)
        .map((seat) => ({
          seatNo: seat.seatNo,
          isAi: seat.occupantType === 'ai',
          userId: seat.userId ?? undefined,
        })),
      playerCount: round.playerCount,
      config: {
        ...this.deps.ruleSet.config.score,
        baseScore: this.state.config.baseScore,
      },
    });

    const results = score.perSeat.map((row) => ({
      seatNo: row.seatNo,
      team: row.team === 'A' ? 0 : 1,
      finishRank: row.finishRank,
      isDazhong: row.isDazhong,
      isCaught: row.isCaught,
      deltaPoints: row.deltaPoints,
      reasons: row.reasons,
    }));

    for (const row of score.perSeat) {
      this.state.scores[row.seatNo] = (this.state.scores[row.seatNo] ?? 0) + row.deltaPoints;
    }
    this.state.lastDazhongSeat = round.finishOrder[0] ?? null;
    this.state.status = this.state.roundNo >= this.state.config.plannedRounds ? 'MATCH_END' : 'ROUND_END';
    this.state.rounds.push({
      roundNo: round.roundNo,
      finishOrder: [...round.finishOrder],
      results,
    });
    const seedReveal = this.state.seedHex ?? '';
    round.seedReveal = seedReveal;

    this.emit('game.round.ended', {
      roundNo: round.roundNo,
      finishOrder: round.finishOrder,
      results,
      seedReveal,
      dao: score.dao,
      pattern: score.pattern,
      patternName: score.patternName,
    });
    this.emit('score.updated', {
      scores: this.state.scores.map((totalPoints, seat) => ({ seatNo: seat, team: seat % 2, totalPoints })),
    });

    if (this.state.status === 'MATCH_END') {
      this.finishMatch();
    } else {
      this.nextRoundTimer = setTimeout(() => {
        void this.run(() => this.startRound());
      }, this.deps.config.ROUND_INTERVAL_MS);
    }
    this.recordEvent('game.round.ended', { roundNo: round.roundNo, finishOrder: round.finishOrder });
    void this.persistSettle(round, score.perSeat);
    void this.persistRoom();
    this.clearTurnTimers();
  }

  private finishMatch(): void {
    // 局间申请接管的真人直接落座，下一场可直接参与
    this.applyPendingTakeovers();
    this.state.matchStatus = 'FINISHED';
    const teamScores: [number, number] = [0, 0];
    for (let seat = 0; seat < this.state.config.playerCount; seat += 1) {
      teamScores[seat % 2] = this.state.scores[seat] ?? 0;
    }
    const winnerTeam = teamScores[0] === teamScores[1] ? null : teamScores[0] > teamScores[1] ? 0 : 1;
    this.emit('game.match.ended', {
      winnerTeam,
      scores: this.state.scores.map((totalPoints, seat) => ({ seatNo: seat, team: seat % 2, totalPoints })),
    });
    this.recordEvent('game.match.ended', { winnerTeam, scores: this.state.scores });
    if (this.state.matchId) {
      const matchId = this.state.matchId;
      const endedAt = new Date().toISOString();
      const seedReveal = this.state.seedHex;
      this.enqueueDb(
        () =>
          this.deps.persistence.port.updateMatch(matchId, {
            status: 'FINISHED',
            winnerTeam,
            seedReveal,
            endedAt,
          }),
        'updateMatch(FINISHED)',
      );
    }
  }

  /* ------------------------------ 计时 / AI ------------------------------ */

  private emitTurn(): void {
    if (!this.round || this.round.turnSeat === null) return;
    this.emit('game.turn', {
      seatNo: this.round.turnSeat,
      deadlineAt: this.round.deadlineAt ?? 0,
      leadCombo: this.round.leadCombo,
    });
  }

  private isAiControlled(seatNo: number): boolean {
    const seat = this.state.seats[seatNo];
    return Boolean(seat && (seat.occupantType === 'ai' || seat.trustee));
  }

  private scheduleTurn(): void {
    this.clearTurnTimers();
    if (this.disposed || !this.round || this.round.phase !== 'PLAYING') return;
    const seatNo = this.round.turnSeat;
    if (seatNo === null) return;
    const timeoutMs = Math.max(1000, this.deps.ruleSet.config.turn.turnTimeoutSec * 1000);
    this.turnTimer = setTimeout(() => {
      void this.run(() => this.autoAct(seatNo, 'timeout'));
    }, timeoutMs);
    if (this.isAiControlled(seatNo)) {
      const level = (this.state.seats[seatNo]?.aiLevel as AiLevel) ?? 'skilled';
      const delay = Math.min(aiThinkDelayMs(level), timeoutMs - 500);
      this.aiTimer = setTimeout(() => {
        void this.run(() => this.autoAct(seatNo, 'ai'));
      }, Math.max(300, delay));
    }
  }

  private autoAct(seatNo: number, reason: 'ai' | 'timeout'): void {
    if (!this.round || this.round.phase !== 'PLAYING' || this.round.turnSeat !== seatNo) return;
    const view = toPlayerView(this.round, seatNo);
    if (reason === 'ai') {
      const level = (this.state.seats[seatNo]?.aiLevel as AiLevel) ?? 'skilled';
      const decision = decideMove(view, this.deps.ruleSet, level);
      if (decision.cards.length > 0) {
        const result = applyPlay(this.round, seatNo, decision.cards, this.deps.ruleSet, Date.now());
        if (result.ok) {
          this.round = result.value.state;
          this.emit('game.played', {
            seatNo,
            combo: { rank: result.value.combo.rank, count: result.value.combo.count },
            remaining: this.round.hands[seatNo]?.length ?? 0,
          });
          this.recordEvent('game.played', {
            seatNo,
            combo: result.value.combo,
            auto: 'ai',
          });
          if (result.value.roundOver) {
            this.settle();
            return;
          }
          this.emitTurn();
          this.scheduleTurn();
          this.maybeAiSay(seatNo);
          return;
        }
      }
      if (this.round.leadCombo === null) return;
      const passed = applyPass(this.round, seatNo, this.deps.ruleSet, Date.now());
      if (passed.ok) {
        this.round = passed.value.state;
        this.emit('game.passed', { seatNo });
        this.recordEvent('game.passed', { seatNo, auto: 'ai' });
        this.emitTurn();
        this.scheduleTurn();
      }
      return;
    }

    const auto = applyTimeout(this.round, seatNo, this.deps.ruleSet, Date.now());
    if (!auto) return;
    this.round = auto.state;
    this.emit('game.timeout', { seatNo, autoAction: auto.action });
    this.recordEvent('game.timeout', { seatNo, autoAction: auto.action });
    if (auto.action === 'play') {
      const combo = auto.state.leadCombo;
      this.emit('game.played', {
        seatNo,
        combo: { rank: combo?.rank ?? '', count: combo?.count ?? 0 },
        remaining: auto.state.hands[seatNo]?.length ?? 0,
      });
      this.recordEvent('game.played', {
        seatNo,
        combo: combo ?? null,
        auto: 'timeout',
      });
    } else {
      this.emit('game.passed', { seatNo });
      this.recordEvent('game.passed', { seatNo, auto: 'timeout' });
    }
    if (auto.state.phase === 'SETTLED') {
      this.settle();
      return;
    }
    this.emitTurn();
    this.scheduleTurn();
  }

  private maybeAiSay(seatNo: number): void {
    const seat = this.state.seats[seatNo];
    if (!seat || seat.occupantType !== 'ai') return;
    if (Math.random() > 0.12) return;
    this.emit('ai.said', {
      seatNo,
      text: AI_LINES[Math.floor(Math.random() * AI_LINES.length)],
    });
  }

  private clearTurnTimers(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.aiTimer) clearTimeout(this.aiTimer);
    this.turnTimer = null;
    this.aiTimer = null;
  }

  private clearTimers(): void {
    this.clearTurnTimers();
    if (this.nextRoundTimer) clearTimeout(this.nextRoundTimer);
    this.nextRoundTimer = null;
    this.clearOwnerTransferTimer();
  }

  /* ------------------------------ 在线状态 ------------------------------ */

  setOnline(userId: string, online: boolean): void {
    const seat = this.seatOfUser(userId);
    if (!seat) return;
    seat.online = online;
    if (online) {
      seat.trustee = false;
      const timer = this.trusteeTimers.get(userId);
      if (timer) clearTimeout(timer);
      this.trusteeTimers.delete(userId);
      if (seat.isOwner) this.clearOwnerTransferTimer();
    } else {
      const timer = setTimeout(() => {
        void this.run(() => {
          seat.trustee = true;
          this.broadcastSeat(seat.seatNo);
          this.scheduleTurn();
        });
      }, this.deps.config.TRUSTEE_AFTER_MS);
      this.trusteeTimers.set(userId, timer);
      if (seat.isOwner) this.scheduleOwnerTransfer();
    }
    this.broadcastSeat(seat.seatNo);
  }

  markDisconnected(userId: string): Promise<void> {
    return this.run(() => this.setOnline(userId, false));
  }

  markConnected(userId: string): Promise<void> {
    return this.run(() => {
      this.setOnline(userId, true);
      this.emit('room.snapshot', null);
    });
  }

  /* ------------------------------ 内部工具 ------------------------------ */

  private requireOwner(userId: string): void {
    if (this.state.ownerId !== userId) fail('NOT_ROOM_OWNER', '只有房主可以操作');
  }

  private requirePlayingSeat(userId: string): SeatState {
    const seat = this.seatOfUser(userId);
    if (!seat) fail('SEAT_EMPTY', '请先入座');
    if (this.state.status !== 'PLAYING') fail('ROUND_NOT_PLAYING', '当前不在对局中');
    if (seat.seatNo >= this.state.config.playerCount) fail('SEAT_NOT_OWNED', '候补席不参与本局');
    if (seat.trustee) fail('SEAT_NOT_OWNED', '已进入托管，请先收回座位');
    return seat;
  }

  private replayIfDuplicate(seatNo: number, cmdId: string): boolean {
    const key = `${seatNo}:${cmdId}`;
    if (this.idempotency.has(key)) return true;
    this.idempotency.set(key, Date.now());
    if (this.idempotency.size > IDEMPOTENCY_LIMIT * MAX_SEATS) {
      const first = this.idempotency.keys().next().value;
      if (first) this.idempotency.delete(first);
    }
    return false;
  }

  private findFreeSeat(): SeatState | null {
    const active = this.state.seats.find(
      (seat) => seat.seatNo < this.state.config.playerCount && seat.occupantType === 'empty',
    );
    if (active) return active;
    return this.state.seats.find((seat) => seat.occupantType === 'empty') ?? null;
  }

  private occupySeat(seat: SeatState, user: Principal, isOwner: boolean): void {
    seat.occupantType = 'human';
    seat.userId = user.userId;
    seat.nickname = user.nickname;
    seat.avatarUrl = null;
    seat.ready = isOwner;
    seat.online = true;
    seat.trustee = false;
    seat.aiProfileId = null;
    seat.aiLevel = null;
    seat.isOwner = isOwner;
    seat.joinedAt = new Date().toISOString();
    seat.isBench = seat.seatNo >= this.state.config.playerCount;
    this.recomputeStatus();
  }

  /** AI 座位被真人接管：保留该座位累计分，只替换占用者信息 */
  private replaceAiWithHuman(seat: SeatState, user: Principal, isOwner: boolean): void {
    seat.occupantType = 'human';
    seat.userId = user.userId;
    seat.nickname = user.nickname;
    seat.avatarUrl = null;
    seat.ready = isOwner;
    seat.online = true;
    seat.trustee = false;
    seat.aiProfileId = null;
    seat.aiLevel = null;
    seat.isOwner = isOwner;
    seat.joinedAt = new Date().toISOString();
    seat.isBench = seat.seatNo >= this.state.config.playerCount;
    // 接管后该座位的累计分保持不变（scores 按座位存储）
    this.state.pendingTakeovers = this.state.pendingTakeovers.filter(
      (item) => item.seatNo !== seat.seatNo || item.userId !== user.userId,
    );
    this.recomputeStatus();
  }

  /** 真人座位转 AI（踢人或长时间离线托管） */
  private convertSeatToAi(seat: SeatState): void {
    const used = this.state.seats
      .filter((item) => item.occupantType === 'ai' && item.aiProfileId)
      .map((item) => item.aiProfileId as string);
    const own = aiProfileById(seat.aiProfileId ?? undefined);
    const profile =
      own && !used.includes(own.id)
        ? own
        : aiProfileByLevel(this.state.config.aiLevel as AiLevel, used);
    seat.occupantType = 'ai';
    seat.userId = null;
    seat.aiProfileId = profile.id;
    seat.nickname = profile.name;
    seat.avatarUrl = profile.avatarUrl;
    seat.aiLevel = profile.level;
    seat.ready = true;
    seat.online = true;
    seat.trustee = false;
    seat.isOwner = false;
    seat.joinedAt = new Date().toISOString();
    this.state.pendingTakeovers = this.state.pendingTakeovers.filter(
      (item) => item.seatNo !== seat.seatNo,
    );
  }

  /** 把待生效的接管申请落到座位上（发牌前/结算后调用） */
  private applyPendingTakeovers(): void {
    if (this.state.pendingTakeovers.length === 0) return;
    const pending = [...this.state.pendingTakeovers];
    this.state.pendingTakeovers = [];
    let changed = false;
    for (const item of pending) {
      const seat = this.state.seats[item.seatNo];
      if (!seat || seat.seatNo >= this.state.config.playerCount) continue;
      if (seat.occupantType !== 'ai') continue;
      seat.occupantType = 'human';
      seat.userId = item.userId;
      seat.nickname = item.nickname;
      seat.avatarUrl = item.avatarUrl;
      seat.ready = true;
      seat.online = true;
      seat.trustee = false;
      seat.aiProfileId = null;
      seat.aiLevel = null;
      seat.isOwner = false;
      seat.joinedAt = item.requestedAt;
      this.broadcastSeat(seat.seatNo);
      changed = true;
    }
    if (changed) {
      this.emit('room.snapshot', null);
      void this.persistRoom();
    }
  }

  /** 房主标记切换（主动移交/自动移交共用） */
  private applyOwner(seat: SeatState): void {
    if (!seat.userId) fail('SEAT_EMPTY', '只能移交给在座真人');
    for (const item of this.state.seats) item.isOwner = false;
    seat.isOwner = true;
    this.state.ownerId = seat.userId;
    this.clearOwnerTransferTimer();
    this.emit('room.owner.changed', { ownerId: this.state.ownerId, seatNo: seat.seatNo });
    this.emit('room.snapshot', null);
    for (const item of this.state.seats) this.broadcastSeat(item.seatNo);
    void this.persistRoom();
  }

  private scheduleOwnerTransfer(): void {
    this.clearOwnerTransferTimer();
    this.ownerTransferTimer = setTimeout(() => {
      void this.run(() => this.autoTransferOwner());
    }, this.deps.config.OWNER_TRANSFER_MS);
  }

  private clearOwnerTransferTimer(): void {
    if (this.ownerTransferTimer) clearTimeout(this.ownerTransferTimer);
    this.ownerTransferTimer = null;
  }

  /** 房主离线超过 OWNER_TRANSFER_MS：移交给最早入座的在线真人（PRD F2-4） */
  private autoTransferOwner(): void {
    this.ownerTransferTimer = null;
    const current = this.state.seats.find((seat) => seat.userId === this.state.ownerId);
    if (current && current.online) return;
    const candidates = this.state.seats
      .filter(
        (seat) =>
          seat.occupantType === 'human' &&
          seat.userId !== null &&
          seat.userId !== this.state.ownerId,
      )
      .sort((a, b) => (a.joinedAt ?? '').localeCompare(b.joinedAt ?? ''));
    const next = candidates.find((seat) => seat.online) ?? candidates[0];
    if (!next) return;
    this.applyOwner(next);
  }

  private moveSeat(from: SeatState, seatNo: number): void {
    const target = this.state.seats[seatNo];
    if (!target || target.occupantType !== 'empty') fail('SEAT_OCCUPIED', '目标座位不可用');
    const snapshot: SeatState = { ...target, occupantType: 'human' };
    snapshot.userId = from.userId;
    snapshot.nickname = from.nickname;
    snapshot.avatarUrl = from.avatarUrl;
    snapshot.ready = from.ready;
    snapshot.online = from.online;
    snapshot.isOwner = from.isOwner;
    snapshot.joinedAt = from.joinedAt;
    snapshot.isBench = seatNo >= this.state.config.playerCount;
    this.clearSeat(from);
    this.state.seats[seatNo] = snapshot;
    this.recomputeStatus();
  }

  private clearSeat(seat: SeatState): void {
    this.state.seats[seat.seatNo] = {
      seatNo: seat.seatNo,
      team: seat.team,
      occupantType: 'empty',
      userId: null,
      aiProfileId: null,
      nickname: null,
      avatarUrl: null,
      ready: false,
      online: false,
      trustee: false,
      isOwner: false,
      isBench: seat.seatNo >= this.state.config.playerCount,
      joinedAt: null,
      aiLevel: null,
    };
    if (this.state.ownerId === seat.userId) {
      const nextOwner = this.state.seats.find((s) => s.occupantType === 'human');
      if (nextOwner) {
        this.state.ownerId = nextOwner.userId as string;
        nextOwner.isOwner = true;
      }
    }
    this.recomputeStatus();
  }

  private recomputeStatus(): void {
    if (this.state.status === 'PLAYING' || this.state.status === 'SETTLING' || this.state.status === 'CLOSED') {
      return;
    }
    if (this.state.status === 'ROUND_END' || this.state.status === 'MATCH_END') return;
    const active = this.state.seats.slice(0, this.state.config.playerCount);
    const filled = active.every((seat) => seat.occupantType !== 'empty');
    const humans = this.state.seats.filter((seat) => seat.occupantType === 'human');
    const allReady = humans.every((seat) => seat.ready || seat.isOwner);
    this.state.status = filled && allReady && humans.length > 0 ? 'READY' : 'WAITING';
  }

  private broadcastSeat(seatNo: number): void {
    const seat = this.state.seats[seatNo];
    if (!seat) return;
    this.emit('room.seat.updated', {
      seatNo,
      occupantType: seat.occupantType,
      userId: seat.userId,
      nickname: seat.nickname,
      ready: seat.ready,
      online: seat.online,
      trustee: seat.trustee,
      isOwner: seat.isOwner,
      totalPoints: this.state.scores[seatNo] ?? 0,
      pendingTakeover: this.pendingTakeoverOf(seatNo),
    });
  }

  private emit<T extends ServerEventType>(
    t: T,
    d: ServerEventPayloads[T],
    to?: string,
  ): void {
    this.state.seq += 1;
    const event: ActorEvent = { seq: this.state.seq, t, d, ...(to ? { to } : {}) };
    this.events.push(event);
    if (this.events.length > EVENT_BUFFER_LIMIT) this.events.shift();
    this.deps.emit(this.state.id, event);
    // 事件流 + 快照都是异步旁路：写失败不影响对局，但会打日志便于排查恢复问题
    void this.appendStream(event);
    void this.saveSnapshot();
  }

  private recordEvent(type: string, payload: unknown): void {
    void this.deps.persistence.port
      .appendEvent({
        roomId: this.state.id,
        matchId: this.state.matchId,
        roundId: this.state.roundId,
        seq: this.state.seq,
        type,
        actorSeat: null,
        payload,
        ruleVersion: this.state.ruleVersion,
        createdAt: new Date().toISOString(),
      })
      .catch(() => undefined);
  }

  /** 供 Redis 快照使用的完整运行时状态（含机密手牌），与客户端快照严格分离。 */
  runtimeSnapshot(): RoomRuntimeSnapshot {
    return {
      v: 1,
      seq: this.state.seq,
      savedAt: Date.now(),
      room: this.state,
      round: this.round,
      idempotency: [...this.idempotency.entries()],
    };
  }

  private async saveSnapshot(): Promise<void> {
    if (this.state.status === 'CLOSED') return;
    try {
      await this.deps.snapshots.saveRoom(this.state.id, this.runtimeSnapshot());
    } catch (error) {
      this.deps.logger.warn({ roomId: this.state.id, error: String(error) }, 'saveSnapshot failed');
    }
  }

  private async appendStream(event: ActorEvent): Promise<void> {
    try {
      await this.deps.snapshots.appendEvent(this.state.id, {
        seq: event.seq,
        t: event.t,
        d: event.d,
      });
    } catch (error) {
      this.deps.logger.warn({ roomId: this.state.id, error: String(error) }, 'appendEvent failed');
    }
  }

  /**
   * 重启恢复后重建计时器：进行中的回合重新排超时/AI 决策，轮间休息重新排下一轮。
   * 超时时间已过时 setTimeout 会立即触发兜底动作，不会卡房。
   */
  restoreTimers(): void {
    if (this.disposed) return;
    if (this.state.status === 'PLAYING' && this.round && this.round.phase === 'PLAYING') {
      this.scheduleTurn();
      return;
    }
    if (this.state.status === 'ROUND_END' && this.state.matchId) {
      this.nextRoundTimer = setTimeout(() => {
        void this.run(() => this.startRound());
      }, Math.max(200, this.deps.config.ROUND_INTERVAL_MS));
    }
  }

  private toRoomRecord(): RoomRecord {
    return {
      id: this.state.id,
      code: this.state.code,
      ownerId: this.state.ownerId,
      status: this.state.status,
      mode: this.state.config.mode,
      ruleSetId: this.state.ruleSetId,
      ruleVersion: this.state.ruleVersion,
      playerCount: this.state.config.playerCount,
      plannedRounds: this.state.config.plannedRounds,
      baseScore: this.state.config.baseScore,
      bgmPresetId: this.state.config.bgmPresetId,
      allowVoice: this.state.config.allowVoice,
      aiFill: this.state.config.aiFill,
      aiLevel: this.state.config.aiLevel,
      currentMatchId: this.state.matchId,
      roundNo: this.state.roundNo,
      seats: this.state.seats.map((seat) => ({
        seatNo: seat.seatNo,
        team: seat.team,
        occupantType: seat.occupantType,
        userId: seat.userId,
        aiProfileId: seat.aiProfileId,
        nickname: seat.nickname,
        avatarUrl: seat.avatarUrl,
        ready: seat.ready,
        online: seat.online,
        trustee: seat.trustee,
        isOwner: seat.isOwner,
      })),
      createdAt: this.state.createdAt,
    };
  }

  /**
   * 所有 DB 写按调用顺序串成一条链：rooms 行必须先于 matches 行（外键），
   * rounds 又依赖 matches。链上单条失败只告警，不影响对局与后续写入。
   */
  private enqueueDb(task: () => Promise<void>, label: string): void {
    this.dbChain = this.dbChain.then(task).catch((error: unknown) => {
      this.deps.logger.warn({ roomId: this.state.id, error: String(error) }, `${label} failed`);
    });
  }

  private persistRoom(): void {
    const record = this.toRoomRecord();
    this.enqueueDb(() => this.deps.persistence.port.saveRoom(record), 'saveRoom');
  }

  private persistMatch(): void {
    if (!this.state.matchId) return;
    const record: MatchRecord = {
      id: this.state.matchId,
      roomId: this.state.id,
      roomCode: this.state.code,
      mode: this.state.config.mode,
      seqNo: this.state.matchSeq,
      ruleSetId: this.state.ruleSetId,
      ruleVersion: this.state.ruleVersion,
      plannedRounds: this.state.config.plannedRounds,
      status: 'PLAYING',
      seedCommit: this.state.seedCommit ?? '',
      seedReveal: null,
      winnerTeam: null,
      startedAt: new Date().toISOString(),
      endedAt: null,
    };
    const room = this.toRoomRecord();
    this.enqueueDb(async () => {
      // 先落 rooms，避免 matches_room_id_fkey 冲突（开局前房间写入是异步的）
      await this.deps.persistence.port.saveRoom(room);
      await this.deps.persistence.port.createMatch(record);
    }, 'createMatch');
  }

  private persistRound(leadSeat: number): void {
    if (!this.state.matchId || !this.state.roundId || !this.round) return;
    const record: RoundRecord = {
      id: this.state.roundId,
      matchId: this.state.matchId,
      roundNo: this.round.roundNo,
      dealerSeat: leadSeat,
      status: 'PLAYING',
      seedCommit: this.round.seedCommit,
      seedReveal: null,
      finishOrder: [],
      startedAt: new Date().toISOString(),
      endedAt: null,
      results: [],
    };
    this.enqueueDb(() => this.deps.persistence.port.createRound(record), 'createRound');
  }

  private persistSettle(
    round: RoundState,
    perSeat: Array<{
      seatNo: number;
      team: 'A' | 'B';
      deltaPoints: number;
      reasons: string[];
      finishRank: number | null;
      isDazhong: boolean;
      isCaught: boolean;
    }>,
  ): void {
    if (!this.state.matchId || !this.state.roundId) return;
    const results: RoundResultRecord[] = perSeat.map((row) => {
      const seat = this.state.seats[row.seatNo];
      return {
        seatNo: row.seatNo,
        team: row.team === 'A' ? 0 : 1,
        userId: seat?.userId ?? null,
        isAi: seat?.occupantType === 'ai',
        finishRank: row.finishRank,
        isDazhong: row.isDazhong,
        isCaught: row.isCaught,
        deltaPoints: row.deltaPoints,
        reasons: row.reasons,
      };
    });
    const scores = this.state.scores
      .slice(0, round.playerCount)
      .map((totalPoints, seatNo) => ({
        matchId: this.state.matchId as string,
        seatNo,
        team: seatNo % 2,
        userId: this.state.seats[seatNo]?.userId ?? null,
        totalPoints,
        roundsPlayed: round.roundNo,
      }));
    const roundId = this.state.roundId;
    const endedAt = new Date().toISOString();
    this.enqueueDb(
      () =>
        this.deps.persistence.port.settleRound(
          roundId,
          {
            status: 'SETTLED',
            finishOrder: round.finishOrder,
            seedReveal: round.seedReveal,
            endedAt,
          },
          results,
          scores,
        ),
      'settleRound',
    );
  }
}

export function createEmptySeats(playerCount: number): SeatState[] {
  return Array.from({ length: MAX_SEATS }, (_, seatNo) => ({
    seatNo,
    team: (seatNo % 2) as 0 | 1,
    occupantType: 'empty',
    userId: null,
    aiProfileId: null,
    nickname: null,
    avatarUrl: null,
    ready: false,
    online: false,
    trustee: false,
    isOwner: false,
    isBench: seatNo >= playerCount,
    joinedAt: null,
    aiLevel: null,
  }));
}

export function defaultAiName(level: string): string {
  return AI_PROFILES.find((p) => p.difficulty === level)?.name ?? AI_PROFILES[0].name;
}

