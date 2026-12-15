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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var SnapshotService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SnapshotService = void 0;
const common_1 = require("@nestjs/common");
const ioredis_1 = __importDefault(require("ioredis"));
const config_1 = require("../common/config");
const SNAPSHOT_TTL_SEC = 7200;
const EVENT_TTL_SEC = 7200;
const EVENT_MAXLEN = 2000;
class MemorySnapshotStore {
    constructor() {
        this.driver = 'memory';
        this.items = new Map();
        this.eventItems = new Map();
    }
    async saveRoom(roomId, snapshot, ttlSec) {
        this.items.set(roomId, { record: snapshot, expiresAt: Date.now() + ttlSec * 1000 });
    }
    async loadRoom(roomId) {
        const item = this.items.get(roomId);
        if (!item)
            return null;
        if (item.expiresAt < Date.now()) {
            this.items.delete(roomId);
            return null;
        }
        return item.record;
    }
    async deleteRoom(roomId) {
        this.items.delete(roomId);
        this.eventItems.delete(roomId);
    }
    async listRoomIds() {
        const ids = [];
        for (const [roomId, item] of this.items) {
            if (item.expiresAt < Date.now()) {
                this.items.delete(roomId);
                continue;
            }
            ids.push(roomId);
        }
        return ids;
    }
    async appendEvent(roomId, event, ttlSec) {
        const cached = this.eventItems.get(roomId) ?? { items: [], expiresAt: 0 };
        if (cached.items.some((item) => item.seq === event.seq))
            return;
        cached.items.push(event);
        if (cached.items.length > EVENT_MAXLEN)
            cached.items.splice(0, cached.items.length - EVENT_MAXLEN);
        cached.expiresAt = Date.now() + ttlSec * 1000;
        this.eventItems.set(roomId, cached);
    }
    async listEvents(roomId) {
        const cached = this.eventItems.get(roomId);
        if (!cached)
            return [];
        if (cached.expiresAt < Date.now()) {
            this.eventItems.delete(roomId);
            return [];
        }
        return [...cached.items].sort((a, b) => a.seq - b.seq);
    }
}
class RedisSnapshotStore {
    constructor(url) {
        this.driver = 'redis';
        this.client = new ioredis_1.default(url, { lazyConnect: false, maxRetriesPerRequest: 2 });
        // 快照/事件流是旁路：连不上 Redis 只告警，不拖垮对局
        this.client.on('error', (error) => {
            new common_1.Logger('RedisSnapshotStore').warn(`redis error: ${String(error.message ?? error)}`);
        });
    }
    stateKey(roomId) {
        return `room:${roomId}:state`;
    }
    eventsKey(roomId) {
        return `room:${roomId}:events`;
    }
    async saveRoom(roomId, snapshot, ttlSec) {
        // 02 文档写 MessagePack；当前 JSON 便于排障，键与 TTL 保持一致。
        await this.client.set(this.stateKey(roomId), JSON.stringify(snapshot), 'EX', ttlSec);
    }
    async loadRoom(roomId) {
        const raw = await this.client.get(this.stateKey(roomId));
        return raw ? JSON.parse(raw) : null;
    }
    async deleteRoom(roomId) {
        await this.client.del(this.stateKey(roomId), this.eventsKey(roomId));
    }
    async listRoomIds() {
        const ids = [];
        let cursor = '0';
        do {
            const [next, keys] = await this.client.scan(cursor, 'MATCH', 'room:*:state', 'COUNT', 200);
            cursor = next;
            for (const key of keys) {
                const match = /^room:(.+):state$/.exec(key);
                if (match)
                    ids.push(match[1]);
            }
        } while (cursor !== '0');
        return ids;
    }
    async appendEvent(roomId, event, ttlSec) {
        const key = this.eventsKey(roomId);
        await this.client
            .pipeline()
            .xadd(key, 'MAXLEN', '~', EVENT_MAXLEN, '*', 'seq', String(event.seq), 't', event.t, 'd', JSON.stringify(event.d ?? null))
            .expire(key, ttlSec)
            .exec();
    }
    async listEvents(roomId) {
        const rows = await this.client.xrange(this.eventsKey(roomId), '-', '+');
        return rows.map(([, fields]) => {
            const map = new Map();
            for (let i = 0; i < fields.length; i += 2)
                map.set(fields[i], fields[i + 1]);
            return {
                seq: Number(map.get('seq') ?? 0),
                t: String(map.get('t') ?? ''),
                d: JSON.parse(map.get('d') ?? 'null'),
            };
        });
    }
    async quit() {
        await this.client.quit();
    }
}
/**
 * 房间快照与事件流（01 文档 §3 / 02 文档 §3）。
 * RoomActor 每次状态变更都写入快照 + 追加事件，服务重启后由 RoomManager 从这里恢复。
 */
let SnapshotService = SnapshotService_1 = class SnapshotService {
    constructor(config) {
        this.logger = new common_1.Logger(SnapshotService_1.name);
        this.store =
            config.snapshots === 'redis' && config.REDIS_URL
                ? new RedisSnapshotStore(config.REDIS_URL)
                : new MemorySnapshotStore();
        this.logger.log(`snapshot store=${this.store.driver}`);
    }
    get driver() {
        return this.store.driver;
    }
    saveRoom(roomId, snapshot, ttlSec = SNAPSHOT_TTL_SEC) {
        return this.store.saveRoom(roomId, snapshot, ttlSec);
    }
    loadRoom(roomId) {
        return this.store.loadRoom(roomId);
    }
    deleteRoom(roomId) {
        return this.store.deleteRoom(roomId);
    }
    listRoomIds() {
        return this.store.listRoomIds();
    }
    appendEvent(roomId, event, ttlSec = EVENT_TTL_SEC) {
        return this.store.appendEvent(roomId, event, ttlSec);
    }
    listEvents(roomId) {
        return this.store.listEvents(roomId);
    }
    async onModuleDestroy() {
        const maybe = this.store;
        if (maybe.quit)
            await maybe.quit();
    }
};
exports.SnapshotService = SnapshotService;
exports.SnapshotService = SnapshotService = SnapshotService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(config_1.APP_CONFIG)),
    __metadata("design:paramtypes", [Object])
], SnapshotService);
//# sourceMappingURL=snapshot.service.js.map