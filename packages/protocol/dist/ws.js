"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CLIENT_COMMAND_TYPES = exports.clientCommands = exports.wsEnvelopeSchema = void 0;
exports.buildServerEvent = buildServerEvent;
const zod_1 = require("zod");
const shared_1 = require("@6chong/shared");
const rest_1 = require("./rest");
/**
 * WS 协议（02 文档 §5）：点分消息名，v1 内只增不改。
 * 信封：{ v, t, id?, seq?, ts, d }
 */
exports.wsEnvelopeSchema = zod_1.z.object({
    v: zod_1.z.number().int().default(shared_1.WS_PROTOCOL_VERSION),
    t: zod_1.z.string().min(1).max(64),
    id: zod_1.z.string().max(64).optional(),
    seq: zod_1.z.number().int().nonnegative().optional(),
    ts: zod_1.z.number().int().nonnegative().optional(),
    d: zod_1.z.unknown(),
});
/* ---------------- 客户端命令 ---------------- */
exports.clientCommands = {
    'room.join': zod_1.z.object({
        roomId: zod_1.z.string().min(1),
        lastSeq: zod_1.z.number().int().nonnegative().optional(),
    }),
    'room.leave': zod_1.z.object({}).default({}),
    'seat.sit': zod_1.z.object({ seatNo: rest_1.seatNoSchema }),
    'seat.stand': zod_1.z.object({}).default({}),
    'seat.resume': zod_1.z.object({}).default({}),
    'player.ready': zod_1.z.object({ ready: zod_1.z.boolean() }),
    'game.start': zod_1.z.object({}).default({}),
    'game.play': zod_1.z.object({
        cards: zod_1.z.array(zod_1.z.number().int().min(0)).min(1).max(24),
        cmdId: zod_1.z.string().min(8).max(64),
    }),
    'game.pass': zod_1.z.object({ cmdId: zod_1.z.string().min(8).max(64) }),
    'game.hint': zod_1.z.object({}).default({}),
    'voice.start': zod_1.z.object({ mode: zod_1.z.enum(['ptt', 'vad']).default('ptt') }),
    'voice.text': zod_1.z.object({
        text: zod_1.z.string().min(1).max(200),
        confidence: zod_1.z.number().min(0).max(1).default(1),
        sessionId: zod_1.z.string().max(64).optional(),
    }),
    'voice.intent': zod_1.z.object({
        type: zod_1.z.string().max(24),
        payload: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).default({}),
        confidence: zod_1.z.number().min(0).max(1).default(1),
        cmdId: zod_1.z.string().min(8).max(64).optional(),
    }),
    'voice.stop': zod_1.z.object({ sessionId: zod_1.z.string().max(64).optional() }),
    'chat.text': zod_1.z.object({ text: zod_1.z.string().min(1).max(200) }),
    'room.settings.update': zod_1.z.object({ bgmPresetId: zod_1.z.string().max(64).optional() }),
    ping: zod_1.z.object({}).default({}),
};
exports.CLIENT_COMMAND_TYPES = Object.keys(exports.clientCommands);
function buildServerEvent(t, d, seq) {
    return { v: shared_1.WS_PROTOCOL_VERSION, t, seq, ts: Date.now(), d };
}
//# sourceMappingURL=ws.js.map