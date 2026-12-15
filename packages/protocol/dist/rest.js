"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROOM_STATUSES = exports.voiceIntentSchema = exports.voiceUtteranceSchema = exports.paginationSchema = exports.updateRoomSettingsSchema = exports.aiSeatSchema = exports.readySchema = exports.standSchema = exports.sitSchema = exports.joinRoomSchema = exports.createRoomSchema = exports.seatPlanSchema = exports.updateUserSchema = exports.refreshTokenSchema = exports.authSmsLoginSchema = exports.authSmsCodeSchema = exports.authGuestSchema = exports.aiLevelSchema = exports.roomModeSchema = exports.seatNoSchema = void 0;
const zod_1 = require("zod");
/** REST 契约（02 文档 §4）。请求体用 zod 校验，响应类型供前后端共享。 */
exports.seatNoSchema = zod_1.z.number().int().min(0).max(5);
exports.roomModeSchema = zod_1.z.enum(['solo', 'multi']);
exports.aiLevelSchema = zod_1.z.enum(['novice', 'skilled', 'master']);
exports.authGuestSchema = zod_1.z.object({
    deviceId: zod_1.z.string().min(8).max(128),
    nickname: zod_1.z.string().min(1).max(16).optional(),
});
exports.authSmsCodeSchema = zod_1.z.object({
    phone: zod_1.z.string().regex(/^1\d{10}$/, '手机号格式不正确'),
});
exports.authSmsLoginSchema = zod_1.z.object({
    phone: zod_1.z.string().regex(/^1\d{10}$/),
    code: zod_1.z.string().min(4).max(8),
    nickname: zod_1.z.string().min(1).max(16).optional(),
});
exports.refreshTokenSchema = zod_1.z.object({ refreshToken: zod_1.z.string().min(10) });
exports.updateUserSchema = zod_1.z
    .object({
    nickname: zod_1.z.string().min(1).max(16).optional(),
    avatarUrl: zod_1.z.string().url().max(512).optional(),
})
    .refine((v) => v.nickname !== undefined || v.avatarUrl !== undefined, {
    message: '至少提供一个字段',
});
exports.seatPlanSchema = zod_1.z.object({
    seat: exports.seatNoSchema,
    type: zod_1.z.enum(['human', 'ai', 'empty']),
    aiProfileId: zod_1.z.string().max(64).optional(),
});
exports.createRoomSchema = zod_1.z.object({
    mode: exports.roomModeSchema.default('multi'),
    playerCount: zod_1.z.number().int().min(2).max(6).default(4),
    plannedRounds: zod_1.z.number().int().min(1).max(32).default(8),
    baseScore: zod_1.z.number().int().min(1).max(100).default(1),
    aiFill: zod_1.z.boolean().default(true),
    allowVoice: zod_1.z.boolean().default(true),
    aiLevel: exports.aiLevelSchema.default('skilled'),
    bgmPresetId: zod_1.z.string().max(64).optional(),
    ruleSetId: zod_1.z.string().max(64).default('shenyang-liuchong'),
    ruleVersion: zod_1.z.string().max(16).default('1.0.0'),
    seats: zod_1.z.array(exports.seatPlanSchema).max(6).optional(),
});
exports.joinRoomSchema = zod_1.z.object({ seatNo: exports.seatNoSchema.optional() });
exports.sitSchema = zod_1.z.object({ seatNo: exports.seatNoSchema });
exports.standSchema = zod_1.z.object({ seatNo: exports.seatNoSchema.optional() });
exports.readySchema = zod_1.z.object({ ready: zod_1.z.boolean() });
exports.aiSeatSchema = zod_1.z.object({
    action: zod_1.z.enum(['fill', 'remove']).default('fill'),
    aiProfileId: zod_1.z.string().max(64).optional(),
});
exports.updateRoomSettingsSchema = zod_1.z.object({
    bgmPresetId: zod_1.z.string().max(64).optional(),
    allowVoice: zod_1.z.boolean().optional(),
});
exports.paginationSchema = zod_1.z.object({
    cursor: zod_1.z.string().max(256).optional(),
    limit: zod_1.z.coerce.number().int().min(1).max(50).default(20),
});
exports.voiceUtteranceSchema = zod_1.z.object({
    text: zod_1.z.string().min(1).max(200),
    confidence: zod_1.z.number().min(0).max(1).default(1),
    roomId: zod_1.z.string().uuid().optional(),
});
exports.voiceIntentSchema = zod_1.z.object({
    type: zod_1.z.enum([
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
    payload: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).default({}),
    confidence: zod_1.z.number().min(0).max(1).default(1),
});
exports.ROOM_STATUSES = [
    'WAITING',
    'READY',
    'PLAYING',
    'SETTLING',
    'ROUND_END',
    'MATCH_END',
    'CLOSED',
];
//# sourceMappingURL=rest.js.map