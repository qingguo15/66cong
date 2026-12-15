import {
  aiThinkDelayMs,
  applyPass,
  applyPlay,
  applyTimeout,
  createRound,
  createRuleSet,
  decideFirstLead,
  decideMove,
  dealRound,
  toPlayerView,
  type AiLevel,
  type MarkedCard,
  type RoundState,
  type RuleSet,
} from '@6chong/game-core';
import type { CardId } from '@6chong/game-core';
import type { SnapshotDto } from '@6chong/protocol';

export const LOCAL_USER_ID = 'local-player';
export const LOCAL_USER_NAME = '我';
const PLAYER_COUNT = 6;

export type LocalOptions = {
  plannedRounds?: number;
  baseScore?: number;
  /** 自动化验证用：极短 AI 延时与超时，快速跑完整局 */
  fast?: boolean;
  debug?: boolean;
};

type LocalSeat = {
  seatNo: number;
  nickname: string;
  level: AiLevel;
};

export type LocalStats = {
  roundNo: number;
  status: string;
  turnSeat: number | null;
  hand: number;
  handCounts: number[];
  leadSeat: number | null;
  roundLeadSeat: number | null;
  leadCombo: { rank: string; count: number } | null;
  lastDazhongSeat: number | null;
  actions: number;
  scores: number[];
  rounds: Array<{ roundNo: number; finishOrder: number[]; sum: number }>;
  zeroSum: boolean;
  finished: boolean;
};

const AI_SEATS: LocalSeat[] = [
  { seatNo: 1, nickname: 'AI·小六', level: 'skilled' },
  { seatNo: 2, nickname: 'AI·青禾', level: 'novice' },
  { seatNo: 3, nickname: 'AI·石头', level: 'master' },
  { seatNo: 4, nickname: 'AI·小六', level: 'skilled' },
  { seatNo: 5, nickname: 'AI·青禾', level: 'novice' },
];

type Emit = (t: string, d: unknown) => void;

/**
 * 本地单机对局引擎：1 真人 + 5 AI，完全在浏览器内运行。
 * 复用 @6chong/game-core 的发牌、规则裁决、AI 决策与道表结算，不依赖后端。
 */
export class LocalEngine {
  private readonly ruleSet: RuleSet;
  private readonly ruleSetId = 'shenyang-liuchong';
  private readonly ruleVersion = '1.0.0';
  private readonly matchId = `local-${Date.now().toString(36)}`;
  private readonly plannedRounds: number;
  private readonly baseScore: number;
  private readonly fast: boolean;
  private readonly seed = randomSeed();
  private seq = 0;
  private status = 'PLAYING';
  private matchStatus = 'PLAYING';
  private roundNo = 0;
  private round: RoundState | null = null;
  private roundLeadSeat: number | null = null;
  private lastDazhongSeat: number | null = null;
  private scores = Array.from({ length: PLAYER_COUNT }, () => 0);
  private rounds: Array<{
    roundNo: number;
    finishOrder: number[];
    results: Array<{
      seatNo: number;
      team: number;
      finishRank: number | null;
      isDazhong: boolean;
      isCaught: boolean;
      deltaPoints: number;
      reasons: string[];
    }>;
  }> = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private actions = 0;

  constructor(
    private readonly emit: Emit,
    options: LocalOptions = {},
  ) {
    this.fast = options.fast === true;
    this.ruleSet = createRuleSet(this.ruleSetId, this.ruleVersion, {
      table: { players: PLAYER_COUNT },
      turn: { turnTimeoutSec: this.fast ? 1 : 25 },
    });
    this.plannedRounds = Math.max(1, Math.min(20, options.plannedRounds ?? 4));
    this.baseScore = options.baseScore ?? 1;
  }

  start(): void {
    this.emit('room.started', {
      matchId: this.matchId,
      roundNo: 1,
      dealerSeat: 0,
    });
    this.emitSnapshot();
    this.startRound();
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
  }

  /* ------------------------------ 玩家命令 ------------------------------ */

  play(cards: CardId[]): boolean {
    if (!this.round || this.round.phase !== 'PLAYING') {
      return this.fail('ROUND_NOT_PLAYING', '本轮不在出牌阶段');
    }
    if (this.round.turnSeat !== 0) return this.fail('NOT_YOUR_TURN', '还没轮到你出牌');
    const result = applyPlay(this.round, 0, cards, this.ruleSet, Date.now());
    if (!result.ok) return this.fail(result.error.code, result.error.message);
    this.round = result.value.state;
    this.emit('game.played', {
      seatNo: 0,
      combo: { rank: result.value.combo.rank, count: result.value.combo.count },
      remaining: this.round.hands[0]?.length ?? 0,
    });
    this.afterAction();
    return true;
  }

  pass(): boolean {
    if (!this.round || this.round.phase !== 'PLAYING') {
      return this.fail('ROUND_NOT_PLAYING', '本轮不在出牌阶段');
    }
    if (this.round.turnSeat !== 0) return this.fail('NOT_YOUR_TURN', '还没轮到你');
    const result = applyPass(this.round, 0, this.ruleSet, Date.now());
    if (!result.ok) return this.fail(result.error.code, result.error.message);
    this.round = result.value.state;
    this.emit('game.passed', {
      seatNo: 0,
      trickReset: result.value.trickReset,
      jiefeng: result.value.jiefeng,
      nextLeadSeat: result.value.leadSeat,
    });
    this.afterAction();
    return true;
  }

  hint(): Array<{ rank: string; count: number; cards: number[] }> {
    if (!this.round || this.round.phase !== 'PLAYING' || this.round.turnSeat !== 0) return [];
    const combos = this.ruleSet
      .hint(toPlayerView(this.round, 0))
      .map((item) => ({ rank: item.combo.rank, count: item.combo.count, cards: item.cards }));
    this.emit('game.hint', { combos });
    return combos;
  }

  getStats(): LocalStats {
    return {
      roundNo: this.roundNo,
      status: this.status,
      turnSeat: this.round?.turnSeat ?? null,
      hand: this.round?.hands[0]?.length ?? 0,
      handCounts: this.round?.hands.map((hand) => hand.length) ?? [],
      leadSeat: this.round?.leadSeat ?? null,
      roundLeadSeat: this.roundLeadSeat,
      leadCombo: this.round?.leadCombo ?? null,
      lastDazhongSeat: this.lastDazhongSeat,
      actions: this.actions,
      scores: [...this.scores],
      rounds: this.rounds.map((row) => ({
        roundNo: row.roundNo,
        finishOrder: [...row.finishOrder],
        sum: row.results.reduce((sum, item) => sum + item.deltaPoints, 0),
      })),
      zeroSum: this.rounds.every(
        (row) => row.results.reduce((sum, item) => sum + item.deltaPoints, 0) === 0,
      ),
      finished: this.matchStatus === 'FINISHED',
    };
  }

  /* ------------------------------ 回合流程 ------------------------------ */

  private startRound(): void {
    if (this.disposed) return;
    const roundNo = this.roundNo + 1;
    const rule = this.ruleSet.config;
    const deal = dealRound(
      this.seed,
      this.matchId,
      roundNo,
      PLAYER_COUNT,
      rule.deck.decks,
      rule.deck.dealMode,
    );
    let markedCard: MarkedCard | null = null;
    if (roundNo === 1 && deal.markedCardId !== null && deal.markedSeat !== null) {
      markedCard = { cardId: deal.markedCardId, seat: deal.markedSeat };
    }
    const leadSeat = decideFirstLead({
      roundNo,
      firstLead: rule.turn.firstLead,
      firstLeadNextRounds: rule.turn.firstLeadNextRounds,
      markedSeat: rule.deck.markedCard.enabled ? deal.markedSeat : null,
      lastDazhongSeat: this.lastDazhongSeat,
    });
    this.roundNo = roundNo;
    this.roundLeadSeat = leadSeat;
    this.status = 'PLAYING';
    this.round = createRound({
      roundNo,
      hands: deal.hands,
      leadSeat,
      seedCommit: deal.seedCommit,
      ruleVersion: this.ruleVersion,
      deadlineAt: Date.now() + this.turnTimeoutMs(),
      markedCard,
    });
    this.emit('game.round.started', {
      roundNo,
      leadSeat,
      dealerSeat: leadSeat,
      seedCommit: deal.seedCommit,
      markedCard,
    });
    this.emit('game.dealt', {
      hand: [...(this.round.hands[0] ?? [])],
      handCounts: deal.hands.map((hand) => hand.length),
      roundNo,
      markedCard,
    });
    this.emitTurn();
    this.emitSnapshot();
    this.schedule();
  }

  private afterAction(): void {
    if (!this.round) return;
    this.actions += 1;
    if (this.round.phase === 'SETTLED') {
      this.settle();
      return;
    }
    this.emitTurn();
    this.emitSnapshot();
    this.schedule();
  }

  private emitTurn(): void {
    if (!this.round || this.round.turnSeat === null) return;
    this.emit('game.turn', {
      seatNo: this.round.turnSeat,
      deadlineAt: this.round.deadlineAt ?? 0,
      leadCombo: this.round.leadCombo,
    });
  }

  /** 串行调度：AI 自动行动，真人超时自动出牌/不要 */
  private schedule(): void {
    this.clearTimer();
    if (this.disposed || !this.round || this.round.phase !== 'PLAYING') return;
    const seatNo = this.round.turnSeat;
    if (seatNo === null) return;
    if (seatNo !== 0) {
      const level = AI_SEATS.find((seat) => seat.seatNo === seatNo)?.level ?? 'skilled';
      const delay = this.fast ? 30 : Math.max(350, aiThinkDelayMs(level));
      this.timer = setTimeout(() => this.aiAct(seatNo), delay);
    } else {
      this.timer = setTimeout(() => this.humanTimeout(), this.humanTimeoutMs());
    }
  }

  private aiAct(seatNo: number): void {
    if (this.disposed || !this.round || this.round.phase !== 'PLAYING') return;
    if (this.round.turnSeat !== seatNo) return;
    const level = AI_SEATS.find((seat) => seat.seatNo === seatNo)?.level ?? 'skilled';
    const decision = decideMove(toPlayerView(this.round, seatNo), this.ruleSet, level);
    if (decision.cards.length > 0) {
      const result = applyPlay(this.round, seatNo, decision.cards, this.ruleSet, Date.now());
      if (result.ok) {
        this.round = result.value.state;
        this.emit('game.played', {
          seatNo,
          combo: { rank: result.value.combo.rank, count: result.value.combo.count },
          remaining: this.round.hands[seatNo]?.length ?? 0,
        });
        this.afterAction();
        return;
      }
    }
    if (this.round.leadCombo === null) return;
    const passed = applyPass(this.round, seatNo, this.ruleSet, Date.now());
    if (!passed.ok) return;
    this.round = passed.value.state;
    this.emit('game.passed', {
      seatNo,
      trickReset: passed.value.trickReset,
      jiefeng: passed.value.jiefeng,
      nextLeadSeat: passed.value.leadSeat,
    });
    this.afterAction();
  }

  private humanTimeout(): void {
    if (this.disposed || !this.round || this.round.phase !== 'PLAYING') return;
    const auto = applyTimeout(this.round, 0, this.ruleSet, Date.now());
    if (!auto) return;
    this.round = auto.state;
    this.emit('game.timeout', { seatNo: 0, autoAction: auto.action });
    if (auto.action === 'play') {
      const combo = auto.state.leadCombo;
      this.emit('game.played', {
        seatNo: 0,
        combo: { rank: combo?.rank ?? '', count: combo?.count ?? 0 },
        remaining: auto.state.hands[0]?.length ?? 0,
      });
    } else {
      this.emit('game.passed', { seatNo: 0 });
    }
    this.afterAction();
  }

  private settle(): void {
    if (!this.round) return;
    const round = this.round;
    round.phase = 'SETTLED';
    const teams = Array.from({ length: PLAYER_COUNT }, (_, seat) => this.ruleSet.seatTeam(seat));
    const score = this.ruleSet.scoreRound({
      ruleVersion: this.ruleVersion,
      teams,
      finishOrder: round.finishOrder,
      seats: Array.from({ length: PLAYER_COUNT }, (_, seat) => ({
        seatNo: seat,
        isAi: seat !== 0,
      })),
      playerCount: PLAYER_COUNT,
      config: { ...this.ruleSet.config.score, baseScore: this.baseScore },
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
      this.scores[row.seatNo] = (this.scores[row.seatNo] ?? 0) + row.deltaPoints;
    }
    this.rounds.push({
      roundNo: round.roundNo,
      finishOrder: [...round.finishOrder],
      results,
    });
    this.lastDazhongSeat = round.finishOrder[0] ?? null;
    const isLast = this.roundNo >= this.plannedRounds;
    this.status = isLast ? 'MATCH_END' : 'ROUND_END';
    this.emit('game.round.ended', {
      roundNo: round.roundNo,
      finishOrder: round.finishOrder,
      results,
      seedReveal: '',
      dao: score.dao,
      pattern: score.pattern,
      patternName: score.patternName,
    });
    this.emit('score.updated', {
      scores: this.scores.map((totalPoints, seat) => ({
        seatNo: seat,
        team: seat % 2,
        totalPoints,
      })),
    });
    if (isLast) {
      this.matchStatus = 'FINISHED';
      const teamScores: [number, number] = [this.scores[0] ?? 0, this.scores[1] ?? 0];
      const winnerTeam =
        teamScores[0] === teamScores[1] ? null : teamScores[0] > teamScores[1] ? 0 : 1;
      this.emit('game.match.ended', {
        winnerTeam,
        scores: this.scores.map((totalPoints, seat) => ({
          seatNo: seat,
          team: seat % 2,
          totalPoints,
        })),
      });
      this.emitSnapshot();
      return;
    }
    this.emitSnapshot();
    this.timer = setTimeout(() => this.startRound(), this.fast ? 300 : 3500);
  }

  /* ------------------------------ 快照 ------------------------------ */

  private emitSnapshot(): void {
    this.seq += 1;
    this.emit('room.snapshot', this.snapshot());
  }

  snapshot(): SnapshotDto {
    const seats = Array.from({ length: PLAYER_COUNT }, (_, seatNo) => {
      const ai = AI_SEATS.find((item) => item.seatNo === seatNo);
      return {
        seatNo,
        team: seatNo % 2,
        occupantType: (seatNo === 0 ? 'human' : 'ai') as 'human' | 'ai',
        userId: seatNo === 0 ? LOCAL_USER_ID : `local-ai-${seatNo}`,
        nickname: seatNo === 0 ? LOCAL_USER_NAME : (ai?.nickname ?? `AI·${seatNo}`),
        avatarUrl: null,
        ready: true,
        online: true,
        trustee: false,
        isOwner: seatNo === 0,
        isBench: false,
        totalPoints: this.scores[seatNo] ?? 0,
        handCount: this.round?.hands[seatNo]?.length ?? null,
        aiLevel: seatNo === 0 ? null : (ai?.level ?? 'skilled'),
        pendingTakeover: null,
      };
    });
    return {
      room: {
        id: this.matchId,
        code: 'LOCAL',
        status: this.status,
        mode: 'solo',
        ruleSetId: this.ruleSetId,
        ruleVersion: this.ruleVersion,
        bgmPresetId: null,
        plannedRounds: this.plannedRounds,
        playerCount: PLAYER_COUNT,
        baseScore: this.baseScore,
        allowVoice: false,
        ownerId: LOCAL_USER_ID,
        minHumans: 1,
      },
      seats,
      match: {
        id: this.matchId,
        roundNo: this.roundNo,
        status: this.matchStatus,
        plannedRounds: this.plannedRounds,
      },
      round: this.round
        ? {
            roundNo: this.round.roundNo,
            phase: this.round.phase,
            turnSeat: this.round.turnSeat,
            deadlineAt: this.round.deadlineAt,
            leadCombo: this.round.leadCombo,
            leadSeat: this.round.leadSeat,
            passedSeats: [...this.round.passedSeats],
            finishOrder: [...this.round.finishOrder],
            seedCommit: this.round.seedCommit,
            markedCard: this.round.markedCard,
          }
        : null,
      scores: this.scores.map((totalPoints, seatNo) => ({
        seatNo,
        team: seatNo % 2,
        totalPoints,
      })),
      rounds: this.rounds,
      self: {
        seatNo: 0,
        hand: [...(this.round?.hands[0] ?? [])],
      },
      watcher: false,
      seq: this.seq,
    };
  }

  private turnTimeoutMs(): number {
    return this.ruleSet.config.turn.turnTimeoutSec * 1000;
  }

  private humanTimeoutMs(): number {
    return this.turnTimeoutMs();
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private fail(code: string, message: string): false {
    this.emit('error', { code, message });
    return false;
  }
}

function randomSeed(): Uint8Array {
  const seed = new Uint8Array(32);
  crypto.getRandomValues(seed);
  return seed;
}
