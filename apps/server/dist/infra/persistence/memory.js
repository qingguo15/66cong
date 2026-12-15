"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MemoryPersistence = void 0;
const shared_1 = require("@6chong/shared");
const pagination_1 = require("../../common/pagination");
/** 内存实现：本地开发/测试零依赖启动，语义与 Postgres 实现保持一致。 */
class MemoryPersistence {
    constructor() {
        this.driver = 'memory';
        this.users = new Map();
        this.deviceIndex = new Map();
        this.phoneIndex = new Map();
        this.rooms = new Map();
        this.roomCodeIndex = new Map();
        this.matches = new Map();
        this.rounds = new Map();
        this.scores = new Map();
        this.events = new Map();
        this.userMatches = new Map();
    }
    async init() { }
    async close() { }
    async findUserById(id) {
        return this.users.get(id) ?? null;
    }
    async findUserByDeviceId(deviceId) {
        const id = this.deviceIndex.get(deviceId);
        return id ? this.users.get(id) ?? null : null;
    }
    async findUserByPhone(phone) {
        const id = this.phoneIndex.get(phone);
        return id ? this.users.get(id) ?? null : null;
    }
    async createUser(input) {
        const user = {
            id: (0, shared_1.createId)(),
            nickname: input.nickname,
            avatarUrl: null,
            isGuest: input.isGuest,
            realnameStatus: 0,
            createdAt: new Date().toISOString(),
        };
        this.users.set(user.id, user);
        if (input.deviceId)
            this.deviceIndex.set(input.deviceId, user.id);
        if (input.phone)
            this.phoneIndex.set(input.phone, user.id);
        return user;
    }
    async updateUser(id, patch) {
        const user = this.users.get(id);
        if (!user)
            return null;
        const next = { ...user, ...patch };
        this.users.set(id, next);
        return next;
    }
    async saveRoom(room) {
        this.rooms.set(room.id, room);
        this.roomCodeIndex.set(room.code, room.id);
    }
    async getRoomById(id) {
        return this.rooms.get(id) ?? null;
    }
    async getRoomByCode(code) {
        const id = this.roomCodeIndex.get(code);
        return id ? this.rooms.get(id) ?? null : null;
    }
    async createMatch(match) {
        this.matches.set(match.id, match);
    }
    async updateMatch(id, patch) {
        const match = this.matches.get(id);
        if (!match)
            return;
        this.matches.set(id, { ...match, ...patch });
    }
    async getMatch(id) {
        return this.matches.get(id) ?? null;
    }
    async createRound(round) {
        const list = this.rounds.get(round.matchId) ?? [];
        list.push(round);
        this.rounds.set(round.matchId, list);
    }
    async settleRound(roundId, patch, results, scores) {
        const matchId = this.findMatchIdOfRound(roundId);
        if (!matchId)
            return;
        const list = this.rounds.get(matchId) ?? [];
        const idx = list.findIndex((r) => r.id === roundId);
        if (idx >= 0)
            list[idx] = { ...list[idx], ...patch, results };
        this.rounds.set(matchId, list);
        const scoreMap = this.scores.get(matchId) ?? new Map();
        for (const score of scores) {
            scoreMap.set(score.seatNo, score);
            if (score.userId) {
                const set = this.userMatches.get(score.userId) ?? new Set();
                set.add(score.matchId);
                this.userMatches.set(score.userId, set);
            }
        }
        this.scores.set(matchId, scoreMap);
    }
    findMatchIdOfRound(roundId) {
        for (const [matchId, list] of this.rounds) {
            if (list.some((r) => r.id === roundId))
                return matchId;
        }
        return '';
    }
    async listRounds(matchId, limit, cursor) {
        const decoded = (0, pagination_1.decodeCursor)(cursor);
        const list = [...(this.rounds.get(matchId) ?? [])]
            .sort((a, b) => b.roundNo - a.roundNo)
            .filter((r) => {
            const key = { t: String(r.roundNo).padStart(6, '0'), i: r.id };
            return (0, pagination_1.isAfterCursor)(key, decoded);
        });
        const items = list.slice(0, limit);
        const last = items[items.length - 1];
        return {
            items,
            nextCursor: list.length > limit && last
                ? (0, pagination_1.encodeCursor)(String(last.roundNo).padStart(6, '0'), last.id)
                : null,
        };
    }
    async getMatchScores(matchId) {
        return [...(this.scores.get(matchId)?.values() ?? [])].sort((a, b) => a.seatNo - b.seatNo);
    }
    async listMatchesByUser(userId, limit, cursor) {
        const ids = this.userMatches.get(userId) ?? new Set();
        const decoded = (0, pagination_1.decodeCursor)(cursor);
        const list = [...ids]
            .map((id) => this.matches.get(id))
            .filter((m) => Boolean(m))
            .sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0))
            .filter((m) => (0, pagination_1.isAfterCursor)({ t: m.startedAt, i: m.id }, decoded));
        const items = list.slice(0, limit);
        const last = items[items.length - 1];
        return {
            items,
            nextCursor: list.length > limit && last ? (0, pagination_1.encodeCursor)(last.startedAt, last.id) : null,
        };
    }
    async appendEvent(event) {
        if (!event.matchId)
            return;
        const list = this.events.get(event.matchId) ?? [];
        if (list.some((e) => e.seq === event.seq))
            return;
        list.push(event);
        this.events.set(event.matchId, list);
    }
    async listEvents(matchId) {
        return [...(this.events.get(matchId) ?? [])].sort((a, b) => a.seq - b.seq);
    }
}
exports.MemoryPersistence = MemoryPersistence;
//# sourceMappingURL=memory.js.map