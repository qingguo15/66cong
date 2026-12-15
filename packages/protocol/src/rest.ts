import { z } from 'zod';

/** REST 契约（02 文档 §4）。请求体用 zod 校验，响应类型供前后端共享。 */

export const seatNoSchema = z.number().int().min(0).max(5);
export const roomModeSchema = z.enum(['solo', 'multi']);
export const aiLevelSchema = z.enum(['novice', 'skilled', 'master']);

export const authGuestSchema = z.object({
  deviceId: z.string().min(8).max(128),
  nickname: z.string().min(1).max(16).optional(),
});
export type AuthGuestInput = z.infer<typeof authGuestSchema>;

export const authSmsCodeSchema = z.object({
  phone: z.string().regex(/^1\d{10}$/, '手机号格式不正确'),
});

export const authSmsLoginSchema = z.object({
  phone: z.string().regex(/^1\d{10}$/),
  code: z.string().min(4).max(8),
  nickname: z.string().min(1).max(16).optional(),
});

export const refreshTokenSchema = z.object({ refreshToken: z.string().min(10) });

export const updateUserSchema = z
  .object({
    nickname: z.string().min(1).max(16).optional(),
    avatarUrl: z.string().url().max(512).optional(),
  })
  .refine((v) => v.nickname !== undefined || v.avatarUrl !== undefined, {
    message: '至少提供一个字段',
  });

export const seatPlanSchema = z.object({
  seat: seatNoSchema,
  type: z.enum(['human', 'ai', 'empty']),
  aiProfileId: z.string().max(64).optional(),
});

export const createRoomSchema = z.object({
  mode: roomModeSchema.default('multi'),
  playerCount: z.number().int().min(2).max(6).default(4),
  plannedRounds: z.number().int().min(1).max(32).default(8),
  baseScore: z.number().int().min(1).max(100).default(1),
  aiFill: z.boolean().default(true),
  allowVoice: z.boolean().default(true),
  aiLevel: aiLevelSchema.default('skilled'),
  bgmPresetId: z.string().max(64).optional(),
  ruleSetId: z.string().max(64).default('shenyang-liuchong'),
  ruleVersion: z.string().max(16).default('1.0.0'),
  seats: z.array(seatPlanSchema).max(6).optional(),
});
export type CreateRoomInput = z.infer<typeof createRoomSchema>;

export const joinRoomSchema = z.object({ seatNo: seatNoSchema.optional() });
export const sitSchema = z.object({ seatNo: seatNoSchema });
export const standSchema = z.object({ seatNo: seatNoSchema.optional() });
export const readySchema = z.object({ ready: z.boolean() });
export const aiSeatSchema = z.object({
  action: z.enum(['fill', 'remove']).default('fill'),
  aiProfileId: z.string().max(64).optional(),
});
export const updateRoomSettingsSchema = z.object({
  bgmPresetId: z.string().max(64).optional(),
  allowVoice: z.boolean().optional(),
});

export const paginationSchema = z.object({
  cursor: z.string().max(256).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const voiceUtteranceSchema = z.object({
  text: z.string().min(1).max(200),
  confidence: z.number().min(0).max(1).default(1),
  roomId: z.string().uuid().optional(),
});

export const voiceIntentSchema = z.object({
  type: z.enum([
    'PLAY_CARDS',
    'PASS',
    'HINT',
    'SORT',
    'READY',
    'START',
    'SIT',
    'CHANGE_BGM',
    'CHAT',
    'UNKNOWN',
  ]),
  payload: z.record(z.string(), z.unknown()).default({}),
  confidence: z.number().min(0).max(1).default(1),
});

/* ---------------- 响应 DTO ---------------- */

export type UserDto = {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  realnameStatus: number;
  isGuest: boolean;
};

export type SeatDto = {
  seatNo: number;
  team: number;
  occupantType: 'human' | 'ai' | 'empty';
  userId: string | null;
  aiProfileId: string | null;
  nickname: string | null;
  avatarUrl: string | null;
  ready: boolean;
  online: boolean;
  trustee: boolean;
  isOwner: boolean;
  totalPoints: number;
  handCount: number | null;
  aiLevel?: string | null;
  isBench: boolean;
  pendingTakeover?: { userId: string; nickname: string; effectiveRound: number } | null;
};

export type RoomDto = {
  id: string;
  code: string;
  status: RoomStatus;
  ownerId: string;
  mode: 'solo' | 'multi';
  ruleSetId: string;
  ruleVersion: string;
  playerCount: number;
  /** 开局所需最少真人数（M2=2，M1=1） */
  minHumans: number;
  plannedRounds: number;
  baseScore: number;
  bgmPresetId: string | null;
  allowVoice: boolean;
  aiFill: boolean;
  seats: SeatDto[];
  currentMatchId: string | null;
  roundNo: number;
  createdAt: string;
};

export const ROOM_STATUSES = [
  'WAITING',
  'READY',
  'PLAYING',
  'SETTLING',
  'ROUND_END',
  'MATCH_END',
  'CLOSED',
] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];

export type RoundResultDto = {
  seatNo: number;
  team: number;
  finishRank: number | null;
  isDazhong: boolean;
  isCaught: boolean;
  deltaPoints: number;
  reasons: string[];
};

export type RoundDto = {
  roundNo: number;
  dealerSeat: number;
  status: 'DEALING' | 'PLAYING' | 'SETTLED' | 'ABORTED';
  finishOrder: number[];
  results: RoundResultDto[];
  seedCommit: string;
  seedReveal: string | null;
  startedAt: string;
  endedAt: string | null;
};

export type MatchScoreDto = {
  roundsPlayed: number;
  teams: Array<{ team: number; totalPoints: number }>;
  seats: Array<{ seatNo: number; team: number; totalPoints: number }>;
};

export type MatchSummaryDto = {
  id: string;
  roomId: string;
  roomCode: string;
  mode: 'solo' | 'multi';
  status: 'PLAYING' | 'FINISHED' | 'ABORTED';
  ruleSetId: string;
  ruleVersion: string;
  plannedRounds: number;
  roundsPlayed: number;
  winnerTeam: number | null;
  startedAt: string;
  endedAt: string | null;
  players: Array<{
    seatNo: number;
    nickname: string;
    isAi: boolean;
    totalPoints: number;
  }>;
};

export type BgmTrackDto = {
  id: string;
  title: string;
  url: string;
  durationMs: number;
  scene: 'lobby' | 'playing' | 'settle';
  tags: string[];
  license: string;
};

export type BgmPresetDto = {
  id: string;
  name: string;
  defaultVolume: number;
  tracks: BgmTrackDto[];
};

export type AiProfileDto = {
  id: string;
  code: string;
  name: string;
  difficulty: 'easy' | 'normal' | 'hard';
  avatarUrl: string | null;
};
