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
var RoomManager_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoomManager = void 0;
const common_1 = require("@nestjs/common");
const game_core_1 = require("@6chong/game-core");
const shared_1 = require("@6chong/shared");
const config_1 = require("../../common/config");
const errors_1 = require("../../common/errors");
const logger_service_1 = require("../../infra/logger.service");
const persistence_service_1 = require("../../infra/persistence/persistence.service");
const snapshot_service_1 = require("../../infra/snapshot.service");
const room_actor_1 = require("./room-actor");
/**
 * RoomManager：房间生命周期与路由（01 文档 §3）。
 * 负责邀请码唯一、规则包选择、用户唯一房间约束，并把事件交给 Gateway 广播。
 * 启动时从 Redis 快照恢复进行中的房间（进程重启后玩家可直接续上）。
 */
let RoomManager = RoomManager_1 = class RoomManager {
    constructor(config, persistence, snapshots, appLogger) {
        this.config = config;
        this.persistence = persistence;
        this.snapshots = snapshots;
        this.appLogger = appLogger;
        this.logger = new common_1.Logger(RoomManager_1.name);
        this.rooms = new Map();
        this.codeIndex = new Map();
        this.userRoom = new Map();
        this.eventSink = null;
    }
    setEventSink(sink) {
        this.eventSink = sink;
    }
    async onModuleInit() {
        await this.restoreRooms();
    }
    /**
     * 从快照恢复房间：Redis 里每个 room:{id}:state 都带 seq、座位、比分与当前轮手牌，
     * 进程重启后重建 Actor（含幂等表与事件缓冲），无需玩家重开房。
     */
    async restoreRooms() {
        if (this.snapshots.driver === 'memory')
            return;
        let ids;
        try {
            ids = await this.snapshots.listRoomIds();
        }
        catch (error) {
            this.logger.warn(`读取房间快照失败，跳过恢复: ${String(error)}`);
            return;
        }
        let restored = 0;
        for (const roomId of ids) {
            try {
                const snapshot = await this.snapshots.loadRoom(roomId);
                if (!snapshot?.room || snapshot.room.status === 'CLOSED') {
                    await this.snapshots.deleteRoom(roomId);
                    continue;
                }
                const state = snapshot.room;
                if (!(0, game_core_1.hasRuleSet)(state.ruleSetId, state.ruleVersion)) {
                    this.logger.warn(`规则包不可用，跳过恢复 room=${roomId} ${state.ruleSetId}@${state.ruleVersion}`);
                    continue;
                }
                const events = await this.snapshots.listEvents(roomId);
                const payload = {
                    round: snapshot.round,
                    idempotency: snapshot.idempotency ?? [],
                    events,
                };
                const actor = this.buildActor(state, this.ruleSetFor(state), payload);
                this.register(actor);
                actor.restoreTimers();
                restored += 1;
            }
            catch (error) {
                this.logger.warn(`恢复房间失败 room=${roomId}: ${String(error)}`);
            }
        }
        if (restored > 0) {
            this.logger.log(`从 ${this.snapshots.driver} 快照恢复 ${restored} 个房间`);
        }
    }
    ruleSetFor(state) {
        return (0, game_core_1.createRuleSet)(state.ruleSetId, state.ruleVersion, {
            table: { players: state.config.playerCount },
            turn: { turnTimeoutSec: Math.round(this.config.TURN_TIMEOUT_MS / 1000) },
        });
    }
    buildActor(state, ruleSet, restore) {
        return new room_actor_1.RoomActor(state, {
            config: this.config,
            persistence: this.persistence,
            snapshots: this.snapshots,
            logger: this.appLogger,
            ruleSet,
            emit: (roomId, event) => this.eventSink?.(roomId, event),
        }, restore);
    }
    register(actor) {
        this.rooms.set(actor.state.id, actor);
        this.codeIndex.set(actor.state.code, actor.state.id);
        for (const seat of actor.state.seats) {
            if (seat.occupantType === 'human' && seat.userId) {
                this.userRoom.set(seat.userId, actor.state.id);
            }
        }
    }
    onModuleDestroy() {
        for (const room of this.rooms.values())
            room.dispose();
        this.rooms.clear();
        this.codeIndex.clear();
        this.userRoom.clear();
    }
    get size() {
        return this.rooms.size;
    }
    async createRoom(owner, input) {
        if (!(0, game_core_1.hasRuleSet)(input.ruleSetId, input.ruleVersion)) {
            (0, errors_1.fail)('RULE_VERSION_MISMATCH', `规则包不可用: ${input.ruleSetId}@${input.ruleVersion}`);
        }
        // 沈阳六冲固定 6 人满座（规则文档 §3.3 / §11.5），不接受 2-5 人局
        const ruleSet = (0, game_core_1.createRuleSet)(input.ruleSetId, input.ruleVersion, {
            table: { players: shared_1.MAX_SEATS },
            turn: { turnTimeoutSec: Math.round(this.config.TURN_TIMEOUT_MS / 1000) },
        });
        const playerCount = ruleSet.config.table.players;
        let code = (0, shared_1.createRoomCode)();
        for (let i = 0; i < 12 && this.codeIndex.has(code); i += 1)
            code = (0, shared_1.createRoomCode)();
        if (this.codeIndex.has(code))
            (0, errors_1.fail)('INTERNAL', '房间号生成失败，请重试');
        const state = {
            id: (0, shared_1.createId)(),
            code,
            ownerId: owner.userId,
            status: 'WAITING',
            ruleSetId: input.ruleSetId,
            ruleVersion: input.ruleVersion,
            config: {
                mode: input.mode,
                playerCount,
                plannedRounds: input.plannedRounds,
                baseScore: input.baseScore,
                aiFill: input.aiFill,
                allowVoice: input.allowVoice,
                aiLevel: input.aiLevel,
                bgmPresetId: input.bgmPresetId ?? null,
            },
            seats: (0, room_actor_1.createEmptySeats)(playerCount),
            seq: 0,
            matchId: null,
            matchSeq: 0,
            matchStatus: null,
            roundNo: 0,
            scores: Array.from({ length: shared_1.MAX_SEATS }, () => 0),
            rounds: [],
            seedHex: null,
            seedCommit: null,
            lastDazhongSeat: null,
            roundId: null,
            createdAt: new Date().toISOString(),
        };
        const actor = this.buildActor(state, ruleSet);
        this.register(actor);
        // 房主坐 0 号位
        await actor.sit(owner, 0);
        const plan = input.seats ?? [];
        for (const item of plan) {
            if (item.seat === 0)
                continue;
            if (!state.seats[item.seat])
                continue;
            if (item.type === 'ai') {
                await actor.fillAi(owner, item.seat, 'fill', item.aiProfileId);
            }
        }
        if (input.mode === 'solo') {
            // 单人房：AI 占满其余参与座位并立即开局（PRD M1）
            for (let seat = 1; seat < playerCount; seat += 1) {
                if (state.seats[seat].occupantType === 'empty') {
                    await actor.fillAi(owner, seat, 'fill', undefined);
                }
            }
            await actor.start(owner);
        }
        this.logger.log(`room created code=${code} id=${state.id} mode=${input.mode} players=${playerCount}`);
        return actor;
    }
    getActor(idOrCode) {
        const byId = this.rooms.get(idOrCode);
        if (byId)
            return byId;
        const id = this.codeIndex.get(idOrCode);
        const actor = id ? this.rooms.get(id) : undefined;
        if (!actor)
            (0, errors_1.fail)('ROOM_NOT_FOUND', '房间不存在或已解散');
        return actor;
    }
    getActorIfExists(idOrCode) {
        return this.rooms.get(idOrCode) ?? this.rooms.get(this.codeIndex.get(idOrCode) ?? '') ?? null;
    }
    listRooms() {
        return [...this.rooms.keys()];
    }
    /** 该用户正在参与、且已开局的 Actor */
    activeActorsOfUser(userId) {
        return [...this.rooms.values()].filter((actor) => actor.state.matchId !== null && actor.seatOfUser(userId) !== null);
    }
    /** 按 matchId 找到仍存活的内存 Actor（用于未落库前查询实时比分/玩家） */
    findActorByMatch(matchId) {
        for (const actor of this.rooms.values()) {
            if (actor.state.matchId === matchId)
                return actor;
        }
        return null;
    }
    roomIdOfUser(userId) {
        return this.userRoom.get(userId) ?? null;
    }
    assertNotInOtherRoom(userId, roomId) {
        const current = this.userRoom.get(userId);
        if (current && current !== roomId)
            (0, errors_1.fail)('ALREADY_IN_ROOM', '你已在其他房间，请先离开');
    }
    bindUser(userId, roomId) {
        this.userRoom.set(userId, roomId);
    }
    unbindUser(userId, roomId) {
        if (this.userRoom.get(userId) === roomId)
            this.userRoom.delete(userId);
    }
    /** 玩家加入：先校验唯一房间，再交给 Actor 串行处理 */
    async join(idOrCode, user, seatNo) {
        const actor = this.getActor(idOrCode);
        this.assertNotInOtherRoom(user.userId, actor.roomId);
        await actor.join(user, seatNo);
        this.bindUser(user.userId, actor.roomId);
        return actor;
    }
    async sit(idOrCode, user, seatNo) {
        const actor = this.getActor(idOrCode);
        this.assertNotInOtherRoom(user.userId, actor.roomId);
        await actor.sit(user, seatNo);
        this.bindUser(user.userId, actor.roomId);
        return actor;
    }
    async leave(idOrCode, user) {
        const actor = this.getActor(idOrCode);
        await actor.leave(user);
        if (!actor.seatOfUser(user.userId))
            this.unbindUser(user.userId, actor.roomId);
    }
    async stand(idOrCode, user) {
        const actor = this.getActor(idOrCode);
        await actor.stand(user);
        if (!actor.seatOfUser(user.userId))
            this.unbindUser(user.userId, actor.roomId);
    }
    async fillAi(idOrCode, user, seatNo, action, aiProfileId) {
        const actor = this.getActor(idOrCode);
        await actor.fillAi(user, seatNo, action, aiProfileId);
        return actor;
    }
};
exports.RoomManager = RoomManager;
exports.RoomManager = RoomManager = RoomManager_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(config_1.APP_CONFIG)),
    __metadata("design:paramtypes", [Object, persistence_service_1.PersistenceService,
        snapshot_service_1.SnapshotService,
        logger_service_1.AppLogger])
], RoomManager);
//# sourceMappingURL=room-manager.js.map