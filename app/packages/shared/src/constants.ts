/** 全局常量：座位、房间、超时等。跨端共享，禁止依赖 DOM/Node。 */

export const MAX_SEATS = 6;
export const TEAM_COUNT = 2;
/** M2 好友房开局最少真人数（其余座位由 AI 补位） */
export const MIN_HUMANS_MULTI = 2;

/** 6 副牌 = 324 张（每副 54 张，含大小王各 1）。规则未确认前作为默认占位。 */
export const DECK_COUNT = 6;
export const CARDS_PER_DECK = 54;
export const TOTAL_CARDS = DECK_COUNT * CARDS_PER_DECK;

export const DEFAULT_DEADLINE_MS = 25_000;
export const DEFAULT_TRUSTEE_AFTER_MS = 20_000;
export const HEARTBEAT_MS = 15_000;
export const HEARTBEAT_TIMEOUT_MS = 45_000;
export const RECONNECT_PATCH_WINDOW = 200;
export const IDEMPOTENCY_CACHE_SIZE = 64;
export const EVENT_BUFFER_SIZE = 2000;

export const DEFAULT_PLANNED_ROUNDS = 8;
export const ROOM_CODE_LENGTH = 6;
/** 邀请码字符集：排除 0/O/1/I 等易混字符 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const WS_PROTOCOL_VERSION = 1;

export type Team = 0 | 1;
export type SeatNo = 0 | 1 | 2 | 3 | 4 | 5;

/** 队伍归属：隔位同队（0/2/4 vs 1/3/5） */
export function teamOfSeat(seatNo: number): Team {
  return (seatNo % 2) as Team;
}

export function isSeatNo(value: number): value is SeatNo {
  return Number.isInteger(value) && value >= 0 && value < MAX_SEATS;
}
