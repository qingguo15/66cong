import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import type { RoundState } from '@6chong/game-core';
import { APP_CONFIG, type AppConfig } from '../common/config';
import type { RoomState } from '../modules/game/room.types';

/** 单条房间事件（与 RoomActor 内存事件缓冲同构，用于重连补差与重启恢复）。 */
export type RoomEventRecord = { seq: number; t: string; d: unknown };

/**
 * 房间运行时快照（02 文档 §3：room:{roomId}:state）。
 * 含服务端机密（round.hands / seed），**只允许落 Redis，绝不下发客户端**；
 * 客户端快照由 RoomActor.snapshot(seatNo) 按座位裁剪生成。
 */
export type RoomRuntimeSnapshot = {
  v: 1;
  seq: number;
  savedAt: number;
  room: RoomState;
  round: RoundState | null;
  /** 幂等键 `seatNo:cmdId` → 处理时间戳；重启后继续去重，避免重复出牌/重复结算 */
  idempotency: Array<[string, number]>;
};

/** 房间快照 + 事件流存储端口：Redis 实现用于生产，内存实现用于本地零依赖与单测。 */
export interface SnapshotStorePort {
  readonly driver: 'memory' | 'redis';
  saveRoom(roomId: string, snapshot: RoomRuntimeSnapshot, ttlSec: number): Promise<void>;
  loadRoom(roomId: string): Promise<RoomRuntimeSnapshot | null>;
  deleteRoom(roomId: string): Promise<void>;
  /** 启动恢复用：列出仍有快照的房间（内存实现只看本进程） */
  listRoomIds(): Promise<string[]>;
  appendEvent(roomId: string, event: RoomEventRecord, ttlSec: number): Promise<void>;
  listEvents(roomId: string): Promise<RoomEventRecord[]>;
}

const SNAPSHOT_TTL_SEC = 7200;
const EVENT_TTL_SEC = 7200;
const EVENT_MAXLEN = 2000;

type Cached = { record: RoomRuntimeSnapshot; expiresAt: number };
type CachedEvents = { items: RoomEventRecord[]; expiresAt: number };

class MemorySnapshotStore implements SnapshotStorePort {
  readonly driver = 'memory' as const;
  private items = new Map<string, Cached>();
  private eventItems = new Map<string, CachedEvents>();

  async saveRoom(roomId: string, snapshot: RoomRuntimeSnapshot, ttlSec: number): Promise<void> {
    this.items.set(roomId, { record: snapshot, expiresAt: Date.now() + ttlSec * 1000 });
  }

  async loadRoom(roomId: string): Promise<RoomRuntimeSnapshot | null> {
    const item = this.items.get(roomId);
    if (!item) return null;
    if (item.expiresAt < Date.now()) {
      this.items.delete(roomId);
      return null;
    }
    return item.record;
  }

  async deleteRoom(roomId: string): Promise<void> {
    this.items.delete(roomId);
    this.eventItems.delete(roomId);
  }

  async listRoomIds(): Promise<string[]> {
    const ids: string[] = [];
    for (const [roomId, item] of this.items) {
      if (item.expiresAt < Date.now()) {
        this.items.delete(roomId);
        continue;
      }
      ids.push(roomId);
    }
    return ids;
  }

  async appendEvent(roomId: string, event: RoomEventRecord, ttlSec: number): Promise<void> {
    const cached = this.eventItems.get(roomId) ?? { items: [], expiresAt: 0 };
    if (cached.items.some((item) => item.seq === event.seq)) return;
    cached.items.push(event);
    if (cached.items.length > EVENT_MAXLEN) cached.items.splice(0, cached.items.length - EVENT_MAXLEN);
    cached.expiresAt = Date.now() + ttlSec * 1000;
    this.eventItems.set(roomId, cached);
  }

  async listEvents(roomId: string): Promise<RoomEventRecord[]> {
    const cached = this.eventItems.get(roomId);
    if (!cached) return [];
    if (cached.expiresAt < Date.now()) {
      this.eventItems.delete(roomId);
      return [];
    }
    return [...cached.items].sort((a, b) => a.seq - b.seq);
  }
}

class RedisSnapshotStore implements SnapshotStorePort {
  readonly driver = 'redis' as const;
  private client: Redis;

  constructor(url: string) {
    this.client = new Redis(url, { lazyConnect: false, maxRetriesPerRequest: 2 });
    // 快照/事件流是旁路：连不上 Redis 只告警，不拖垮对局
    this.client.on('error', (error) => {
      new Logger('RedisSnapshotStore').warn(`redis error: ${String(error.message ?? error)}`);
    });
  }

  private stateKey(roomId: string): string {
    return `room:${roomId}:state`;
  }

  private eventsKey(roomId: string): string {
    return `room:${roomId}:events`;
  }

  async saveRoom(roomId: string, snapshot: RoomRuntimeSnapshot, ttlSec: number): Promise<void> {
    // 02 文档写 MessagePack；当前 JSON 便于排障，键与 TTL 保持一致。
    await this.client.set(this.stateKey(roomId), JSON.stringify(snapshot), 'EX', ttlSec);
  }

  async loadRoom(roomId: string): Promise<RoomRuntimeSnapshot | null> {
    const raw = await this.client.get(this.stateKey(roomId));
    return raw ? (JSON.parse(raw) as RoomRuntimeSnapshot) : null;
  }

  async deleteRoom(roomId: string): Promise<void> {
    await this.client.del(this.stateKey(roomId), this.eventsKey(roomId));
  }

  async listRoomIds(): Promise<string[]> {
    const ids: string[] = [];
    let cursor = '0';
    do {
      const [next, keys] = await this.client.scan(cursor, 'MATCH', 'room:*:state', 'COUNT', 200);
      cursor = next;
      for (const key of keys) {
        const match = /^room:(.+):state$/.exec(key);
        if (match) ids.push(match[1]);
      }
    } while (cursor !== '0');
    return ids;
  }

  async appendEvent(roomId: string, event: RoomEventRecord, ttlSec: number): Promise<void> {
    const key = this.eventsKey(roomId);
    await this.client
      .pipeline()
      .xadd(
        key,
        'MAXLEN',
        '~',
        EVENT_MAXLEN,
        '*',
        'seq',
        String(event.seq),
        't',
        event.t,
        'd',
        JSON.stringify(event.d ?? null),
      )
      .expire(key, ttlSec)
      .exec();
  }

  async listEvents(roomId: string): Promise<RoomEventRecord[]> {
    const rows = await this.client.xrange(this.eventsKey(roomId), '-', '+');
    return rows.map(([, fields]) => {
      const map = new Map<string, string>();
      for (let i = 0; i < fields.length; i += 2) map.set(fields[i], fields[i + 1]);
      return {
        seq: Number(map.get('seq') ?? 0),
        t: String(map.get('t') ?? ''),
        d: JSON.parse(map.get('d') ?? 'null'),
      } satisfies RoomEventRecord;
    });
  }

  async quit(): Promise<void> {
    await this.client.quit();
  }
}

/**
 * 房间快照与事件流（01 文档 §3 / 02 文档 §3）。
 * RoomActor 每次状态变更都写入快照 + 追加事件，服务重启后由 RoomManager 从这里恢复。
 */
@Injectable()
export class SnapshotService implements OnModuleDestroy {
  private readonly logger = new Logger(SnapshotService.name);
  private readonly store: SnapshotStorePort;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.store =
      config.snapshots === 'redis' && config.REDIS_URL
        ? new RedisSnapshotStore(config.REDIS_URL)
        : new MemorySnapshotStore();
    this.logger.log(`snapshot store=${this.store.driver}`);
  }

  get driver(): 'memory' | 'redis' {
    return this.store.driver;
  }

  saveRoom(roomId: string, snapshot: RoomRuntimeSnapshot, ttlSec = SNAPSHOT_TTL_SEC): Promise<void> {
    return this.store.saveRoom(roomId, snapshot, ttlSec);
  }

  loadRoom(roomId: string): Promise<RoomRuntimeSnapshot | null> {
    return this.store.loadRoom(roomId);
  }

  deleteRoom(roomId: string): Promise<void> {
    return this.store.deleteRoom(roomId);
  }

  listRoomIds(): Promise<string[]> {
    return this.store.listRoomIds();
  }

  appendEvent(roomId: string, event: RoomEventRecord, ttlSec = EVENT_TTL_SEC): Promise<void> {
    return this.store.appendEvent(roomId, event, ttlSec);
  }

  listEvents(roomId: string): Promise<RoomEventRecord[]> {
    return this.store.listEvents(roomId);
  }

  async onModuleDestroy(): Promise<void> {
    const maybe = this.store as unknown as { quit?: () => Promise<void> };
    if (maybe.quit) await maybe.quit();
  }
}
