"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorResponseSchema = exports.ERROR_STATUS = exports.ERROR_CODES = void 0;
const zod_1 = require("zod");
/**
 * 统一错误码（02 文档 §5.6）。WS 与 REST 共用。
 * 客户端按 code 做降级处理，禁止依赖 message 文本。
 */
exports.ERROR_CODES = [
    'UNAUTHORIZED',
    'WS_TICKET_INVALID',
    'PROTOCOL_VERSION_UNSUPPORTED',
    'ROOM_NOT_FOUND',
    'ROOM_FULL',
    'ROOM_STARTED',
    'ROOM_CLOSED',
    'SEAT_OCCUPIED',
    'SEAT_EMPTY',
    'SEAT_NOT_OWNED',
    'ALREADY_IN_ROOM',
    'NOT_ROOM_OWNER',
    'NOT_ENOUGH_PLAYERS',
    'NOT_ALL_READY',
    'NOT_YOUR_TURN',
    'ILLEGAL_MOVE',
    'CARDS_NOT_OWNED',
    'CANNOT_PASS',
    'ROUND_NOT_PLAYING',
    'STALE_SEQ',
    'RULE_VERSION_MISMATCH',
    'RATE_LIMITED',
    'VOICE_QUOTA_EXCEEDED',
    'VOICE_UNAVAILABLE',
    'VALIDATION_FAILED',
    'IDEMPOTENT_REPLAY',
    'INTERNAL',
];
exports.ERROR_STATUS = {
    UNAUTHORIZED: 401,
    WS_TICKET_INVALID: 401,
    PROTOCOL_VERSION_UNSUPPORTED: 400,
    ROOM_NOT_FOUND: 404,
    ROOM_FULL: 409,
    ROOM_STARTED: 409,
    ROOM_CLOSED: 410,
    SEAT_OCCUPIED: 409,
    SEAT_EMPTY: 409,
    SEAT_NOT_OWNED: 403,
    ALREADY_IN_ROOM: 409,
    NOT_ROOM_OWNER: 403,
    NOT_ENOUGH_PLAYERS: 409,
    NOT_ALL_READY: 409,
    NOT_YOUR_TURN: 409,
    ILLEGAL_MOVE: 409,
    CARDS_NOT_OWNED: 409,
    CANNOT_PASS: 409,
    ROUND_NOT_PLAYING: 409,
    STALE_SEQ: 409,
    RULE_VERSION_MISMATCH: 409,
    RATE_LIMITED: 429,
    VOICE_QUOTA_EXCEEDED: 429,
    VOICE_UNAVAILABLE: 503,
    VALIDATION_FAILED: 400,
    IDEMPOTENT_REPLAY: 200,
    INTERNAL: 500,
};
exports.errorResponseSchema = zod_1.z.object({
    error: zod_1.z.object({
        code: zod_1.z.string(),
        message: zod_1.z.string(),
        traceId: zod_1.z.string(),
        details: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).optional(),
    }),
});
//# sourceMappingURL=errors.js.map