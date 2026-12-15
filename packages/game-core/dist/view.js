"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toPlayerView = toPlayerView;
exports.assertNoForeignHands = assertNoForeignHands;
exports.handOf = handOf;
/**
 * GameState → PlayerView 裁剪。只暴露公开信息 + 本人手牌。
 * 传入 seatNo = null 表示观战者：不返回任何手牌。
 */
function toPlayerView(state, seatNo) {
    const handCounts = state.hands.map((hand) => hand.length);
    const hand = seatNo !== null && seatNo >= 0 && seatNo < state.playerCount ? state.hands[seatNo] : [];
    return {
        seatNo: seatNo ?? -1,
        playerCount: state.playerCount,
        hand: [...hand],
        handCounts,
        turnSeat: state.turnSeat,
        leadCombo: state.leadCombo,
        leadSeat: state.leadSeat,
        passedSeats: [...state.passedSeats],
        finishOrder: [...state.finishOrder],
        phase: state.phase,
        ruleVersion: state.ruleVersion,
    };
}
/** 运行时断言：视图不得包含他人手牌（单测覆盖）。 */
function assertNoForeignHands(view, ownSeat) {
    if (ownSeat === null) {
        if (view.hand.length > 0)
            throw new Error('watcher view must not contain hand');
        return;
    }
    const expected = view.handCounts[ownSeat];
    if (typeof expected === 'number' && view.hand.length !== expected) {
        throw new Error('view hand size mismatch');
    }
}
function handOf(state, seatNo) {
    return state.hands[seatNo] ?? [];
}
//# sourceMappingURL=view.js.map