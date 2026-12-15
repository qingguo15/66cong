import { io, type Socket } from 'socket.io-client';
import type { ClientCommandPayload, ClientCommandType, WsEnvelope } from '@6chong/protocol';
import { api } from '../api/client';

/**
 * socket.io 实时客户端：票据鉴权、seq 对齐、指数退避重连、事件分发。
 *
 * 传输约定：socket.io 事件名 = 协议里的 t（如 'room.join'），载荷为完整信封
 * { v, t, id, ts, d }；若后端使用单一通道，可用 VITE_WS_CHANNEL 指定通道名。
 * 收到的帧同时兼容「事件名即类型」与「事件名固定、信封自带 t」两种形态。
 */

export type RealtimeStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

export type RealtimeEvent = { t: string; d: unknown; seq?: number };

type EventListener = (event: RealtimeEvent) => void;
type StatusListener = (status: RealtimeStatus) => void;

const WS_BASE = (import.meta.env.VITE_WS_BASE ?? '').replace(/\/+$/, '');
const WS_CHANNEL = import.meta.env.VITE_WS_CHANNEL ?? '';
const NAMESPACE = '/ws/game';
const PING_INTERVAL_MS = 15_000;

function asEnvelope(payload: unknown): WsEnvelope<unknown> | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const record = payload as Record<string, unknown>;
  if (typeof record.t === 'string' && 'd' in record) {
    return {
      v: typeof record.v === 'number' ? record.v : 1,
      t: record.t,
      id: typeof record.id === 'string' ? record.id : undefined,
      seq: typeof record.seq === 'number' ? record.seq : undefined,
      ts: typeof record.ts === 'number' ? record.ts : Date.now(),
      d: record.d,
    };
  }
  return null;
}

/** 单机模式命令入口：非空时 send/emit 不再走 socket，直接交给本地引擎 */
let localCommandHandler: ((t: string, d: unknown) => boolean) | null = null;

export function setLocalCommandHandler(handler: ((t: string, d: unknown) => boolean) | null): void {
  localCommandHandler = handler;
}

class RealtimeClient {
  private socket: Socket | null = null;
  private roomId: string | null = null;
  private namespace = NAMESPACE;
  private namespaceFallbackUsed = false;
  private seq = 0;
  private cmdSeq = 0;
  private status: RealtimeStatus = 'idle';
  private eventListeners = new Set<EventListener>();
  private statusListeners = new Set<StatusListener>();
  private pingTimer: number | null = null;

  getStatus(): RealtimeStatus {
    return this.status;
  }

  getLastSeq(): number {
    return this.seq;
  }

  onEvent(listener: EventListener): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  /** 连接并进入房间；重复调用（同一房间）只做一次 room.join，便于路由切换复用连接 */
  connect(roomId: string): void {
    if (localCommandHandler) {
      this.roomId = roomId;
      this.setStatus('open');
      return;
    }
    if (this.roomId === roomId && this.socket) {
      if (this.socket.connected) this.joinRoom();
      return;
    }
    this.roomId = roomId;
    this.seq = 0;
    this.openSocket();
  }

  private setStatus(next: RealtimeStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.statusListeners) listener(next);
  }

  private openSocket(): void {
    this.teardownSocket();
    this.setStatus('connecting');

    const url = WS_BASE ? `${WS_BASE}${this.namespace}` : `${window.location.origin}${this.namespace}`;
    const socket = io(url, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 30_000,
      reconnectionAttempts: Infinity,
      timeout: 10_000,
      autoConnect: false,
      auth: (callback: (data: object) => void) => {
        api
          .getTicket()
          .then((result) => callback({ ticket: result.ticket }))
          .catch(() => callback({ ticket: '' }));
      },
    });

    socket.on('connect', () => {
      this.setStatus('open');
      this.joinRoom();
      this.startPing();
    });

    socket.on('disconnect', (reason) => {
      this.stopPing();
      this.setStatus(reason === 'io client disconnect' ? 'closed' : 'reconnecting');
    });

    socket.on('connect_error', (error) => {
      const message = error instanceof Error ? error.message : '';
      if (!this.namespaceFallbackUsed && /namespace/i.test(message)) {
        // 后端若未启用 /ws/game 命名空间，退回默认命名空间再试一次
        this.namespaceFallbackUsed = true;
        this.namespace = '';
        window.setTimeout(() => {
          if (this.roomId) this.openSocket();
        }, 300);
        return;
      }
      this.setStatus('reconnecting');
    });

    socket.io.on('reconnect_attempt', () => this.setStatus('reconnecting'));
    socket.io.on('reconnect', () => this.setStatus('open'));
    socket.io.on('error', () => this.setStatus('reconnecting'));

    socket.onAny((eventName: string, payload: unknown) => {
      this.handleIncoming(eventName, payload);
    });

    this.socket = socket;
    socket.connect();
  }

  private handleIncoming(eventName: string, payload: unknown): void {
    const envelope = asEnvelope(payload);
    const t = envelope?.t ?? eventName;
    const d = envelope ? envelope.d : payload;
    const seq = envelope?.seq;

    if (typeof seq === 'number') {
      if (t === 'room.snapshot') {
        this.seq = seq;
      } else if (seq <= this.seq) {
        return;
      } else {
        this.seq = seq;
      }
    }

    for (const listener of this.eventListeners) listener({ t, d, seq });
  }

  private joinRoom(): void {
    if (!this.roomId) return;
    const lastSeq = this.seq > 0 ? this.seq : undefined;
    this.emit('room.join', lastSeq ? { roomId: this.roomId, lastSeq } : { roomId: this.roomId });
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = window.setInterval(() => {
      this.emit('ping', {});
    }, PING_INTERVAL_MS);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  send<T extends ClientCommandType>(t: T, d: ClientCommandPayload<T>): boolean {
    return this.emit(t, d);
  }

  emit(t: string, d: unknown): boolean {
    if (localCommandHandler) return localCommandHandler(t, d);
    const socket = this.socket;
    if (!socket || !socket.connected) return false;
    this.cmdSeq += 1;
    const envelope: WsEnvelope<unknown> = {
      v: 1,
      t,
      id: `c-${this.cmdSeq}-${Date.now().toString(36)}`,
      ts: Date.now(),
      d,
    };
    socket.emit(WS_CHANNEL || t, envelope);
    return true;
  }

  /** 离开房间（不立即断开，便于回到大厅后复用连接） */
  leaveRoom(): void {
    if (localCommandHandler) {
      this.roomId = null;
      this.seq = 0;
      return;
    }
    if (!this.roomId) return;
    this.emit('room.leave', {});
    this.roomId = null;
    this.seq = 0;
  }

  disconnect(): void {
    this.stopPing();
    this.teardownSocket();
    this.roomId = null;
    this.seq = 0;
    this.setStatus('closed');
  }

  private teardownSocket(): void {
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    socket.removeAllListeners();
    socket.disconnect();
  }
}

let singleton: RealtimeClient | null = null;

export function getRealtimeClient(): RealtimeClient {
  if (!singleton) singleton = new RealtimeClient();
  return singleton;
}
