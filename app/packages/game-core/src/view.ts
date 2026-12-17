import type { CardId } from './cards';
import type { PlayerView, RoundState } from './types';

/**
 * GameState → PlayerView 裁剪。只暴露公开信息 + 本人手牌。
 * 传入 seatNo = null 表示观战者：不返回任何手牌。
 */
export function toPlayerView(state: RoundState, seatNo: number | null): PlayerView {
  const handCounts = state.hands.map((hand) => hand.length);
  const hand =
    seatNo !== null && seatNo >= 0 && seatNo < state.playerCount ? state.hands[seatNo] : [];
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
    playedCards: [...(state.playedCards ?? [])],
    phase: state.phase,
    ruleVersion: state.ruleVersion,
  };
}

/** 运行时断言：视图不得包含他人手牌（单测覆盖）。 */
export function assertNoForeignHands(view: PlayerView, ownSeat: number | null): void {
  if (ownSeat === null) {
    if (view.hand.length > 0) throw new Error('watcher view must not contain hand');
    return;
  }
  const expected = view.handCounts[ownSeat];
  if (typeof expected === 'number' && view.hand.length !== expected) {
    throw new Error('view hand size mismatch');
  }
}

export function handOf(state: RoundState, seatNo: number): CardId[] {
  return state.hands[seatNo] ?? [];
}
