"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GameGateway = void 0;
const websockets_1 = require("@nestjs/websockets");
const zod_1 = require("zod");
const protocol_1 = require("@6chong/protocol");
const shared_1 = require("@6chong/shared");
const logger_service_1 = require("../../infra/logger.service");
const errors_1 = require("../../common/errors");
const auth_service_1 = require("../auth/auth.service");
const user_service_1 = require("../user/user.service");
const room_manager_1 = require("./room-manager");
const intent_parser_1 = require("../voice/intent-parser");
/**
 * Realtime Gateway（02 文档 §5）。
 * 只做鉴权、路由、按座位裁剪与广播；所有裁决在 RoomActor。
 */
let GameGateway = class GameGateway {
    constructor(auth, users, manager, logger) {
        this.auth = auth;
        this.users = users;
        this.manager = manager;
        this.logger = logger;
        /** 自己维护房间连接集合：不依赖 adapter 内部结构，重连/多端行为可控 */
        this.roomSockets = new Map();
    }
    afterInit() {
        this.manager.setEventSink((roomId, event) => this.broadcast(roomId, event));
    }
    handleConnection(socket) {
        socket.data.authReady = this.authenticate(socket);
    }
    async authenticate(socket) {
        try {
            const auth = socket.handshake.auth;
            const ticket = auth?.ticket;
            if (!ticket)
                throw new errors_1.AppError('WS_TICKET_INVALID', '缺少 WS 票据');
            const userId = this.auth.consumeWsTicket(ticket);
            const user = await this.users.requireById(userId);
            socket.data.userId = user.id;
            socket.data.nickname = user.nickname;
            socket.data.isGuest = user.isGuest;
            socket.data.seatNo = null;
            // 兼容两种客户端约定：emit('cmd', envelope) 或 emit(envelope.t, envelope)
            socket.onAny((eventName, ...args) => {
                if (eventName === 'cmd' || eventName === 'message')
                    return;
                void this.dispatch(socket, args[0]);
            });
        }
        catch (error) {
            this.sendError(socket, error);
            socket.disconnect(true);
        }
    }
    async handleDisconnect(socket) {
        const { userId, roomId } = socket.data;
        if (!userId || !roomId)
            return;
        const set = this.roomSockets.get(roomId);
        set?.delete(socket);
        if (set && set.size === 0)
            this.roomSockets.delete(roomId);
        const remaining = [...(set ?? [])].filter((item) => item.data.userId === userId);
        if (remaining.length > 0)
            return;
        const actor = this.manager.getActorIfExists(roomId);
        if (actor)
            await actor.markDisconnected(userId);
    }
    /** 客户端统一 emit('cmd', 信封)，兼容 'message' */
    onCmd(socket, envelope) {
        void this.dispatch(socket, envelope);
    }
    onMessage(socket, envelope) {
        void this.dispatch(socket, envelope);
    }
    async dispatch(socket, envelope) {
        // 等握手鉴权落定，避免客户端连上就发首帧时读到未初始化的 userId
        await socket.data.authReady;
        let parsed;
        try {
            const raw = envelope;
            if (typeof raw?.t !== 'string')
                throw new errors_1.AppError('VALIDATION_FAILED', '消息缺少 t');
            if (raw.v !== undefined && raw.v !== shared_1.WS_PROTOCOL_VERSION) {
                this.sendError(socket, new errors_1.AppError('PROTOCOL_VERSION_UNSUPPORTED', '协议版本不兼容'));
                socket.disconnect(true);
                return;
            }
            const type = raw.t;
            const schema = protocol_1.clientCommands[type];
            if (!schema) {
                this.sendError(socket, new errors_1.AppError('VALIDATION_FAILED', `未知消息类型 ${type}`));
                return;
            }
            parsed = { v: shared_1.WS_PROTOCOL_VERSION, t: type, id: raw.id, d: schema.parse(raw.d ?? {}) };
        }
        catch (error) {
            this.sendError(socket, error);
            return;
        }
        const { userId, nickname, isGuest } = socket.data;
        if (!userId) {
            this.sendError(socket, new errors_1.AppError('UNAUTHORIZED', '连接未鉴权'));
            return;
        }
        const principal = { userId, nickname: nickname ?? '玩家', isGuest: Boolean(isGuest) };
        const cmdId = parsed.d.cmdId;
        try {
            await this.route(socket, principal, parsed.t, parsed.d);
        }
        catch (error) {
            this.sendError(socket, error, cmdId);
        }
    }
    async route(socket, user, type, data) {
        if (type === 'ping')
            return;
        if (type === 'room.join') {
            const payload = data;
            const actor = this.manager.getActor(payload.roomId);
            const seat = actor.seatOfUser(user.userId);
            socket.data.roomId = actor.roomId;
            socket.data.seatNo = seat ? seat.seatNo : null;
            await socket.join(roomKey(actor.roomId));
            const set = this.roomSockets.get(actor.roomId) ?? new Set();
            set.add(socket);
            this.roomSockets.set(actor.roomId, set);
            if (seat)
                this.manager.bindUser(user.userId, actor.roomId);
            await actor.markConnected(user.userId);
            this.sendResume(socket, actor, payload.lastSeq);
            return;
        }
        const roomId = socket.data.roomId;
        if (!roomId)
            throw new errors_1.AppError('ROOM_NOT_FOUND', '请先 room.join');
        const actor = this.manager.getActor(roomId);
        switch (type) {
            case 'room.leave': {
                await this.manager.leave(roomId, user);
                socket.data.seatNo = null;
                this.roomSockets.get(roomId)?.delete(socket);
                await socket.leave(roomKey(roomId));
                break;
            }
            case 'seat.sit': {
                const { seatNo } = data;
                await this.manager.sit(roomId, user, seatNo);
                socket.data.seatNo = seatNo;
                break;
            }
            case 'seat.stand': {
                await this.manager.stand(roomId, user);
                socket.data.seatNo = null;
                break;
            }
            case 'seat.resume': {
                await actor.resume(user);
                break;
            }
            case 'player.ready': {
                const { ready } = data;
                await actor.ready(user, ready);
                break;
            }
            case 'game.start': {
                await actor.start(user);
                break;
            }
            case 'game.play': {
                const payload = data;
                await actor.play(user, payload.cards, payload.cmdId);
                break;
            }
            case 'game.pass': {
                const payload = data;
                await actor.pass(user, payload.cmdId);
                break;
            }
            case 'game.hint': {
                const combos = await actor.hint(user);
                socket.emit('event', {
                    v: shared_1.WS_PROTOCOL_VERSION,
                    t: 'game.hint',
                    seq: actor.seq,
                    ts: Date.now(),
                    d: { combos },
                });
                break;
            }
            case 'chat.text': {
                const { text } = data;
                await actor.chat(user, text);
                break;
            }
            case 'voice.text': {
                const { text, confidence } = data;
                const seat = actor.seatOfUser(user.userId);
                const hand = seat ? actor.handOf(seat.seatNo) : [];
                const parsed = (0, intent_parser_1.parseVoiceIntent)(text, hand);
                this.emitVoiceIntent(socket, parsed.intent, confidence);
                await this.applyVoiceIntent(socket, actor, user, parsed.intent, confidence);
                break;
            }
            case 'voice.intent': {
                const payload = data;
                this.emitVoiceIntent(socket, payload, payload.confidence);
                break;
            }
            case 'voice.start':
            case 'voice.stop':
                // 语音计量在 E6 接 ASR 时补；当前只做输入法，不落音频
                break;
            case 'room.settings.update': {
                const payload = data;
                await actor.updateSettings(user, payload);
                break;
            }
            default: {
                throw new errors_1.AppError('VALIDATION_FAILED', `未实现的消息类型 ${type}`);
            }
        }
    }
    async applyVoiceIntent(socket, actor, user, intent, confidence) {
        if (confidence < 0.6)
            return;
        const cmdId = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        switch (intent.type) {
            case 'PASS':
                await actor.pass(user, cmdId);
                break;
            case 'HINT': {
                const combos = await actor.hint(user);
                socket.emit('event', {
                    v: shared_1.WS_PROTOCOL_VERSION,
                    t: 'game.hint',
                    seq: actor.seq,
                    ts: Date.now(),
                    d: { combos },
                });
                break;
            }
            case 'READY':
                await actor.ready(user, true);
                break;
            case 'START':
                await actor.start(user);
                break;
            case 'PLAY_CARDS': {
                const cards = intent.cards ?? [];
                if (cards.length > 0)
                    await actor.play(user, cards, cmdId);
                break;
            }
            case 'CHAT': {
                const text = String(intent.text ?? '');
                if (text)
                    await actor.chat(user, text);
                break;
            }
            default:
                break;
        }
    }
    emitVoiceIntent(socket, intent, confidence) {
        const typed = intent;
        socket.emit('event', {
            v: shared_1.WS_PROTOCOL_VERSION,
            t: 'voice.intent',
            ts: Date.now(),
            d: {
                type: typed.type,
                payload: intent,
                confidence,
                requiresConfirm: typed.type === 'PLAY_CARDS',
            },
        });
    }
    /* ------------------------------ 广播与裁剪 ------------------------------ */
    sendResume(socket, actor, lastSeq) {
        const seatNo = socket.data.seatNo ?? null;
        const canPatch = typeof lastSeq === 'number' &&
            lastSeq > 0 &&
            lastSeq <= actor.seq &&
            actor.seq - lastSeq <= 200;
        if (canPatch) {
            const events = actor.eventsSince(lastSeq ?? 0).map((event) => this.envelopeFor(actor, event, seatNo));
            socket.emit('event', {
                v: shared_1.WS_PROTOCOL_VERSION,
                t: 'room.patch',
                seq: actor.seq,
                ts: Date.now(),
                d: { events, seq: actor.seq },
            });
            return;
        }
        socket.emit('event', {
            v: shared_1.WS_PROTOCOL_VERSION,
            t: 'room.snapshot',
            seq: actor.seq,
            ts: Date.now(),
            d: actor.snapshot(seatNo),
        });
    }
    broadcast(roomId, event) {
        const sockets = this.roomSockets.get(roomId);
        if (!sockets || sockets.size === 0)
            return;
        const actor = this.manager.getActorIfExists(roomId);
        if (!actor)
            return;
        for (const socket of sockets) {
            if (!socket.connected)
                continue;
            const seatNo = socket.data.seatNo ?? null;
            socket.emit('event', this.envelopeFor(actor, event, seatNo));
        }
    }
    envelopeFor(actor, event, seatNo) {
        return {
            v: shared_1.WS_PROTOCOL_VERSION,
            t: event.t,
            seq: event.seq,
            ts: Date.now(),
            d: this.tailor(actor, event, seatNo),
        };
    }
    /** 信息隔离的核心：game.dealt 只把本人手牌发给本人；快照按连接生成。 */
    tailor(actor, event, seatNo) {
        if (event.t === 'room.snapshot')
            return actor.snapshot(seatNo);
        if (event.t === 'game.dealt') {
            const payload = event.d;
            return {
                roundNo: payload.roundNo,
                handCounts: payload.handCounts,
                hand: seatNo !== null ? actor.handOf(seatNo) : [],
            };
        }
        return event.d;
    }
    sendError(socket, error, cmdId) {
        let code = 'INTERNAL';
        let message = '服务异常';
        let details;
        if (error instanceof errors_1.AppError) {
            code = error.code;
            message = error.message;
            details = error.details;
        }
        else if (error instanceof zod_1.ZodError) {
            code = 'VALIDATION_FAILED';
            message = '参数校验失败';
            details = { issues: error.issues.map((i) => i.message) };
        }
        else if (error instanceof Error) {
            message = error.message;
            this.logger.error({ socketId: socket.id, error: error.stack }, 'ws command failed');
        }
        socket.emit('event', {
            v: shared_1.WS_PROTOCOL_VERSION,
            t: 'error',
            ts: Date.now(),
            d: { code, message, cmdId, details },
        });
    }
};
exports.GameGateway = GameGateway;
__decorate([
    (0, websockets_1.WebSocketServer)(),
    __metadata("design:type", Function)
], GameGateway.prototype, "server", void 0);
__decorate([
    (0, websockets_1.SubscribeMessage)('cmd'),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], GameGateway.prototype, "onCmd", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('message'),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], GameGateway.prototype, "onMessage", null);
exports.GameGateway = GameGateway = __decorate([
    (0, websockets_1.WebSocketGateway)({
        namespace: '/ws/game',
        cors: { origin: '*', credentials: false },
        transports: ['websocket', 'polling'],
    }),
    __metadata("design:paramtypes", [auth_service_1.AuthService,
        user_service_1.UserService,
        room_manager_1.RoomManager,
        logger_service_1.AppLogger])
], GameGateway);
function roomKey(roomId) {
    return `room:${roomId}`;
}
//# sourceMappingURL=game.gateway.js.map