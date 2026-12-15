/** 全局常量：座位、房间、超时等。跨端共享，禁止依赖 DOM/Node。 */
export declare const MAX_SEATS = 6;
export declare const TEAM_COUNT = 2;
/** 6 副牌 = 324 张（每副 54 张，含大小王各 1）。规则未确认前作为默认占位。 */
export declare const DECK_COUNT = 6;
export declare const CARDS_PER_DECK = 54;
export declare const TOTAL_CARDS: number;
export declare const DEFAULT_DEADLINE_MS = 25000;
export declare const DEFAULT_TRUSTEE_AFTER_MS = 20000;
export declare const HEARTBEAT_MS = 15000;
export declare const HEARTBEAT_TIMEOUT_MS = 45000;
export declare const RECONNECT_PATCH_WINDOW = 200;
export declare const IDEMPOTENCY_CACHE_SIZE = 64;
export declare const EVENT_BUFFER_SIZE = 2000;
export declare const DEFAULT_PLANNED_ROUNDS = 8;
export declare const ROOM_CODE_LENGTH = 6;
/** 邀请码字符集：排除 0/O/1/I 等易混字符 */
export declare const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export declare const WS_PROTOCOL_VERSION = 1;
export type Team = 0 | 1;
export type SeatNo = 0 | 1 | 2 | 3 | 4 | 5;
/** 队伍归属：隔位同队（0/2/4 vs 1/3/5） */
export declare function teamOfSeat(seatNo: number): Team;
export declare function isSeatNo(value: number): value is SeatNo;
//# sourceMappingURL=constants.d.ts.map