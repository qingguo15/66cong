"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRound = createRound;
exports.applyPlay = applyPlay;
exports.applyPass = applyPass;
exports.resolveTrickLeader = resolveTrickLeader;
exports.applyTimeout = applyTimeout;
exports.isRoundOver = isRoundOver;
exports.nextActiveSeatFrom = nextActiveSeatFrom;
exports.decideFirstLead = decideFirstLead;
exports.teamsOf = teamsOf;
exports.findMarkedCard = findMarkedCard;
const view_1 = require("./view");
function createRound(params) {
    const playerCount = params.hands.length;
    const leadSeat = params.hands[params.leadSeat]?.length
        ? params.leadSeat
        : nextActiveSeatFrom(params.hands, params.leadSeat, playerCount) ?? 0;
    return {
        roundNo: params.roundNo,
        playerCount,
        hands: params.hands.map((hand) => [...hand]),
        turnSeat: leadSeat,
        leadCombo: null,
        leadSeat: null,
        passedSeats: [],
        finishOrder: [],
        phase: 'PLAYING',
        deadlineAt: params.deadlineAt,
        seedCommit: params.seedCommit,
        seedReveal: params.seedReveal ?? null,
        ruleVersion: params.ruleVersion,
        markedCard: params.markedCard ?? null,
    };
}
function applyPlay(state, seatNo, cards, ruleSet, now) {
    if (state.phase !== 'PLAYING')
        return fail('ROUND_NOT_PLAYING', '本轮不在出牌阶段');
    if (state.turnSeat !== seatNo)
        return fail('NOT_YOUR_TURN', '还没轮到你出牌');
    const validation = ruleSet.validatePlay((0, view_1.toPlayerView)(state, seatNo), { cards });
    if (!validation.ok)
        return fail(validation.code, validation.reason);
    const hand = state.hands[seatNo] ?? [];
    const cardSet = new Set(cards);
    const nextHand = hand.filter((card) => !cardSet.has(card));
    const hands = state.hands.slice();
    hands[seatNo] = nextHand;
    const finishOrder = nextHand.length === 0 ? [...state.finishOrder, seatNo] : [...state.finishOrder];
    const roundOver = isRoundOver(hands, state.playerCount, state.finishOrder.concat(nextHand.length === 0 ? [seatNo] : []));
    const nextTurn = roundOver ? null : nextActiveSeatFrom(hands, seatNo, state.playerCount);
    const next = {
        ...state,
        hands,
        turnSeat: nextTurn,
        leadCombo: validation.combo,
        leadSeat: seatNo,
        passedSeats: [],
        finishOrder,
        phase: roundOver ? 'SETTLED' : 'PLAYING',
        deadlineAt: roundOver ? null : now + ruleSet.config.turn.turnTimeoutSec * 1000,
    };
    return {
        ok: true,
        value: {
            state: next,
            combo: validation.combo,
            finishedSeat: nextHand.length === 0 ? seatNo : null,
            roundOver,
        },
    };
}
function applyPass(state, seatNo, ruleSet, now) {
    if (state.phase !== 'PLAYING')
        return fail('ROUND_NOT_PLAYING', '本轮不在出牌阶段');
    if (state.turnSeat !== seatNo)
        return fail('NOT_YOUR_TURN', '还没轮到你');
    if (state.leadCombo === null || state.leadSeat === null) {
        return fail('CANNOT_PASS', '你是领出方，必须出牌');
    }
    const passedSeats = state.passedSeats.includes(seatNo)
        ? state.passedSeats
        : [...state.passedSeats, seatNo];
    const nextTurn = nextTurnSkippingPassed(state, seatNo, passedSeats);
    if (nextTurn !== null) {
        return {
            ok: true,
            value: {
                state: {
                    ...state,
                    passedSeats,
                    turnSeat: nextTurn,
                    deadlineAt: now + ruleSet.config.turn.turnTimeoutSec * 1000,
                },
                trickReset: false,
                jiefeng: false,
                leadSeat: state.leadSeat,
            },
        };
    }
    // 其余在场玩家全部不要 → 牌权重置 / 接风
    const leadFinished = (state.hands[state.leadSeat]?.length ?? 0) === 0;
    const newLead = resolveTrickLeader(state, ruleSet);
    const next = {
        ...state,
        passedSeats: [],
        leadCombo: null,
        leadSeat: null,
        turnSeat: newLead,
        deadlineAt: newLead === null ? null : now + ruleSet.config.turn.turnTimeoutSec * 1000,
    };
    return {
        ok: true,
        value: { state: next, trickReset: true, jiefeng: leadFinished, leadSeat: newLead },
    };
}
/** 接风：最后出牌者已出完时，队友优先；队友也出完则顺延下一个在场玩家。 */
function resolveTrickLeader(state, ruleSet) {
    const leadSeat = state.leadSeat;
    if (leadSeat === null)
        return nextActiveSeatFrom(state.hands, state.playerCount - 1, state.playerCount);
    if ((state.hands[leadSeat]?.length ?? 0) > 0)
        return leadSeat;
    if (ruleSet.config.turn.jiefeng === 'teammate') {
        for (let step = 2; step < state.playerCount; step += 2) {
            const seat = (leadSeat + step) % state.playerCount;
            if (seat % 2 === leadSeat % 2 && (state.hands[seat]?.length ?? 0) > 0)
                return seat;
        }
    }
    for (let step = 1; step < state.playerCount; step += 1) {
        const seat = (leadSeat + step) % state.playerCount;
        if ((state.hands[seat]?.length ?? 0) > 0)
            return seat;
    }
    return null;
}
/** 超时自动动作：领出必出最小单张；跟牌默认过（配置可改）。 */
function applyTimeout(state, seatNo, ruleSet, now) {
    if (state.phase !== 'PLAYING' || state.turnSeat !== seatNo)
        return null;
    const view = (0, view_1.toPlayerView)(state, seatNo);
    const auto = ruleSet.autoAction(view);
    if (auto.action === 'play' && auto.cards.length > 0) {
        const result = applyPlay(state, seatNo, auto.cards, ruleSet, now);
        if (result.ok)
            return { state: result.value.state, action: 'play', cards: auto.cards };
    }
    if (state.leadCombo === null) {
        const hint = ruleSet.hint(view)[0];
        if (hint) {
            const played = applyPlay(state, seatNo, hint.cards, ruleSet, now);
            if (played.ok)
                return { state: played.value.state, action: 'play', cards: hint.cards };
        }
        return null;
    }
    const passed = applyPass(state, seatNo, ruleSet, now);
    if (passed.ok)
        return { state: passed.value.state, action: 'pass', cards: [] };
    return null;
}
/** 一队 3 人全部出完即结束（finish 配置的默认口径）。 */
function isRoundOver(hands, playerCount, finishOrder = []) {
    const finished = new Set(finishOrder);
    hands.forEach((hand, seat) => {
        if (hand.length === 0)
            finished.add(seat);
    });
    if (finished.size >= playerCount)
        return true;
    for (let team = 0; team < 2; team += 1) {
        const members = [];
        for (let seat = team; seat < playerCount; seat += 2)
            members.push(seat);
        if (members.length > 0 && members.every((seat) => finished.has(seat)))
            return true;
    }
    return false;
}
function nextActiveSeatFrom(hands, from, playerCount) {
    for (let step = 1; step <= playerCount; step += 1) {
        const seat = (from + step + playerCount) % playerCount;
        if ((hands[seat]?.length ?? 0) > 0)
            return seat;
    }
    return null;
}
/** 本手内跳过已「不要」的座位与领出者；返回 null 表示本手结束。 */
function nextTurnSkippingPassed(state, from, passedSeats) {
    const blocked = new Set(passedSeats);
    for (let step = 1; step <= state.playerCount; step += 1) {
        const seat = (from + step) % state.playerCount;
        if ((state.hands[seat]?.length ?? 0) === 0)
            continue;
        if (blocked.has(seat))
            continue;
        if (seat === state.leadSeat)
            continue;
        return seat;
    }
    return null;
}
/** 首出权（§6.2）：首局亮牌持有者；第 2 局起由上局大贡先出。 */
function decideFirstLead(params) {
    if (params.roundNo <= 1) {
        if (params.firstLead === 'marked_card' && params.markedSeat !== null)
            return params.markedSeat;
        return 0;
    }
    if (params.firstLeadNextRounds === 'last_dazhong' && params.lastDazhongSeat !== null) {
        return params.lastDazhongSeat;
    }
    return 0;
}
function teamsOf(playerCount) {
    return Array.from({ length: playerCount }, (_, seat) => (seat % 2 === 0 ? 'A' : 'B'));
}
/** 首局亮牌：在发好的手牌里找指定点数的一张（确定性扫描，便于复算）。 */
function findMarkedCard(hands, rankMatches) {
    for (let seat = 0; seat < hands.length; seat += 1) {
        const card = hands[seat].find(rankMatches);
        if (card !== undefined)
            return { cardId: card, seat };
    }
    return null;
}
function fail(code, message) {
    return { ok: false, error: { code, message } };
}
//# sourceMappingURL=engine.js.map