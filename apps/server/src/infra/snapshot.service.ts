import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../common/config';

export type SnapshotRecord = {
  seq: number;
  savedAt: number;
  payload: unknown;
};

/** 房间快照存储（02 文档 §3：room:{id}:state，TTL 2h）。 */
export interface SnapshotStorePort {
  save(roomId: string, snapshot: SnapshotRecord, ttlSec: number): Promise<void>;
  load(roomId: string): Promise<SnapshotRecord | null>;
  delete(roomId: string): Promise<void>;
}

class MemorySnapshotStore implements SnapshotStorePort {
  private items = new Map<string, { record: SnapshotRecord; expiresAt: number }>();

  async save(roomId: string, snapshot: SnapshotRecord, ttlSec: number): Promise<void> {
    this.items.set(roomId, { record: snapshot, expiresAt: Date.now() + ttlSec * 1000 });
  }

  async load(roomId: string): Promise<SnapshotRecord | null> {
    const item = this.items.get(roomId);
    if (!item) return null;
    if (item.expiresAt < Date.now()) {
      this.items.delete(roomId);
      return null;
    }
    return item.record;
  }

  async delete(roomId: string): Promise<void> {
    this.items.delete(roomId);
  }
}

class RedisSnapshotStore implements SnapshotStorePort {
  private client: Redis;

  constructor(url: string) {
    this.client = new Redis(url, { lazyConnect: false, maxRetriesPerRequest: 2 });
  }

  private key(roomId: string): string {
    return `room:${roomId}:state`;
  }

  async save(roomId: string, snapshot: SnapshotRecord, ttlSec: number): Promise<void> {
    // TODO(perf): 快照体积大时切 MessagePack（02 文档约定），当前 JSON 便于排障。
    await this.client.set(this.key(roomId), JSON.stringify(snapshot), 'EX', ttlSec);
  }

  async load(roomId: string): Promise<SnapshotRecord | null> {
    const raw = await this.client.get(this.key(roomId));
    return raw ? (JSON.parse(raw) as SnapshotRecord) : null;
  }

  async delete(roomId: string): Promise<void> {
    await this.client.del(this.key(roomId));
  }
}

@Injectable()
export class SnapshotService implements SnapshotStorePort, OnModuleDestroy {
  private readonly logger = new Logger(SnapshotService.name);
  private readonly store: SnapshotStorePort;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.store = config.snapshots === 'redis' && config.REDIS_URL
      ? new RedisSnapshotStore(config.REDIS_URL)
      : new MemorySnapshotStore();
    this.logger.log(`snapshot store=${config.snapshots === 'redis' ? 'redis' : 'memory'}`);
  }

  save(roomId: string, snapshot: SnapshotRecord, ttlSec = 7200): Promise<void> {
    return this.store.save(roomId, snapshot, ttlSec);
  }

  load(roomId: string): Promise<SnapshotRecord | null> {
    return this.store.load(roomId);
  }

  delete(roomId: string): Promise<void> {
    return this.store.delete(roomId);
  }

  async onModuleDestroy(): Promise<void> {
    const maybe = this.store as unknown as { client?: Redis };
    if (maybe.client) await maybe.client.quit();
  }
}
