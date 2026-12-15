import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createRuleSet, hasRuleSet } from '@6chong/game-core';
import type { CreateRoomInput } from '@6chong/protocol';
import { createId, createRoomCode, MAX_SEATS } from '@6chong/shared';
import { APP_CONFIG, type AppConfig } from '../../common/config';
import { fail } from '../../common/errors';
import { AppLogger } from '../../infra/logger.service';
import { PersistenceService } from '../../infra/persistence/persistence.service';
import { SnapshotService } from '../../infra/snapshot.service';
import type { Principal } from '../auth/auth.service';
import {
  createEmptySeats,
  RoomActor,
  type ActorEvent,
  type RestorePayload,
} from './room-actor';
import type { RoomState } from './room.types';

type EventSink = (roomId: string, event: ActorEvent) => void;

/**
 * RoomManager：房间生命周期与路由（01 文档 §3）。
 * 负责邀请码唯一、规则包选择、用户唯一房间约束，并把事件交给 Gateway 广播。
 * 启动时从 Redis 快照恢复进行中的房间（进程重启后玩家可直接续上）。
 */
@Injectable()
export class RoomManager implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RoomManager.name);
  private readonly rooms = new Map<string, RoomActor>();
  private readonly codeIndex = new Map<string, string>();
  private readonly userRoom = new Map<string, string>();
  private eventSink: EventSink | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly persistence: PersistenceService,
    private readonly snapshots: SnapshotService,
    private readonly appLogger: AppLogger,
  ) {}

  setEventSink(sink: EventSink): void {
    this.eventSink = sink;
  }

  async onModuleInit(): Promise<void> {
    await this.restoreRooms();
  }

  /**
   * 从快照恢复房间：Redis 里每个 room:{id}:state 都带 seq、座位、比分与当前轮手牌，
   * 进程重启后重建 Actor（含幂等表与事件缓冲），无需玩家重开房。
   */
  private async restoreRooms(): Promise<void> {
    if (this.snapshots.driver === 'memory') return;
    let ids: string[];
    try {
      ids = await this.snapshots.listRoomIds();
    } catch (error) {
      this.logger.warn(`读取房间快照失败，跳过恢复: ${String(error)}`);
      return;
    }
    let restored = 0;
    for (const roomId of ids) {
      try {
        const snapshot = await this.snapshots.loadRoom(roomId);
        if (!snapshot?.room || snapshot.room.status === 'CLOSED') {
          await this.snapshots.deleteRoom(roomId);
          continue;
        }
        const state = snapshot.room;
        if (!hasRuleSet(state.ruleSetId, state.ruleVersion)) {
          this.logger.warn(`规则包不可用，跳过恢复 room=${roomId} ${state.ruleSetId}@${state.ruleVersion}`);
          continue;
        }
        const events = await this.snapshots.listEvents(roomId);
        const payload: RestorePayload = {
          round: snapshot.round,
          idempotency: snapshot.idempotency ?? [],
          events,
        };
        const actor = this.buildActor(state, this.ruleSetFor(state), payload);
        this.register(actor);
        actor.restoreTimers();
        restored += 1;
      } catch (error) {
        this.logger.warn(`恢复房间失败 room=${roomId}: ${String(error)}`);
      }
    }
    if (restored > 0) {
      this.logger.log(`从 ${this.snapshots.driver} 快照恢复 ${restored} 个房间`);
    }
  }

  private ruleSetFor(state: RoomState) {
    return createRuleSet(state.ruleSetId, state.ruleVersion, {
      table: { players: state.config.playerCount },
      turn: { turnTimeoutSec: Math.round(this.config.TURN_TIMEOUT_MS / 1000) },
    });
  }

  private buildActor(state: RoomState, ruleSet: ReturnType<typeof createRuleSet>, restore?: RestorePayload): RoomActor {
    return new RoomActor(
      state,
      {
        config: this.config,
        persistence: this.persistence,
        snapshots: this.snapshots,
        logger: this.appLogger,
        ruleSet,
        emit: (roomId, event) => this.eventSink?.(roomId, event),
      },
      restore,
    );
  }

  private register(actor: RoomActor): void {
    this.rooms.set(actor.state.id, actor);
    this.codeIndex.set(actor.state.code, actor.state.id);
    for (const seat of actor.state.seats) {
      if (seat.occupantType === 'human' && seat.userId) {
        this.userRoom.set(seat.userId, actor.state.id);
      }
    }
  }

  onModuleDestroy(): void {
    for (const room of this.rooms.values()) room.dispose();
    this.rooms.clear();
    this.codeIndex.clear();
    this.userRoom.clear();
  }

  get size(): number {
    return this.rooms.size;
  }

  async createRoom(owner: Principal, input: CreateRoomInput): Promise<RoomActor> {
    if (!hasRuleSet(input.ruleSetId, input.ruleVersion)) {
      fail('RULE_VERSION_MISMATCH', `规则包不可用: ${input.ruleSetId}@${input.ruleVersion}`);
    }
    // 沈阳六冲固定 6 人满座（规则文档 §3.3 / §11.5），不接受 2-5 人局
    const ruleSet = createRuleSet(input.ruleSetId, input.ruleVersion, {
      table: { players: MAX_SEATS },
      turn: { turnTimeoutSec: Math.round(this.config.TURN_TIMEOUT_MS / 1000) },
    });
    const playerCount = ruleSet.config.table.players;

    let code = createRoomCode();
    for (let i = 0; i < 12 && this.codeIndex.has(code); i += 1) code = createRoomCode();
    if (this.codeIndex.has(code)) fail('INTERNAL', '房间号生成失败，请重试');

    const state: RoomState = {
      id: createId(),
      code,
      ownerId: owner.userId,
      status: 'WAITING',
      ruleSetId: input.ruleSetId,
      ruleVersion: input.ruleVersion,
      config: {
        mode: input.mode,
        playerCount,
        plannedRounds: input.plannedRounds,
        baseScore: input.baseScore,
        aiFill: input.aiFill,
        allowVoice: input.allowVoice,
        aiLevel: input.aiLevel,
        bgmPresetId: input.bgmPresetId ?? null,
      },
      seats: createEmptySeats(playerCount),
      seq: 0,
      matchId: null,
      matchSeq: 0,
      matchStatus: null,
      roundNo: 0,
      scores: Array.from({ length: MAX_SEATS }, () => 0),
      rounds: [],
      seedHex: null,
      seedCommit: null,
      lastDazhongSeat: null,
      pendingTakeovers: [],
      roundId: null,
      createdAt: new Date().toISOString(),
    };

    const actor = this.buildActor(state, ruleSet);
    this.register(actor);

    // 房主坐 0 号位
    await actor.sit(owner, 0);

    const plan = input.seats ?? [];
    for (const item of plan) {
      if (item.seat === 0) continue;
      if (!state.seats[item.seat]) continue;
      if (item.type === 'ai') {
        await actor.fillAi(owner, item.seat, 'fill', item.aiProfileId);
      }
    }

    if (input.mode === 'solo') {
      // 单人房：AI 占满其余参与座位并立即开局（PRD M1）
      for (let seat = 1; seat < playerCount; seat += 1) {
        if (state.seats[seat].occupantType === 'empty') {
          await actor.fillAi(owner, seat, 'fill', undefined);
        }
      }
      await actor.start(owner);
    }

    this.logger.log(`room created code=${code} id=${state.id} mode=${input.mode} players=${playerCount}`);
    return actor;
  }

  getActor(idOrCode: string): RoomActor {
    const byId = this.rooms.get(idOrCode);
    if (byId) return byId;
    const id = this.codeIndex.get(idOrCode);
    const actor = id ? this.rooms.get(id) : undefined;
    if (!actor) fail('ROOM_NOT_FOUND', '房间不存在或已解散');
    return actor;
  }

  getActorIfExists(idOrCode: string): RoomActor | null {
    return this.rooms.get(idOrCode) ?? this.rooms.get(this.codeIndex.get(idOrCode) ?? '') ?? null;
  }

  listRooms(): string[] {
    return [...this.rooms.keys()];
  }

  /** 该用户正在参与、且已开局的 Actor */
  activeActorsOfUser(userId: string): RoomActor[] {
    return [...this.rooms.values()].filter(
      (actor) => actor.state.matchId !== null && actor.seatOfUser(userId) !== null,
    );
  }

  /** 按 matchId 找到仍存活的内存 Actor（用于未落库前查询实时比分/玩家） */
  findActorByMatch(matchId: string): RoomActor | null {
    for (const actor of this.rooms.values()) {
      if (actor.state.matchId === matchId) return actor;
    }
    return null;
  }

  roomIdOfUser(userId: string): string | null {
    return this.userRoom.get(userId) ?? null;
  }

  assertNotInOtherRoom(userId: string, roomId: string): void {
    const current = this.userRoom.get(userId);
    if (current && current !== roomId) fail('ALREADY_IN_ROOM', '你已在其他房间，请先离开');
  }

  bindUser(userId: string, roomId: string): void {
    this.userRoom.set(userId, roomId);
  }

  unbindUser(userId: string, roomId: string): void {
    if (this.userRoom.get(userId) === roomId) this.userRoom.delete(userId);
  }

  /** 玩家加入：先校验唯一房间，再交给 Actor 串行处理 */
  async join(idOrCode: string, user: Principal, seatNo?: number): Promise<RoomActor> {
    const actor = this.getActor(idOrCode);
    this.assertNotInOtherRoom(user.userId, actor.roomId);
    await actor.join(user, seatNo);
    this.bindUser(user.userId, actor.roomId);
    return actor;
  }

  async sit(idOrCode: string, user: Principal, seatNo: number): Promise<RoomActor> {
    const actor = this.getActor(idOrCode);
    this.assertNotInOtherRoom(user.userId, actor.roomId);
    await actor.sit(user, seatNo);
    this.bindUser(user.userId, actor.roomId);
    return actor;
  }

  async leave(idOrCode: string, user: Principal): Promise<void> {
    const actor = this.getActor(idOrCode);
    await actor.leave(user);
    if (!actor.seatOfUser(user.userId)) this.unbindUser(user.userId, actor.roomId);
  }

  async stand(idOrCode: string, user: Principal): Promise<void> {
    const actor = this.getActor(idOrCode);
    await actor.stand(user);
    if (!actor.seatOfUser(user.userId)) this.unbindUser(user.userId, actor.roomId);
  }

  async fillAi(
    idOrCode: string,
    user: Principal,
    seatNo: number,
    action: 'fill' | 'remove',
    aiProfileId?: string,
  ): Promise<RoomActor> {
    const actor = this.getActor(idOrCode);
    await actor.fillAi(user, seatNo, action, aiProfileId);
    return actor;
  }

  /** 接管 AI 座位：等待态立即生效，对局中下一轮生效 */
  async takeover(
    idOrCode: string,
    user: Principal,
    seatNo: number,
  ): Promise<{ actor: RoomActor; mode: 'immediate' | 'pending' }> {
    const actor = this.getActor(idOrCode);
    this.assertNotInOtherRoom(user.userId, actor.roomId);
    const mode = await actor.takeover(user, seatNo);
    this.bindUser(user.userId, actor.roomId);
    return { actor, mode };
  }

  /** 房主踢人；被踢用户解除房间绑定 */
  async kick(idOrCode: string, user: Principal, seatNo: number): Promise<RoomActor> {
    const actor = this.getActor(idOrCode);
    const kickedUserId = await actor.kick(user, seatNo);
    if (kickedUserId) this.unbindUser(kickedUserId, actor.roomId);
    return actor;
  }

  /** 房主移交 */
  async transferOwner(idOrCode: string, user: Principal, seatNo: number): Promise<RoomActor> {
    const actor = this.getActor(idOrCode);
    await actor.transferOwner(user, seatNo);
    return actor;
  }
}
