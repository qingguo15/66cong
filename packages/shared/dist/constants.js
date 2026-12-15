"use strict";
/** 全局常量：座位、房间、超时等。跨端共享，禁止依赖 DOM/Node。 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.WS_PROTOCOL_VERSION = exports.ROOM_CODE_ALPHABET = exports.ROOM_CODE_LENGTH = exports.DEFAULT_PLANNED_ROUNDS = exports.EVENT_BUFFER_SIZE = exports.IDEMPOTENCY_CACHE_SIZE = exports.RECONNECT_PATCH_WINDOW = exports.HEARTBEAT_TIMEOUT_MS = exports.HEARTBEAT_MS = exports.DEFAULT_TRUSTEE_AFTER_MS = exports.DEFAULT_DEADLINE_MS = exports.TOTAL_CARDS = exports.CARDS_PER_DECK = exports.DECK_COUNT = exports.TEAM_COUNT = exports.MAX_SEATS = void 0;
exports.teamOfSeat = teamOfSeat;
exports.isSeatNo = isSeatNo;
exports.MAX_SEATS = 6;
exports.TEAM_COUNT = 2;
/** 6 副牌 = 324 张（每副 54 张，含大小王各 1）。规则未确认前作为默认占位。 */
exports.DECK_COUNT = 6;
exports.CARDS_PER_DECK = 54;
exports.TOTAL_CARDS = exports.DECK_COUNT * exports.CARDS_PER_DECK;
exports.DEFAULT_DEADLINE_MS = 25_000;
exports.DEFAULT_TRUSTEE_AFTER_MS = 20_000;
exports.HEARTBEAT_MS = 15_000;
exports.HEARTBEAT_TIMEOUT_MS = 45_000;
exports.RECONNECT_PATCH_WINDOW = 200;
exports.IDEMPOTENCY_CACHE_SIZE = 64;
exports.EVENT_BUFFER_SIZE = 2000;
exports.DEFAULT_PLANNED_ROUNDS = 8;
exports.ROOM_CODE_LENGTH = 6;
/** 邀请码字符集：排除 0/O/1/I 等易混字符 */
exports.ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
exports.WS_PROTOCOL_VERSION = 1;
/** 队伍归属：隔位同队（0/2/4 vs 1/3/5） */
function teamOfSeat(seatNo) {
    return (seatNo % 2);
}
function isSeatNo(value) {
    return Number.isInteger(value) && value >= 0 && value < exports.MAX_SEATS;
}
//# sourceMappingURL=constants.js.map