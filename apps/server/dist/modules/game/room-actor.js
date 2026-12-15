"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoomActor = void 0;
exports.createEmptySeats = createEmptySeats;
exports.defaultAiName = defaultAiName;
const node_crypto_1 = require("node:crypto");
const game_core_1 = require("@6chong/game-core");
const shared_1 = require("@6chong/shared");
const errors_1 = require("../../common/errors");
const ai_profiles_1 = require("./ai-profiles");
const AI_LINES = ['这把稳了', '别急，慢慢出', '好牌', '再想想', '过'];
const IDEMPOTENCY_LIMIT = 64;
const EVENT_BUFFER_LIMIT = 200;
/**
 * RoomActor：每个房间一个串行状态机（01 文档 §4.1）。
 * - 所有写操作进同一队列，保证 seq 单调、无并发写；
 * - AI/计时器/落库都通过队列或异步 side-channel，不阻塞主流程；
 * - 手牌只存在于 state.round.hands，视图按座位裁剪。
 */
class RoomActor {
    constructor(state, deps, restored) {
        this.state = state;
        this.deps = deps;
        this.queue = Promise.resolve();
        this.events = [];
        this.idempotency = new Map();
        this.turnTimer = null;
        this.aiTimer = null;
        this.nextRoundTimer = null;
        this.trusteeTimers = new Map();
        this.round = null;
        this.disposed = false;
        /** DB 写入串行链：保证 rooms → matches → rounds → round_results 的外键顺序 */
        this.dbChain = Promise.resolve();
        if (restored?.round)
            this.round = restored.round;
        if (restored?.idempotency) {
            for (const [key, ts] of restored.idempotency)
                this.idempotency.set(key, ts);
        }
        if (restored?.events) {
            // 事件流按 seq 恢复；t 在存储层是 string，回到 Actor 内按协议事件类型使用
            this.events = [...restored.events]
                .sort((a, b) => a.seq - b.seq)
                .slice(-EVENT_BUFFER_LIMIT);
        }
    }
    /* ------------------------------ 队列 ------------------------------ */
    run(fn) {
        const next = this.queue.then(fn, fn);
        this.queue = next.then(() => undefined, () => undefined);
        return next;
    }
    dispose() {
        this.disposed = true;
        this.clearTimers();
        for (const timer of this.trusteeTimers.values())
            clearTimeout(timer);
        this.trusteeTimers.clear();
    }
    /* ------------------------------ 读取 ------------------------------ */
    seatOfUser(userId) {
        return this.state.seats.find((seat) => seat.userId === userId) ?? null;
    }
    get seq() {
        return this.state.seq;
    }
    get roomId() {
        return this.state.id;
    }
    handOf(seatNo) {
        return this.round ? [...(this.round.hands[seatNo] ?? [])] : [];
    }
    eventsSince(lastSeq) {
        return this.events.filter((event) => event.seq > lastSeq);
    }
    snapshot(seatNo) {
        const seats = this.state.seats.slice(0, shared_1.MAX_SEATS).map((seat) => this.toSeatView(seat));
        return {
            room: {
                id: this.state.id,
                code: this.state.code,
                status: this.state.status,
                mode: this.state.config.mode,
                ruleSetId: this.state.ruleSetId,
                ruleVersion: this.state.ruleVersion,
                bgmPresetId: this.state.config.bgmPresetId,
                plannedRounds: this.state.config.plannedRounds,
                playerCount: this.state.config.playerCount,
                baseScore: this.state.config.baseScore,
                allowVoice: this.state.config.allowVoice,
                ownerId: this.state.ownerId,
            },
            seats,
            match: this.state.matchId
                ? {
                    id: this.state.matchId,
                    roundNo: this.state.roundNo,
                    status: this.state.matchStatus ?? 'PLAYING',
                    plannedRounds: this.state.config.plannedRounds,
                }
                : null,
            round: this.round
                ? {
                    roundNo: this.round.roundNo,
                    phase: this.round.phase,
                    turnSeat: this.round.turnSeat,
                    deadlineAt: this.round.deadlineAt,
                    leadCombo: this.round.leadCombo,
                    leadSeat: this.round.leadSeat,
                    passedSeats: this.round.passedSeats,
                    finishOrder: this.round.finishOrder,
                    seedCommit: this.round.seedCommit,
                    markedCard: this.round.markedCard,
                }
                : null,
            scores: this.state.scores.map((totalPoints, seat) => ({
                seatNo: seat,
                team: seat % 2,
                totalPoints,
            })),
            rounds: this.state.rounds,
            self: seatNo === null ? null : { seatNo, hand: this.handOf(seatNo) },
            watcher: seatNo === null,
            seq: this.state.seq,
        };
    }
    toRoomDto() {
        return {
            id: this.state.id,
            code: this.state.code,
            status: this.state.status,
            ownerId: this.state.ownerId,
            mode: this.state.config.mode,
            ruleSetId: this.state.ruleSetId,
            ruleVersion: this.state.ruleVersion,
            playerCount: this.state.config.playerCount,
            plannedRounds: this.state.config.plannedRounds,
            baseScore: this.state.config.baseScore,
            bgmPresetId: this.state.config.bgmPresetId,
            allowVoice: this.state.config.allowVoice,
            aiFill: this.state.config.aiFill,
            seats: this.state.seats.map((seat) => this.toSeatDto(seat)),
            currentMatchId: this.state.matchId,
            roundNo: this.state.roundNo,
            createdAt: this.state.createdAt,
        };
    }
    toSeatView(seat) {
        return {
            seatNo: seat.seatNo,
            team: seat.team,
            occupantType: seat.occupantType,
            userId: seat.userId,
            nickname: seat.nickname,
            avatarUrl: seat.avatarUrl,
            ready: seat.ready,
            online: seat.online,
            trustee: seat.trustee,
            isOwner: seat.isOwner,
            isBench: seat.isBench,
            totalPoints: this.state.scores[seat.seatNo] ?? 0,
            handCount: this.round && seat.seatNo < this.round.playerCount
                ? this.round.hands[seat.seatNo]?.length ?? 0
                : null,
            aiLevel: seat.aiLevel,
        };
    }
    toSeatDto(seat) {
        return {
            ...this.toSeatView(seat),
            aiProfileId: seat.aiProfileId,
        };
    }
    /* ------------------------------ 座位命令 ------------------------------ */
    join(user, seatNo) {
        return this.run(() => this.doJoin(user, seatNo));
    }
    doJoin(user, seatNo) {
        const existing = this.seatOfUser(user.userId);
        if (existing) {
            if (seatNo !== undefined && seatNo !== existing.seatNo)
                this.moveSeat(existing, seatNo);
            this.setOnline(user.userId, true);
            this.emit('room.snapshot', null);
            this.broadcastSeat(existing.seatNo);
            return;
        }
        if (this.state.status !== 'WAITING' && this.state.status !== 'MATCH_END') {
            (0, errors_1.fail)('ROOM_STARTED', '对局已开始，暂时无法入座');
        }
        const target = seatNo !== undefined && this.state.seats[seatNo]?.occupantType === 'empty'
            ? this.state.seats[seatNo]
            : this.findFreeSeat();
        if (!target)
            (0, errors_1.fail)('ROOM_FULL', '房间已满');
        this.occupySeat(target, user, false);
        this.emit('room.snapshot', null);
        this.broadcastSeat(target.seatNo);
        void this.persistRoom();
    }
    sit(user, seatNo) {
        return this.run(() => {
            const seat = this.state.seats[seatNo];
            if (!seat)
                (0, errors_1.fail)('VALIDATION_FAILED', '座位号不合法');
            if (this.state.status !== 'WAITING' && this.state.status !== 'MATCH_END') {
                (0, errors_1.fail)('ROOM_STARTED', '对局已开始，不可换座');
            }
            const existing = this.seatOfUser(user.userId);
            if (existing && existing.seatNo === seatNo)
                return;
            if (seat.occupantType !== 'empty')
                (0, errors_1.fail)('SEAT_OCCUPIED', '该座位已被占用');
            if (existing)
                this.moveSeat(existing, seatNo);
            else
                this.occupySeat(seat, user, this.state.ownerId === user.userId);
            this.emit('room.snapshot', null);
            this.broadcastSeat(seatNo);
            void this.persistRoom();
        });
    }
    stand(user) {
        return this.run(() => {
            if (this.state.status !== 'WAITING')
                (0, errors_1.fail)('ROOM_STARTED', '开局后不可起座，可选择托管');
            const seat = this.seatOfUser(user.userId);
            if (!seat)
                (0, errors_1.fail)('SEAT_EMPTY', '你还没有入座');
            this.clearSeat(seat);
            this.emit('room.snapshot', null);
            this.broadcastSeat(seat.seatNo);
            void this.persistRoom();
        });
    }
    ready(user, ready) {
        return this.run(() => {
            const seat = this.seatOfUser(user.userId);
            if (!seat)
                (0, errors_1.fail)('SEAT_EMPTY', '请先入座');
            if (seat.occupantType !== 'human')
                (0, errors_1.fail)('SEAT_NOT_OWNED', 'AI 座位无需准备');
            seat.ready = ready;
            this.recomputeStatus();
            this.broadcastSeat(seat.seatNo);
            void this.persistRoom();
        });
    }
    fillAi(user, seatNo, action, profileId) {
        return this.run(() => {
            this.requireOwner(user.userId);
            const seat = this.state.seats[seatNo];
            if (!seat)
                (0, errors_1.fail)('VALIDATION_FAILED', '座位号不合法');
            if (this.state.status !== 'WAITING' && this.state.status !== 'MATCH_END') {
                (0, errors_1.fail)('ROOM_STARTED', '开局后不可增减 AI');
            }
            if (action === 'remove') {
                if (seat.occupantType !== 'ai')
                    (0, errors_1.fail)('SEAT_EMPTY', '该座位不是 AI');
                this.clearSeat(seat);
            }
            else {
                if (seat.occupantType !== 'empty')
                    (0, errors_1.fail)('SEAT_OCCUPIED', '该座位已被占用');
                const used = this.state.seats
                    .filter((s) => s.occupantType === 'ai' && s.aiProfileId)
                    .map((s) => s.aiProfileId);
                const profile = (0, ai_profiles_1.aiProfileById)(profileId) ?? (0, ai_profiles_1.aiProfileByLevel)(this.state.config.aiLevel, used);
                this.state.seats[seatNo] = {
                    ...seat,
                    occupantType: 'ai',
                    aiProfileId: profile.id,
                    nickname: profile.name,
                    avatarUrl: profile.avatarUrl,
                    aiLevel: profile.difficulty,
                    ready: true,
                    online: true,
                    trustee: false,
                    userId: null,
                    isOwner: false,
                    joinedAt: new Date().toISOString(),
                };
            }
            this.recomputeStatus();
            this.emit('room.snapshot', null);
            this.broadcastSeat(seatNo);
            void this.persistRoom();
        });
    }
    resume(user) {
        return this.run(() => {
            const seat = this.seatOfUser(user.userId);
            if (!seat)
                (0, errors_1.fail)('SEAT_EMPTY', '你还没有入座');
            seat.trustee = false;
            this.setOnline(user.userId, true);
            this.emit('room.snapshot', null);
            this.broadcastSeat(seat.seatNo);
            if (this.state.status === 'PLAYING')
                this.scheduleTurn();
        });
    }
    leave(user) {
        return this.run(() => {
            const seat = this.seatOfUser(user.userId);
            if (!seat)
                return;
            if (this.state.status === 'PLAYING') {
                seat.trustee = true;
                seat.online = false;
                this.broadcastSeat(seat.seatNo);
                this.emit('room.snapshot', null);
                this.scheduleTurn();
                return;
            }
            this.clearSeat(seat);
            this.emit('room.snapshot', null);
            this.broadcastSeat(seat.seatNo);
            void this.persistRoom();
        });
    }
    updateSettings(user, patch) {
        return this.run(() => {
            this.requireOwner(user.userId);
            if (patch.bgmPresetId !== undefined)
                this.state.config.bgmPresetId = patch.bgmPresetId;
            if (patch.allowVoice !== undefined) {
                if (this.state.status !== 'WAITING')
                    (0, errors_1.fail)('ROOM_STARTED', '开局后不可修改语音开关');
                this.state.config.allowVoice = patch.allowVoice;
            }
            this.emit('bgm.changed', { presetId: this.state.config.bgmPresetId ?? '', tracks: [] });
            this.emit('room.snapshot', null);
            void this.persistRoom();
        });
    }
    dissolve(user) {
        return this.run(() => {
            this.requireOwner(user.userId);
            this.state.status = 'CLOSED';
            if (this.state.matchId && this.state.matchStatus === 'PLAYING') {
                this.state.matchStatus = 'ABORTED';
                const matchId = this.state.matchId;
                const endedAt = new Date().toISOString();
                this.enqueueDb(() => this.deps.persistence.port.updateMatch(matchId, { status: 'ABORTED', endedAt }), 'updateMatch(ABORTED)');
            }
            this.clearTimers();
            this.emit('room.closed', { reason: 'owner_dissolved' });
            void this.deps.snapshots.deleteRoom(this.state.id).catch(() => undefined);
            void this.persistRoom();
        });
    }
    /* ------------------------------ 开局 ------------------------------ */
    start(user) {
        return this.run(() => {
            this.requireOwner(user.userId);
            if (this.state.status === 'PLAYING' || this.state.status === 'SETTLING') {
                (0, errors_1.fail)('ROOM_STARTED', '对局已开始');
            }
            const check = this.canStart();
            if (!check.ok)
                (0, errors_1.fail)(check.code, check.reason);
            this.startMatch();
        });
    }
    canStart() {
        const active = this.state.seats.slice(0, this.state.config.playerCount);
        const empty = active.filter((seat) => seat.occupantType === 'empty').length;
        if (empty > 0) {
            return { ok: false, code: 'NOT_ENOUGH_PLAYERS', reason: `还差 ${empty} 人，可用 AI 补位后开局` };
        }
        const humans = this.state.seats.filter((seat) => seat.occupantType === 'human');
        if (humans.length === 0) {
            return { ok: false, code: 'NOT_ENOUGH_PLAYERS', reason: '至少需要 1 名真人' };
        }
        const notReady = humans.filter((seat) => !seat.ready && !seat.isOwner);
        if (notReady.length > 0) {
            return { ok: false, code: 'NOT_ALL_READY', reason: '还有玩家未准备' };
        }
        return { ok: true };
    }
    startMatch() {
        this.state.matchId = (0, shared_1.createId)();
        this.state.matchSeq += 1;
        this.state.matchStatus = 'PLAYING';
        this.state.roundNo = 0;
        this.state.rounds = [];
        this.state.scores = Array.from({ length: shared_1.MAX_SEATS }, () => 0);
        const seed = (0, node_crypto_1.randomBytes)(32);
        this.state.seedHex = seed.toString('hex');
        this.state.seedCommit = (0, game_core_1.seedCommitOf)(seed);
        this.state.status = 'PLAYING';
        for (const seat of this.state.seats)
            seat.ready = true;
        this.emit('room.started', {
            matchId: this.state.matchId,
            roundNo: 1,
            dealerSeat: 0,
        });
        this.emit('room.snapshot', null);
        this.persistMatch();
        void this.persistRoom();
        this.startRound();
    }
    startRound() {
        if (!this.state.matchId || !this.state.seedHex)
            return;
        const roundNo = this.state.roundNo + 1;
        const playerCount = this.state.config.playerCount;
        const rule = this.deps.ruleSet.config;
        const seed = Buffer.from(this.state.seedHex, 'hex');
        const deal = (0, game_core_1.dealRound)(seed, this.state.matchId, roundNo, playerCount, rule.deck.decks, rule.deck.dealMode);
        // 首出权（§6.2）：首局亮牌持有者；第 2 局起由上一局大贡首出
        let markedCard = null;
        if (roundNo === 1 && deal.markedCardId !== null && deal.markedSeat !== null) {
            markedCard = { cardId: deal.markedCardId, seat: deal.markedSeat };
        }
        const leadSeat = (0, game_core_1.decideFirstLead)({
            roundNo,
            firstLead: rule.turn.firstLead,
            firstLeadNextRounds: rule.turn.firstLeadNextRounds,
            markedSeat: rule.deck.markedCard.enabled ? deal.markedSeat : null,
            lastDazhongSeat: this.state.lastDazhongSeat,
        });
        this.state.roundNo = roundNo;
        this.state.roundId = (0, shared_1.createId)();
        this.state.status = 'PLAYING';
        this.round = (0, game_core_1.createRound)({
            roundNo,
            hands: deal.hands,
            leadSeat,
            seedCommit: deal.seedCommit,
            ruleVersion: this.state.ruleVersion,
            deadlineAt: Date.now() + rule.turn.turnTimeoutSec * 1000,
            markedCard,
        });
        this.emit('game.round.started', {
            roundNo,
            leadSeat,
            dealerSeat: leadSeat,
            seedCommit: deal.seedCommit,
            markedCard,
        });
        this.recordEvent('game.round.started', {
            roundNo,
            leadSeat,
            dealerSeat: leadSeat,
            seedCommit: deal.seedCommit,
            markedCard,
        });
        this.emit('game.dealt', {
            hand: [],
            handCounts: deal.hands.map((hand) => hand.length),
            roundNo,
            markedCard,
        });
        // 审计事件只记张数，绝不落他人手牌
        this.recordEvent('game.dealt', {
            roundNo,
            handCounts: deal.hands.map((hand) => hand.length),
        });
        this.emitTurn();
        this.emit('room.snapshot', null);
        this.scheduleTurn();
        void this.persistRound(leadSeat);
    }
    /* ------------------------------ 出牌 ------------------------------ */
    play(user, cards, cmdId) {
        return this.run(() => {
            const seat = this.requirePlayingSeat(user.userId);
            if (this.replayIfDuplicate(seat.seatNo, cmdId))
                return;
            if (!this.round)
                (0, errors_1.fail)('ROUND_NOT_PLAYING', '本轮不在出牌阶段');
            const result = (0, game_core_1.applyPlay)(this.round, seat.seatNo, cards, this.deps.ruleSet, Date.now());
            if (!result.ok)
                (0, errors_1.fail)(result.error.code, result.error.message);
            this.round = result.value.state;
            const combo = result.value.combo;
            this.emit('game.played', {
                seatNo: seat.seatNo,
                combo: { rank: combo.rank, count: combo.count },
                remaining: this.round.hands[seat.seatNo]?.length ?? 0,
            });
            this.recordEvent('game.played', { seatNo: seat.seatNo, combo, cards });
            if (result.value.roundOver) {
                this.settle();
                return;
            }
            this.emitTurn();
            this.scheduleTurn();
            this.maybeAiSay(seat.seatNo);
        });
    }
    pass(user, cmdId) {
        return this.run(() => {
            const seat = this.requirePlayingSeat(user.userId);
            if (this.replayIfDuplicate(seat.seatNo, cmdId))
                return;
            if (!this.round)
                (0, errors_1.fail)('ROUND_NOT_PLAYING', '本轮不在出牌阶段');
            const result = (0, game_core_1.applyPass)(this.round, seat.seatNo, this.deps.ruleSet, Date.now());
            if (!result.ok)
                (0, errors_1.fail)(result.error.code, result.error.message);
            this.round = result.value.state;
            this.emit('game.passed', { seatNo: seat.seatNo });
            this.recordEvent('game.passed', { seatNo: seat.seatNo });
            this.emitTurn();
            this.scheduleTurn();
        });
    }
    hint(user) {
        return this.run(() => {
            const seat = this.seatOfUser(user.userId);
            if (!seat)
                (0, errors_1.fail)('SEAT_EMPTY', '请先入座');
            if (!this.round || this.round.phase !== 'PLAYING')
                (0, errors_1.fail)('ROUND_NOT_PLAYING', '当前不能出牌');
            if (this.round.turnSeat !== seat.seatNo)
                (0, errors_1.fail)('NOT_YOUR_TURN', '还没轮到你');
            return this.deps.ruleSet
                .hint((0, game_core_1.toPlayerView)(this.round, seat.seatNo))
                .map((item) => ({ rank: item.combo.rank, count: item.combo.count, cards: item.cards }));
        });
    }
    chat(user, text) {
        return this.run(() => {
            const seat = this.seatOfUser(user.userId);
            this.emit('chat.message', {
                seatNo: seat?.seatNo ?? null,
                userId: user.userId,
                text: text.slice(0, 200),
                voice: false,
            });
        });
    }
    /* ------------------------------ 结算 ------------------------------ */
    settle() {
        if (!this.round)
            return;
        const round = this.round;
        round.phase = 'SETTLED';
        const teams = Array.from({ length: round.playerCount }, (_, seat) => this.deps.ruleSet.seatTeam(seat));
        const score = this.deps.ruleSet.scoreRound({
            ruleVersion: this.state.ruleVersion,
            teams,
            finishOrder: round.finishOrder,
            seats: this.state.seats
                .slice(0, round.playerCount)
                .map((seat) => ({
                seatNo: seat.seatNo,
                isAi: seat.occupantType === 'ai',
                userId: seat.userId ?? undefined,
            })),
            playerCount: round.playerCount,
            config: {
                ...this.deps.ruleSet.config.score,
                baseScore: this.state.config.baseScore,
            },
        });
        const results = score.perSeat.map((row) => ({
            seatNo: row.seatNo,
            team: row.team === 'A' ? 0 : 1,
            finishRank: row.finishRank,
            isDazhong: row.isDazhong,
            isCaught: row.isCaught,
            deltaPoints: row.deltaPoints,
            reasons: row.reasons,
        }));
        for (const row of score.perSeat) {
            this.state.scores[row.seatNo] = (this.state.scores[row.seatNo] ?? 0) + row.deltaPoints;
        }
        this.state.lastDazhongSeat = round.finishOrder[0] ?? null;
        this.state.status = this.state.roundNo >= this.state.config.plannedRounds ? 'MATCH_END' : 'ROUND_END';
        this.state.rounds.push({
            roundNo: round.roundNo,
            finishOrder: [...round.finishOrder],
            results,
        });
        const seedReveal = this.state.seedHex ?? '';
        round.seedReveal = seedReveal;
        this.emit('game.round.ended', {
            roundNo: round.roundNo,
            finishOrder: round.finishOrder,
            results,
            seedReveal,
            dao: score.dao,
            pattern: score.pattern,
            patternName: score.patternName,
        });
        this.emit('score.updated', {
            scores: this.state.scores.map((totalPoints, seat) => ({ seatNo: seat, team: seat % 2, totalPoints })),
        });
        if (this.state.status === 'MATCH_END') {
            this.finishMatch();
        }
        else {
            this.nextRoundTimer = setTimeout(() => {
                void this.run(() => this.startRound());
            }, this.deps.config.ROUND_INTERVAL_MS);
        }
        this.recordEvent('game.round.ended', { roundNo: round.roundNo, finishOrder: round.finishOrder });
        void this.persistSettle(round, score.perSeat);
        void this.persistRoom();
        this.clearTurnTimers();
    }
    finishMatch() {
        this.state.matchStatus = 'FINISHED';
        const teamScores = [0, 0];
        for (let seat = 0; seat < this.state.config.playerCount; seat += 1) {
            teamScores[seat % 2] = this.state.scores[seat] ?? 0;
        }
        const winnerTeam = teamScores[0] === teamScores[1] ? null : teamScores[0] > teamScores[1] ? 0 : 1;
        this.emit('game.match.ended', {
            winnerTeam,
            scores: this.state.scores.map((totalPoints, seat) => ({ seatNo: seat, team: seat % 2, totalPoints })),
        });
        this.recordEvent('game.match.ended', { winnerTeam, scores: this.state.scores });
        if (this.state.matchId) {
            const matchId = this.state.matchId;
            const endedAt = new Date().toISOString();
            const seedReveal = this.state.seedHex;
            this.enqueueDb(() => this.deps.persistence.port.updateMatch(matchId, {
                status: 'FINISHED',
                winnerTeam,
                seedReveal,
                endedAt,
            }), 'updateMatch(FINISHED)');
        }
    }
    /* ------------------------------ 计时 / AI ------------------------------ */
    emitTurn() {
        if (!this.round || this.round.turnSeat === null)
            return;
        this.emit('game.turn', {
            seatNo: this.round.turnSeat,
            deadlineAt: this.round.deadlineAt ?? 0,
            leadCombo: this.round.leadCombo,
        });
    }
    isAiControlled(seatNo) {
        const seat = this.state.seats[seatNo];
        return Boolean(seat && (seat.occupantType === 'ai' || seat.trustee));
    }
    scheduleTurn() {
        this.clearTurnTimers();
        if (this.disposed || !this.round || this.round.phase !== 'PLAYING')
            return;
        const seatNo = this.round.turnSeat;
        if (seatNo === null)
            return;
        const timeoutMs = Math.max(1000, this.deps.ruleSet.config.turn.turnTimeoutSec * 1000);
        this.turnTimer = setTimeout(() => {
            void this.run(() => this.autoAct(seatNo, 'timeout'));
        }, timeoutMs);
        if (this.isAiControlled(seatNo)) {
            const level = this.state.seats[seatNo]?.aiLevel ?? 'skilled';
            const delay = Math.min((0, game_core_1.aiThinkDelayMs)(level), timeoutMs - 500);
            this.aiTimer = setTimeout(() => {
                void this.run(() => this.autoAct(seatNo, 'ai'));
            }, Math.max(300, delay));
        }
    }
    autoAct(seatNo, reason) {
        if (!this.round || this.round.phase !== 'PLAYING' || this.round.turnSeat !== seatNo)
            return;
        const view = (0, game_core_1.toPlayerView)(this.round, seatNo);
        if (reason === 'ai') {
            const level = this.state.seats[seatNo]?.aiLevel ?? 'skilled';
            const decision = (0, game_core_1.decideMove)(view, this.deps.ruleSet, level);
            if (decision.cards.length > 0) {
                const result = (0, game_core_1.applyPlay)(this.round, seatNo, decision.cards, this.deps.ruleSet, Date.now());
                if (result.ok) {
                    this.round = result.value.state;
                    this.emit('game.played', {
                        seatNo,
                        combo: { rank: result.value.combo.rank, count: result.value.combo.count },
                        remaining: this.round.hands[seatNo]?.length ?? 0,
                    });
                    this.recordEvent('game.played', {
                        seatNo,
                        combo: result.value.combo,
                        auto: 'ai',
                    });
                    if (result.value.roundOver) {
                        this.settle();
                        return;
                    }
                    this.emitTurn();
                    this.scheduleTurn();
                    this.maybeAiSay(seatNo);
                    return;
                }
            }
            if (this.round.leadCombo === null)
                return;
            const passed = (0, game_core_1.applyPass)(this.round, seatNo, this.deps.ruleSet, Date.now());
            if (passed.ok) {
                this.round = passed.value.state;
                this.emit('game.passed', { seatNo });
                this.recordEvent('game.passed', { seatNo, auto: 'ai' });
                this.emitTurn();
                this.scheduleTurn();
            }
            return;
        }
        const auto = (0, game_core_1.applyTimeout)(this.round, seatNo, this.deps.ruleSet, Date.now());
        if (!auto)
            return;
        this.round = auto.state;
        this.emit('game.timeout', { seatNo, autoAction: auto.action });
        this.recordEvent('game.timeout', { seatNo, autoAction: auto.action });
        if (auto.action === 'play') {
            const combo = auto.state.leadCombo;
            this.emit('game.played', {
                seatNo,
                combo: { rank: combo?.rank ?? '', count: combo?.count ?? 0 },
                remaining: auto.state.hands[seatNo]?.length ?? 0,
            });
            this.recordEvent('game.played', {
                seatNo,
                combo: combo ?? null,
                auto: 'timeout',
            });
        }
        else {
            this.emit('game.passed', { seatNo });
            this.recordEvent('game.passed', { seatNo, auto: 'timeout' });
        }
        if (auto.state.phase === 'SETTLED') {
            this.settle();
            return;
        }
        this.emitTurn();
        this.scheduleTurn();
    }
    maybeAiSay(seatNo) {
        const seat = this.state.seats[seatNo];
        if (!seat || seat.occupantType !== 'ai')
            return;
        if (Math.random() > 0.12)
            return;
        this.emit('ai.said', {
            seatNo,
            text: AI_LINES[Math.floor(Math.random() * AI_LINES.length)],
        });
    }
    clearTurnTimers() {
        if (this.turnTimer)
            clearTimeout(this.turnTimer);
        if (this.aiTimer)
            clearTimeout(this.aiTimer);
        this.turnTimer = null;
        this.aiTimer = null;
    }
    clearTimers() {
        this.clearTurnTimers();
        if (this.nextRoundTimer)
            clearTimeout(this.nextRoundTimer);
        this.nextRoundTimer = null;
    }
    /* ------------------------------ 在线状态 ------------------------------ */
    setOnline(userId, online) {
        const seat = this.seatOfUser(userId);
        if (!seat)
            return;
        seat.online = online;
        if (online) {
            seat.trustee = false;
            const timer = this.trusteeTimers.get(userId);
            if (timer)
                clearTimeout(timer);
            this.trusteeTimers.delete(userId);
        }
        else {
            const timer = setTimeout(() => {
                void this.run(() => {
                    seat.trustee = true;
                    this.broadcastSeat(seat.seatNo);
                    this.scheduleTurn();
                });
            }, this.deps.config.TRUSTEE_AFTER_MS);
            this.trusteeTimers.set(userId, timer);
        }
        this.broadcastSeat(seat.seatNo);
    }
    markDisconnected(userId) {
        return this.run(() => this.setOnline(userId, false));
    }
    markConnected(userId) {
        return this.run(() => {
            this.setOnline(userId, true);
            this.emit('room.snapshot', null);
        });
    }
    /* ------------------------------ 内部工具 ------------------------------ */
    requireOwner(userId) {
        if (this.state.ownerId !== userId)
            (0, errors_1.fail)('NOT_ROOM_OWNER', '只有房主可以操作');
    }
    requirePlayingSeat(userId) {
        const seat = this.seatOfUser(userId);
        if (!seat)
            (0, errors_1.fail)('SEAT_EMPTY', '请先入座');
        if (this.state.status !== 'PLAYING')
            (0, errors_1.fail)('ROUND_NOT_PLAYING', '当前不在对局中');
        if (seat.seatNo >= this.state.config.playerCount)
            (0, errors_1.fail)('SEAT_NOT_OWNED', '候补席不参与本局');
        if (seat.trustee)
            (0, errors_1.fail)('SEAT_NOT_OWNED', '已进入托管，请先收回座位');
        return seat;
    }
    replayIfDuplicate(seatNo, cmdId) {
        const key = `${seatNo}:${cmdId}`;
        if (this.idempotency.has(key))
            return true;
        this.idempotency.set(key, Date.now());
        if (this.idempotency.size > IDEMPOTENCY_LIMIT * shared_1.MAX_SEATS) {
            const first = this.idempotency.keys().next().value;
            if (first)
                this.idempotency.delete(first);
        }
        return false;
    }
    findFreeSeat() {
        const active = this.state.seats.find((seat) => seat.seatNo < this.state.config.playerCount && seat.occupantType === 'empty');
        if (active)
            return active;
        return this.state.seats.find((seat) => seat.occupantType === 'empty') ?? null;
    }
    occupySeat(seat, user, isOwner) {
        seat.occupantType = 'human';
        seat.userId = user.userId;
        seat.nickname = user.nickname;
        seat.avatarUrl = null;
        seat.ready = isOwner;
        seat.online = true;
        seat.trustee = false;
        seat.aiProfileId = null;
        seat.aiLevel = null;
        seat.isOwner = isOwner;
        seat.joinedAt = new Date().toISOString();
        seat.isBench = seat.seatNo >= this.state.config.playerCount;
        this.recomputeStatus();
    }
    moveSeat(from, seatNo) {
        const target = this.state.seats[seatNo];
        if (!target || target.occupantType !== 'empty')
            (0, errors_1.fail)('SEAT_OCCUPIED', '目标座位不可用');
        const snapshot = { ...target, occupantType: 'human' };
        snapshot.userId = from.userId;
        snapshot.nickname = from.nickname;
        snapshot.avatarUrl = from.avatarUrl;
        snapshot.ready = from.ready;
        snapshot.online = from.online;
        snapshot.isOwner = from.isOwner;
        snapshot.joinedAt = from.joinedAt;
        snapshot.isBench = seatNo >= this.state.config.playerCount;
        this.clearSeat(from);
        this.state.seats[seatNo] = snapshot;
        this.recomputeStatus();
    }
    clearSeat(seat) {
        this.state.seats[seat.seatNo] = {
            seatNo: seat.seatNo,
            team: seat.team,
            occupantType: 'empty',
            userId: null,
            aiProfileId: null,
            nickname: null,
            avatarUrl: null,
            ready: false,
            online: false,
            trustee: false,
            isOwner: false,
            isBench: seat.seatNo >= this.state.config.playerCount,
            joinedAt: null,
            aiLevel: null,
        };
        if (this.state.ownerId === seat.userId) {
            const nextOwner = this.state.seats.find((s) => s.occupantType === 'human');
            if (nextOwner) {
                this.state.ownerId = nextOwner.userId;
                nextOwner.isOwner = true;
            }
        }
        this.recomputeStatus();
    }
    recomputeStatus() {
        if (this.state.status === 'PLAYING' || this.state.status === 'SETTLING' || this.state.status === 'CLOSED') {
            return;
        }
        if (this.state.status === 'ROUND_END' || this.state.status === 'MATCH_END')
            return;
        const active = this.state.seats.slice(0, this.state.config.playerCount);
        const filled = active.every((seat) => seat.occupantType !== 'empty');
        const humans = this.state.seats.filter((seat) => seat.occupantType === 'human');
        const allReady = humans.every((seat) => seat.ready || seat.isOwner);
        this.state.status = filled && allReady && humans.length > 0 ? 'READY' : 'WAITING';
    }
    broadcastSeat(seatNo) {
        const seat = this.state.seats[seatNo];
        if (!seat)
            return;
        this.emit('room.seat.updated', {
            seatNo,
            occupantType: seat.occupantType,
            userId: seat.userId,
            nickname: seat.nickname,
            ready: seat.ready,
            online: seat.online,
            trustee: seat.trustee,
            isOwner: seat.isOwner,
            totalPoints: this.state.scores[seatNo] ?? 0,
        });
    }
    emit(t, d) {
        this.state.seq += 1;
        const event = { seq: this.state.seq, t, d };
        this.events.push(event);
        if (this.events.length > EVENT_BUFFER_LIMIT)
            this.events.shift();
        this.deps.emit(this.state.id, event);
        // 事件流 + 快照都是异步旁路：写失败不影响对局，但会打日志便于排查恢复问题
        void this.appendStream(event);
        void this.saveSnapshot();
    }
    recordEvent(type, payload) {
        void this.deps.persistence.port
            .appendEvent({
            roomId: this.state.id,
            matchId: this.state.matchId,
            roundId: this.state.roundId,
            seq: this.state.seq,
            type,
            actorSeat: null,
            payload,
            ruleVersion: this.state.ruleVersion,
            createdAt: new Date().toISOString(),
        })
            .catch(() => undefined);
    }
    /** 供 Redis 快照使用的完整运行时状态（含机密手牌），与客户端快照严格分离。 */
    runtimeSnapshot() {
        return {
            v: 1,
            seq: this.state.seq,
            savedAt: Date.now(),
            room: this.state,
            round: this.round,
            idempotency: [...this.idempotency.entries()],
        };
    }
    async saveSnapshot() {
        if (this.state.status === 'CLOSED')
            return;
        try {
            await this.deps.snapshots.saveRoom(this.state.id, this.runtimeSnapshot());
        }
        catch (error) {
            this.deps.logger.warn({ roomId: this.state.id, error: String(error) }, 'saveSnapshot failed');
        }
    }
    async appendStream(event) {
        try {
            await this.deps.snapshots.appendEvent(this.state.id, {
                seq: event.seq,
                t: event.t,
                d: event.d,
            });
        }
        catch (error) {
            this.deps.logger.warn({ roomId: this.state.id, error: String(error) }, 'appendEvent failed');
        }
    }
    /**
     * 重启恢复后重建计时器：进行中的回合重新排超时/AI 决策，轮间休息重新排下一轮。
     * 超时时间已过时 setTimeout 会立即触发兜底动作，不会卡房。
     */
    restoreTimers() {
        if (this.disposed)
            return;
        if (this.state.status === 'PLAYING' && this.round && this.round.phase === 'PLAYING') {
            this.scheduleTurn();
            return;
        }
        if (this.state.status === 'ROUND_END' && this.state.matchId) {
            this.nextRoundTimer = setTimeout(() => {
                void this.run(() => this.startRound());
            }, Math.max(200, this.deps.config.ROUND_INTERVAL_MS));
        }
    }
    toRoomRecord() {
        return {
            id: this.state.id,
            code: this.state.code,
            ownerId: this.state.ownerId,
            status: this.state.status,
            mode: this.state.config.mode,
            ruleSetId: this.state.ruleSetId,
            ruleVersion: this.state.ruleVersion,
            playerCount: this.state.config.playerCount,
            plannedRounds: this.state.config.plannedRounds,
            baseScore: this.state.config.baseScore,
            bgmPresetId: this.state.config.bgmPresetId,
            allowVoice: this.state.config.allowVoice,
            aiFill: this.state.config.aiFill,
            aiLevel: this.state.config.aiLevel,
            currentMatchId: this.state.matchId,
            roundNo: this.state.roundNo,
            seats: this.state.seats.map((seat) => ({
                seatNo: seat.seatNo,
                team: seat.team,
                occupantType: seat.occupantType,
                userId: seat.userId,
                aiProfileId: seat.aiProfileId,
                nickname: seat.nickname,
                avatarUrl: seat.avatarUrl,
                ready: seat.ready,
                online: seat.online,
                trustee: seat.trustee,
                isOwner: seat.isOwner,
            })),
            createdAt: this.state.createdAt,
        };
    }
    /**
     * 所有 DB 写按调用顺序串成一条链：rooms 行必须先于 matches 行（外键），
     * rounds 又依赖 matches。链上单条失败只告警，不影响对局与后续写入。
     */
    enqueueDb(task, label) {
        this.dbChain = this.dbChain.then(task).catch((error) => {
            this.deps.logger.warn({ roomId: this.state.id, error: String(error) }, `${label} failed`);
        });
    }
    persistRoom() {
        const record = this.toRoomRecord();
        this.enqueueDb(() => this.deps.persistence.port.saveRoom(record), 'saveRoom');
    }
    persistMatch() {
        if (!this.state.matchId)
            return;
        const record = {
            id: this.state.matchId,
            roomId: this.state.id,
            roomCode: this.state.code,
            mode: this.state.config.mode,
            seqNo: this.state.matchSeq,
            ruleSetId: this.state.ruleSetId,
            ruleVersion: this.state.ruleVersion,
            plannedRounds: this.state.config.plannedRounds,
            status: 'PLAYING',
            seedCommit: this.state.seedCommit ?? '',
            seedReveal: null,
            winnerTeam: null,
            startedAt: new Date().toISOString(),
            endedAt: null,
        };
        const room = this.toRoomRecord();
        this.enqueueDb(async () => {
            // 先落 rooms，避免 matches_room_id_fkey 冲突（开局前房间写入是异步的）
            await this.deps.persistence.port.saveRoom(room);
            await this.deps.persistence.port.createMatch(record);
        }, 'createMatch');
    }
    persistRound(leadSeat) {
        if (!this.state.matchId || !this.state.roundId || !this.round)
            return;
        const record = {
            id: this.state.roundId,
            matchId: this.state.matchId,
            roundNo: this.round.roundNo,
            dealerSeat: leadSeat,
            status: 'PLAYING',
            seedCommit: this.round.seedCommit,
            seedReveal: null,
            finishOrder: [],
            startedAt: new Date().toISOString(),
            endedAt: null,
            results: [],
        };
        this.enqueueDb(() => this.deps.persistence.port.createRound(record), 'createRound');
    }
    persistSettle(round, perSeat) {
        if (!this.state.matchId || !this.state.roundId)
            return;
        const results = perSeat.map((row) => {
            const seat = this.state.seats[row.seatNo];
            return {
                seatNo: row.seatNo,
                team: row.team === 'A' ? 0 : 1,
                userId: seat?.userId ?? null,
                isAi: seat?.occupantType === 'ai',
                finishRank: row.finishRank,
                isDazhong: row.isDazhong,
                isCaught: row.isCaught,
                deltaPoints: row.deltaPoints,
                reasons: row.reasons,
            };
        });
        const scores = this.state.scores
            .slice(0, round.playerCount)
            .map((totalPoints, seatNo) => ({
            matchId: this.state.matchId,
            seatNo,
            team: seatNo % 2,
            userId: this.state.seats[seatNo]?.userId ?? null,
            totalPoints,
            roundsPlayed: round.roundNo,
        }));
        const roundId = this.state.roundId;
        const endedAt = new Date().toISOString();
        this.enqueueDb(() => this.deps.persistence.port.settleRound(roundId, {
            status: 'SETTLED',
            finishOrder: round.finishOrder,
            seedReveal: round.seedReveal,
            endedAt,
        }, results, scores), 'settleRound');
    }
}
exports.RoomActor = RoomActor;
function createEmptySeats(playerCount) {
    return Array.from({ length: shared_1.MAX_SEATS }, (_, seatNo) => ({
        seatNo,
        team: (seatNo % 2),
        occupantType: 'empty',
        userId: null,
        aiProfileId: null,
        nickname: null,
        avatarUrl: null,
        ready: false,
        online: false,
        trustee: false,
        isOwner: false,
        isBench: seatNo >= playerCount,
        joinedAt: null,
        aiLevel: null,
    }));
}
function defaultAiName(level) {
    return ai_profiles_1.AI_PROFILES.find((p) => p.difficulty === level)?.name ?? ai_profiles_1.AI_PROFILES[0].name;
}
//# sourceMappingURL=room-actor.js.map