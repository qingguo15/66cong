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
Object.defineProperty(exports, "__esModule", { value: true });
exports.MatchService = void 0;
const common_1 = require("@nestjs/common");
const errors_1 = require("../../common/errors");
const persistence_service_1 = require("../../infra/persistence/persistence.service");
const user_service_1 = require("../user/user.service");
const room_manager_1 = require("../game/room-manager");
let MatchService = class MatchService {
    constructor(persistence, users, manager) {
        this.persistence = persistence;
        this.users = users;
        this.manager = manager;
    }
    async summary(matchId) {
        const match = await this.persistence.port.getMatch(matchId);
        if (!match)
            (0, errors_1.fail)('ROOM_NOT_FOUND', '对局不存在');
        return this.toSummary(match);
    }
    async toSummary(match) {
        // 进行中的对局优先用内存 Actor（含最新一手未落库的比分）；
        // 已结束/已中止的对局一律读库，保证历史查询口径只来自 PostgreSQL。
        const live = match.status === 'PLAYING' ? this.manager.findActorByMatch(match.id) : null;
        if (live && live.state.matchStatus === 'PLAYING') {
            const playerCount = live.state.config.playerCount;
            return {
                id: match.id,
                roomId: live.state.id,
                roomCode: live.state.code,
                mode: live.state.config.mode,
                status: 'PLAYING',
                ruleSetId: live.state.ruleSetId,
                ruleVersion: live.state.ruleVersion,
                plannedRounds: live.state.config.plannedRounds,
                roundsPlayed: live.state.rounds.length,
                winnerTeam: null,
                startedAt: match.startedAt,
                endedAt: null,
                players: live.state.seats.slice(0, playerCount).map((seat) => ({
                    seatNo: seat.seatNo,
                    nickname: seat.nickname ?? (seat.occupantType === 'ai' ? 'AI' : '玩家'),
                    isAi: seat.occupantType === 'ai',
                    totalPoints: live.state.scores[seat.seatNo] ?? 0,
                })),
            };
        }
        const scores = await this.persistence.port.getMatchScores(match.id);
        const players = await Promise.all(scores.map(async (score) => {
            const user = score.userId ? await this.users.findById(score.userId) : null;
            return {
                seatNo: score.seatNo,
                nickname: user?.nickname ?? (score.userId ? '玩家' : 'AI'),
                isAi: !score.userId,
                totalPoints: score.totalPoints,
            };
        }));
        return {
            id: match.id,
            roomId: match.roomId,
            roomCode: match.roomCode,
            mode: match.mode,
            status: match.status,
            ruleSetId: match.ruleSetId,
            ruleVersion: match.ruleVersion,
            plannedRounds: match.plannedRounds,
            roundsPlayed: scores[0]?.roundsPlayed ?? 0,
            winnerTeam: match.winnerTeam,
            startedAt: match.startedAt,
            endedAt: match.endedAt,
            players,
        };
    }
    async rounds(matchId, limit, cursor) {
        const page = await this.persistence.port.listRounds(matchId, limit, cursor);
        return { items: page.items.map(toRoundDto), nextCursor: page.nextCursor };
    }
    async scores(matchId) {
        const match = await this.persistence.port.getMatch(matchId);
        if (!match)
            (0, errors_1.fail)('ROOM_NOT_FOUND', '对局不存在');
        const live = match.status === 'PLAYING' ? this.manager.findActorByMatch(matchId) : null;
        if (live && live.state.matchStatus === 'PLAYING') {
            return {
                roundsPlayed: live.state.rounds.length,
                teams: [0, 1].map((team) => ({
                    team,
                    totalPoints: live.state.scores[team] ?? 0,
                })),
                seats: live.state.scores.slice(0, live.state.config.playerCount).map((totalPoints, seatNo) => ({
                    seatNo,
                    team: seatNo % 2,
                    totalPoints,
                })),
            };
        }
        const scores = await this.persistence.port.getMatchScores(matchId);
        return {
            roundsPlayed: scores[0]?.roundsPlayed ?? 0,
            teams: [0, 1].map((team) => ({
                team,
                totalPoints: scores.find((score) => score.team === team)?.totalPoints ?? 0,
            })),
            seats: scores.map((score) => ({
                seatNo: score.seatNo,
                team: score.team,
                totalPoints: score.totalPoints,
            })),
        };
    }
    async myMatches(userId, limit, cursor) {
        const page = await this.persistence.port.listMatchesByUser(userId, limit, cursor);
        const persisted = await Promise.all(page.items.map((match) => this.toSummary(match)));
        const live = await Promise.all(this.manager
            .activeActorsOfUser(userId)
            .map(async (actor) => {
            const match = actor.state.matchId
                ? await this.persistence.port.getMatch(actor.state.matchId)
                : null;
            return match
                ? this.toSummary(match)
                : {
                    id: actor.state.matchId ?? '',
                    roomId: actor.state.id,
                    roomCode: actor.state.code,
                    mode: actor.state.config.mode,
                    status: 'PLAYING',
                    ruleSetId: actor.state.ruleSetId,
                    ruleVersion: actor.state.ruleVersion,
                    plannedRounds: actor.state.config.plannedRounds,
                    roundsPlayed: actor.state.rounds.length,
                    winnerTeam: null,
                    startedAt: actor.state.createdAt,
                    endedAt: null,
                    players: [],
                };
        }));
        const liveIds = new Set(live.map((item) => item.id));
        const items = [...live, ...persisted.filter((item) => !liveIds.has(item.id))].slice(0, limit);
        return { items, nextCursor: page.nextCursor };
    }
    async replay(matchId) {
        const match = await this.persistence.port.getMatch(matchId);
        if (!match)
            (0, errors_1.fail)('ROOM_NOT_FOUND', '对局不存在');
        const summary = await this.toSummary(match);
        const page = await this.persistence.port.listRounds(matchId, 50, null);
        const events = await this.persistence.port.listEvents(matchId);
        return {
            match: summary,
            rounds: page.items.map(toRoundDto),
            events: events.map((event) => ({
                seq: event.seq,
                type: event.type,
                payload: event.payload,
                createdAt: event.createdAt,
            })),
            seedReveal: match.seedReveal,
        };
    }
};
exports.MatchService = MatchService;
exports.MatchService = MatchService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [persistence_service_1.PersistenceService,
        user_service_1.UserService,
        room_manager_1.RoomManager])
], MatchService);
function toRoundDto(round) {
    return {
        roundNo: round.roundNo,
        dealerSeat: round.dealerSeat,
        status: round.status,
        finishOrder: round.finishOrder,
        seedCommit: round.seedCommit,
        seedReveal: round.seedReveal,
        startedAt: round.startedAt,
        endedAt: round.endedAt,
        results: round.results.map((row) => ({
            seatNo: row.seatNo,
            team: row.team,
            finishRank: row.finishRank,
            isDazhong: row.isDazhong,
            isCaught: row.isCaught,
            deltaPoints: row.deltaPoints,
            reasons: row.reasons,
        })),
    };
}
//# sourceMappingURL=match.service.js.map