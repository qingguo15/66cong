import { z } from 'zod';
import { WS_PROTOCOL_VERSION } from '@6chong/shared';
import { seatNoSchema } from './rest';

/**
 * WS 协议（02 文档 §5）：点分消息名，v1 内只增不改。
 * 信封：{ v, t, id?, seq?, ts, d }
 */

export const wsEnvelopeSchema = z.object({
  v: z.number().int().default(WS_PROTOCOL_VERSION),
  t: z.string().min(1).max(64),
  id: z.string().max(64).optional(),
  seq: z.number().int().nonnegative().optional(),
  ts: z.number().int().nonnegative().optional(),
  d: z.unknown(),
});
export type WsEnvelope<T = unknown> = {
  v: number;
  t: string;
  id?: string;
  seq?: number;
  ts: number;
  d: T;
};

/* ---------------- 客户端命令 ---------------- */

export const clientCommands = {
  'room.join': z.object({
    roomId: z.string().min(1),
    lastSeq: z.number().int().nonnegative().optional(),
  }),
  'room.leave': z.object({}).default({}),
  'seat.sit': z.object({ seatNo: seatNoSchema }),
  'seat.stand': z.object({}).default({}),
  'seat.resume': z.object({}).default({}),
  /** 接管 AI 座位：等待态立即生效，对局中从下一轮生效（保留该座位累计分） */
  'seat.takeover': z.object({ seatNo: seatNoSchema }),
  'player.ready': z.object({ ready: z.boolean() }),
  'game.start': z.object({}).default({}),
  'game.play': z.object({
    cards: z.array(z.number().int().min(0)).min(1).max(24),
    cmdId: z.string().min(8).max(64),
  }),
  'game.pass': z.object({ cmdId: z.string().min(8).max(64) }),
  'game.hint': z.object({}).default({}),
  'voice.start': z.object({ mode: z.enum(['ptt', 'vad']).default('ptt') }),
  'voice.text': z.object({
    text: z.string().min(1).max(200),
    confidence: z.number().min(0).max(1).default(1),
    sessionId: z.string().max(64).optional(),
  }),
  'voice.intent': z.object({
    type: z.string().max(24),
    payload: z.record(z.string(), z.unknown()).default({}),
    confidence: z.number().min(0).max(1).default(1),
    cmdId: z.string().min(8).max(64).optional(),
  }),
  'voice.stop': z.object({ sessionId: z.string().max(64).optional() }),
  'chat.text': z.object({ text: z.string().min(1).max(200) }),
  'room.settings.update': z.object({ bgmPresetId: z.string().max(64).optional() }),
  /** 房主踢人：等待态直接清座，对局中该座位转 AI 托管 */
  'room.kick': z.object({ seatNo: seatNoSchema }),
  /** 房主移交 */
  'room.owner.transfer': z.object({ seatNo: seatNoSchema }),
  ping: z.object({}).default({}),
} as const;

export type ClientCommandType = keyof typeof clientCommands;
export type ClientCommandPayload<T extends ClientCommandType> = z.infer<
  (typeof clientCommands)[T]
>;

export const CLIENT_COMMAND_TYPES = Object.keys(clientCommands) as ClientCommandType[];

/* ---------------- 服务端事件 ---------------- */

export type ComboDto = { rank: string; count: number };

/** 待生效的 AI 座位接管申请（对局中提出，下一轮生效） */
export type PendingTakeoverDto = {
  userId: string;
  nickname: string;
  effectiveRound: number;
};

export type SeatViewDto = {
  seatNo: number;
  team: number;
  occupantType: 'human' | 'ai' | 'empty';
  userId: string | null;
  nickname: string | null;
  avatarUrl: string | null;
  ready: boolean;
  online: boolean;
  trustee: boolean;
  isOwner: boolean;
  isBench: boolean;
  totalPoints: number;
  handCount: number | null;
  aiLevel: string | null;
  /** 非空表示该座位已有真人申请接管，将在 effectiveRound 轮生效 */
  pendingTakeover?: PendingTakeoverDto | null;
};

export type SnapshotDto = {
  room: {
    id: string;
    code: string;
    status: string;
    mode: 'solo' | 'multi';
    ruleSetId: string;
    ruleVersion: string;
    bgmPresetId: string | null;
    plannedRounds: number;
    playerCount: number;
    baseScore: number;
    allowVoice: boolean;
    ownerId: string;
    /** 开局所需最少真人数（M2=2，M1=1） */
    minHumans: number;
  };
  seats: SeatViewDto[];
  match: { id: string; roundNo: number; status: string; plannedRounds: number } | null;
  round: {
    roundNo: number;
    phase: 'DEALING' | 'PLAYING' | 'SETTLED';
    turnSeat: number | null;
    deadlineAt: number | null;
    leadCombo: ComboDto | null;
    leadSeat: number | null;
    passedSeats: number[];
    finishOrder: number[];
    seedCommit: string | null;
    markedCard: { cardId: number; seat: number } | null;
  } | null;
  scores: Array<{ seatNo: number; team: number; totalPoints: number }>;
  rounds: Array<{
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
  }>;
  self: { seatNo: number | null; hand: number[] } | null;
  watcher: boolean;
  seq: number;
};

export type ServerEventPayloads = {
  /** null = 需要 Gateway 按连接生成裁剪后的快照 */
  'room.snapshot': SnapshotDto | null;
  'room.patch': { events: WsEnvelope[]; seq: number };
  'room.seat.updated': {
    seatNo: number;
    occupantType: string;
    userId: string | null;
    nickname: string | null;
    ready: boolean;
    online: boolean;
    trustee: boolean;
    isOwner: boolean;
    totalPoints: number;
    pendingTakeover?: PendingTakeoverDto | null;
  };
  'room.closed': { reason: string };
  'room.started': { matchId: string; roundNo: number; dealerSeat: number };
  /** 对局中有人申请接管 AI 座位（下一轮生效） */
  'room.takeover.pending': {
    seatNo: number;
    userId: string;
    nickname: string;
    effectiveRound: number;
  };
  /** 房主变更（主动移交或离线自动移交） */
  'room.owner.changed': { ownerId: string; seatNo: number | null };
  'game.round.started': {
    roundNo: number;
    leadSeat: number;
    dealerSeat: number;
    seedCommit: string;
    markedCard: { cardId: number; seat: number } | null;
  };
  'game.dealt': {
    hand: number[];
    handCounts: number[];
    roundNo: number;
    markedCard: { cardId: number; seat: number } | null;
  };
  'game.turn': { seatNo: number; deadlineAt: number; leadCombo: ComboDto | null };
  'game.played': { seatNo: number; combo: ComboDto; remaining: number; cards?: number[] };
  'game.passed': {
    seatNo: number;
    trickReset?: boolean;
    jiefeng?: boolean;
    nextLeadSeat?: number | null;
  };
  'game.timeout': { seatNo: number; autoAction: 'pass' | 'play' };
  'game.hint': { combos: Array<{ rank: string; count: number; cards: number[] }> };
  'game.round.ended': {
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
    seedReveal: string;
    dao?: number;
    pattern?: string;
    patternName?: string;
  };
  'game.match.ended': {
    winnerTeam: number | null;
    scores: Array<{ seatNo: number; team: number; totalPoints: number }>;
  };
  'score.updated': { scores: Array<{ seatNo: number; team: number; totalPoints: number }> };
  'voice.asr.partial': { sessionId: string; text: string };
  'voice.asr.final': { sessionId: string; text: string; confidence: number };
  'voice.intent': {
    type: string;
    payload: Record<string, unknown>;
    confidence: number;
    requiresConfirm: boolean;
  };
  'ai.said': { seatNo: number; text: string; audioUrl?: string };
  'chat.message': { seatNo: number | null; userId: string; text: string; voice: boolean };
  'bgm.changed': { presetId: string; tracks: unknown[] };
  'auth.kicked': { reason: string };
  error: {
    code: string;
    message: string;
    cmdId?: string;
    details?: Record<string, unknown>;
  };
};

export type ServerEventType = keyof ServerEventPayloads;

export function buildServerEvent<T extends ServerEventType>(
  t: T,
  d: ServerEventPayloads[T],
  seq?: number,
): WsEnvelope<ServerEventPayloads[T]> {
  return { v: WS_PROTOCOL_VERSION, t, seq, ts: Date.now(), d };
}
