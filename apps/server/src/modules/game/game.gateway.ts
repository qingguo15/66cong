import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { ZodError } from 'zod';
import {
  clientCommands,
  type ClientCommandType,
  type ServerEventPayloads,
  type SnapshotDto,
  type WsEnvelope,
} from '@6chong/protocol';
import { WS_PROTOCOL_VERSION } from '@6chong/shared';
import { AppLogger } from '../../infra/logger.service';
import { AppError } from '../../common/errors';
import { AuthService, type Principal } from '../auth/auth.service';
import { UserService } from '../user/user.service';
import { RoomManager } from './room-manager';
import type { RoomActor, ActorEvent } from './room-actor';
import { parseVoiceIntent } from '../voice/intent-parser';

type AuthedSocket = Socket & {
  data: {
    userId?: string;
    nickname?: string;
    isGuest?: boolean;
    roomId?: string;
    seatNo?: number | null;
    /** 握手鉴权是异步的（要查用户）；命令处理必须先等它完成，否则并发首帧会误报 UNAUTHORIZED */
    authReady?: Promise<void>;
  };
};

/**
 * Realtime Gateway（02 文档 §5）。
 * 只做鉴权、路由、按座位裁剪与广播；所有裁决在 RoomActor。
 */
@WebSocketGateway({
  namespace: '/ws/game',
  cors: { origin: '*', credentials: false },
  transports: ['websocket', 'polling'],
})
export class GameGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  /** 自己维护房间连接集合：不依赖 adapter 内部结构，重连/多端行为可控 */
  private readonly roomSockets = new Map<string, Set<AuthedSocket>>();

  constructor(
    private readonly auth: AuthService,
    private readonly users: UserService,
    private readonly manager: RoomManager,
    private readonly logger: AppLogger,
  ) {}

  afterInit(): void {
    this.manager.setEventSink((roomId, event) => this.broadcast(roomId, event));
  }

  handleConnection(socket: AuthedSocket): void {
    socket.data.authReady = this.authenticate(socket);
  }

  private async authenticate(socket: AuthedSocket): Promise<void> {
    try {
      const auth = socket.handshake.auth as { ticket?: string } | undefined;
      const ticket = auth?.ticket;
      if (!ticket) throw new AppError('WS_TICKET_INVALID', '缺少 WS 票据');
      const userId = this.auth.consumeWsTicket(ticket);
      const user = await this.users.requireById(userId);
      socket.data.userId = user.id;
      socket.data.nickname = user.nickname;
      socket.data.isGuest = user.isGuest;
      socket.data.seatNo = null;
      // 兼容两种客户端约定：emit('cmd', envelope) 或 emit(envelope.t, envelope)
      socket.onAny((eventName: string, ...args: unknown[]) => {
        if (eventName === 'cmd' || eventName === 'message') return;
        void this.dispatch(socket as AuthedSocket, args[0]);
      });
    } catch (error) {
      this.sendError(socket, error);
      socket.disconnect(true);
    }
  }

  async handleDisconnect(socket: AuthedSocket): Promise<void> {
    const { userId, roomId } = socket.data;
    if (!userId || !roomId) return;
    const set = this.roomSockets.get(roomId);
    set?.delete(socket);
    if (set && set.size === 0) this.roomSockets.delete(roomId);
    const remaining = [...(set ?? [])].filter((item) => item.data.userId === userId);
    if (remaining.length > 0) return;
    const actor = this.manager.getActorIfExists(roomId);
    if (actor) await actor.markDisconnected(userId);
  }

  /** 客户端统一 emit('cmd', 信封)，兼容 'message' */
  @SubscribeMessage('cmd')
  onCmd(@ConnectedSocket() socket: AuthedSocket, @MessageBody() envelope: unknown): void {
    void this.dispatch(socket, envelope);
  }

  @SubscribeMessage('message')
  onMessage(@ConnectedSocket() socket: AuthedSocket, @MessageBody() envelope: unknown): void {
    void this.dispatch(socket, envelope);
  }

  private async dispatch(socket: AuthedSocket, envelope: unknown): Promise<void> {
    // 等握手鉴权落定，避免客户端连上就发首帧时读到未初始化的 userId
    await socket.data.authReady;
    let parsed: { v: number; t: ClientCommandType; id?: string; d: unknown };
    try {
      const raw = envelope as Partial<WsEnvelope>;
      if (typeof raw?.t !== 'string') throw new AppError('VALIDATION_FAILED', '消息缺少 t');
      if (raw.v !== undefined && raw.v !== WS_PROTOCOL_VERSION) {
        this.sendError(socket, new AppError('PROTOCOL_VERSION_UNSUPPORTED', '协议版本不兼容'));
        socket.disconnect(true);
        return;
      }
      const type = raw.t as ClientCommandType;
      const schema = clientCommands[type];
      if (!schema) {
        this.sendError(socket, new AppError('VALIDATION_FAILED', `未知消息类型 ${type}`));
        return;
      }
      parsed = { v: WS_PROTOCOL_VERSION, t: type, id: raw.id, d: schema.parse(raw.d ?? {}) };
    } catch (error) {
      this.sendError(socket, error);
      return;
    }

    const { userId, nickname, isGuest } = socket.data;
    if (!userId) {
      this.sendError(socket, new AppError('UNAUTHORIZED', '连接未鉴权'));
      return;
    }
    const principal: Principal = { userId, nickname: nickname ?? '玩家', isGuest: Boolean(isGuest) };
    const cmdId = (parsed.d as { cmdId?: string }).cmdId;

    try {
      await this.route(socket, principal, parsed.t, parsed.d);
    } catch (error) {
      this.sendError(socket, error, cmdId);
    }
  }

  private async route(
    socket: AuthedSocket,
    user: Principal,
    type: ClientCommandType,
    data: unknown,
  ): Promise<void> {
    if (type === 'ping') return;

    if (type === 'room.join') {
      const payload = data as { roomId: string; lastSeq?: number };
      const actor = this.manager.getActor(payload.roomId);
      const seat = actor.seatOfUser(user.userId);
      socket.data.roomId = actor.roomId;
      socket.data.seatNo = seat ? seat.seatNo : null;
      await socket.join(roomKey(actor.roomId));
      const set = this.roomSockets.get(actor.roomId) ?? new Set<AuthedSocket>();
      set.add(socket);
      this.roomSockets.set(actor.roomId, set);
      if (seat) this.manager.bindUser(user.userId, actor.roomId);
      await actor.markConnected(user.userId);
      this.sendResume(socket, actor, payload.lastSeq);
      return;
    }

    const roomId = socket.data.roomId;
    if (!roomId) throw new AppError('ROOM_NOT_FOUND', '请先 room.join');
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
        const { seatNo } = data as { seatNo: number };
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
      case 'seat.takeover': {
        const { seatNo } = data as { seatNo: number };
        const mode = await this.manager.takeover(roomId, user, seatNo).then((r) => r.mode);
        // 等待态立即落座；对局中下一轮生效，座位号在 room.seat.updated 广播时同步
        if (mode === 'immediate') socket.data.seatNo = seatNo;
        break;
      }
      case 'room.kick': {
        const { seatNo } = data as { seatNo: number };
        await this.manager.kick(roomId, user, seatNo);
        break;
      }
      case 'room.owner.transfer': {
        const { seatNo } = data as { seatNo: number };
        await this.manager.transferOwner(roomId, user, seatNo);
        break;
      }
      case 'player.ready': {
        const { ready } = data as { ready: boolean };
        await actor.ready(user, ready);
        break;
      }
      case 'game.start': {
        await actor.start(user);
        break;
      }
      case 'game.play': {
        const payload = data as { cards: number[]; cmdId: string };
        await actor.play(user, payload.cards, payload.cmdId);
        break;
      }
      case 'game.pass': {
        const payload = data as { cmdId: string };
        await actor.pass(user, payload.cmdId);
        break;
      }
      case 'game.hint': {
        const combos = await actor.hint(user);
        socket.emit('event', {
          v: WS_PROTOCOL_VERSION,
          t: 'game.hint',
          seq: actor.seq,
          ts: Date.now(),
          d: { combos },
        });
        break;
      }
      case 'chat.text': {
        const { text } = data as { text: string };
        await actor.chat(user, text);
        break;
      }
      case 'voice.text': {
        const { text, confidence } = data as { text: string; confidence: number };
        const seat = actor.seatOfUser(user.userId);
        const hand = seat ? actor.handOf(seat.seatNo) : [];
        const parsed = parseVoiceIntent(text, hand);
        this.emitVoiceIntent(socket, parsed.intent, confidence);
        await this.applyVoiceIntent(socket, actor, user, parsed.intent as unknown as VoiceAction, confidence);
        break;
      }
      case 'voice.intent': {
        const payload = data as { type: string; payload: Record<string, unknown>; confidence: number };
        this.emitVoiceIntent(socket, payload, payload.confidence);
        break;
      }
      case 'voice.start':
      case 'voice.stop':
        // 语音计量在 E6 接 ASR 时补；当前只做输入法，不落音频
        break;
      case 'room.settings.update': {
        const payload = data as { bgmPresetId?: string };
        await actor.updateSettings(user, payload);
        break;
      }
      default: {
        throw new AppError('VALIDATION_FAILED', `未实现的消息类型 ${type}`);
      }
    }
  }

  private async applyVoiceIntent(
    socket: AuthedSocket,
    actor: RoomActor,
    user: Principal,
    intent: VoiceAction,
    confidence: number,
  ): Promise<void> {
    if (confidence < 0.6) return;
    const cmdId = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    switch (intent.type) {
      case 'PASS':
        await actor.pass(user, cmdId);
        break;
      case 'HINT': {
        const combos = await actor.hint(user);
        socket.emit('event', {
          v: WS_PROTOCOL_VERSION,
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
        const cards = (intent.cards as number[] | undefined) ?? [];
        if (cards.length > 0) await actor.play(user, cards, cmdId);
        break;
      }
      case 'CHAT': {
        const text = String(intent.text ?? '');
        if (text) await actor.chat(user, text);
        break;
      }
      default:
        break;
    }
  }

  private emitVoiceIntent(socket: AuthedSocket, intent: unknown, confidence: number): void {
    const typed = intent as { type: string };
    socket.emit('event', {
      v: WS_PROTOCOL_VERSION,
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

  private sendResume(socket: AuthedSocket, actor: RoomActor, lastSeq?: number): void {
    const seatNo = socket.data.seatNo ?? null;
    const canPatch =
      typeof lastSeq === 'number' &&
      lastSeq > 0 &&
      lastSeq <= actor.seq &&
      actor.seq - lastSeq <= 200;
    if (canPatch) {
      const events = actor.eventsSince(lastSeq ?? 0).map((event) => this.envelopeFor(actor, event, seatNo));
      socket.emit('event', {
        v: WS_PROTOCOL_VERSION,
        t: 'room.patch',
        seq: actor.seq,
        ts: Date.now(),
        d: { events, seq: actor.seq },
      });
      return;
    }
    socket.emit('event', {
      v: WS_PROTOCOL_VERSION,
      t: 'room.snapshot',
      seq: actor.seq,
      ts: Date.now(),
      d: actor.snapshot(seatNo),
    });
  }

  private broadcast(roomId: string, event: ActorEvent): void {
    const sockets = this.roomSockets.get(roomId);
    if (!sockets || sockets.size === 0) return;
    const actor = this.manager.getActorIfExists(roomId);
    if (!actor) return;
    for (const socket of sockets) {
      if (!socket.connected) continue;
      // 定向事件（如被房主踢出）只发给目标用户
      if (event.to && socket.data.userId !== event.to) continue;
      if (event.t === 'room.seat.updated') {
        const payload = event.d as ServerEventPayloads['room.seat.updated'];
        // 座位归属变化时同步连接的座位号，保证后续 game.dealt 手牌裁剪正确
        if (payload.userId && payload.userId === socket.data.userId) {
          socket.data.seatNo = payload.seatNo;
        } else if (!payload.userId && socket.data.seatNo === payload.seatNo) {
          socket.data.seatNo = null;
        }
      }
      if (event.t === 'auth.kicked' && event.to === socket.data.userId) {
        socket.data.seatNo = null;
        socket.data.roomId = undefined;
        sockets.delete(socket);
        void socket.leave(roomKey(roomId));
      }
      const seatNo = socket.data.seatNo ?? null;
      socket.emit('event', this.envelopeFor(actor, event, seatNo));
    }
    if (sockets.size === 0) this.roomSockets.delete(roomId);
  }

  private envelopeFor(actor: RoomActor, event: ActorEvent, seatNo: number | null): WsEnvelope {
    return {
      v: WS_PROTOCOL_VERSION,
      t: event.t,
      seq: event.seq,
      ts: Date.now(),
      d: this.tailor(actor, event, seatNo),
    };
  }

  /** 信息隔离的核心：game.dealt 只把本人手牌发给本人；快照按连接生成。 */
  private tailor(actor: RoomActor, event: ActorEvent, seatNo: number | null): unknown {
    if (event.t === 'room.snapshot') return actor.snapshot(seatNo);
    if (event.t === 'game.dealt') {
      const payload = event.d as ServerEventPayloads['game.dealt'];
      return {
        roundNo: payload.roundNo,
        handCounts: payload.handCounts,
        hand: seatNo !== null ? actor.handOf(seatNo) : [],
      };
    }
    return event.d;
  }

  private sendError(socket: AuthedSocket, error: unknown, cmdId?: string): void {
    let code = 'INTERNAL';
    let message = '服务异常';
    let details: Record<string, unknown> | undefined;
    if (error instanceof AppError) {
      code = error.code;
      message = error.message;
      details = error.details;
    } else if (error instanceof ZodError) {
      code = 'VALIDATION_FAILED';
      message = '参数校验失败';
      details = { issues: error.issues.map((i) => i.message) };
    } else if (error instanceof Error) {
      message = error.message;
      this.logger.error({ socketId: socket.id, error: error.stack }, 'ws command failed');
    }
    socket.emit('event', {
      v: WS_PROTOCOL_VERSION,
      t: 'error',
      ts: Date.now(),
      d: { code, message, cmdId, details },
    });
  }
}

type VoiceAction = { type: string; cards?: number[]; text?: string };

function roomKey(roomId: string): string {
  return `room:${roomId}`;
}

export type { SnapshotDto };
