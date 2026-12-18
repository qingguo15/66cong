import { describe, expect, it } from 'vitest';
import {
  applyPass,
  applyPlay,
  cardIdOf,
  createRound,
  createShenyangLiuchongRuleSet,
  dealRound,
  decideMove,
  rankIndexOf,
  toPlayerView,
  type Combo,
  type PlayerView,
  type Rank,
} from '../src';

const ruleSet = createShenyangLiuchongRuleSet();

function card(rank: string, deck = 0, suit = 0): number {
  return cardIdOf(deck, rankIndexOf(rank as Rank), suit);
}

function many(rank: string, count: number): number[] {
  const out: number[] = [];
  let deck = 0;
  let suit = 0;
  while (out.length < count) {
    if (rank === 'BJ' || rank === 'SJ') {
      out.push(card(rank, deck, 0));
      deck += 1;
    } else {
      out.push(card(rank, deck, suit));
      suit += 1;
      if (suit === 4) {
        suit = 0;
        deck += 1;
      }
    }
  }
  return out;
}

/** 构造一个只含公开信息的玩家视图（handCounts 里其余座位按给定数目补齐） */
function viewOf(
  hand: number[],
  options: {
    leadCombo?: Combo | null;
    leadSeat?: number | null;
    handCounts?: number[];
    playedCards?: number[];
  } = {},
): PlayerView {
  const leadCombo = options.leadCombo ?? null;
  return {
    seatNo: 0,
    playerCount: 6,
    hand,
    handCounts: options.handCounts ?? [hand.length, 54, 54, 54, 54, 54],
    turnSeat: 0,
    leadCombo,
    leadSeat: options.leadSeat ?? (leadCombo ? 5 : null),
    passedSeats: [],
    finishOrder: [],
    playedCards: options.playedCards ?? [],
    phase: 'PLAYING',
    ruleVersion: ruleSet.version,
  };
}

describe('AI 配合硬约束', () => {
  it('队友持有牌权时不压（三档一致）', () => {
    const hand = [...many('8', 2), ...many('9', 2), card('4')];
    // 2 号位是队友（隔位同队）
    const view = viewOf(hand, { leadCombo: { rank: '5', count: 2 }, leadSeat: 2 });
    for (const level of ['novice', 'skilled', 'master'] as const) {
      const decision = decideMove(view, ruleSet, level, () => 0.5);
      expect(decision.cards).toEqual([]);
    }
  });

  it('标准档领出不先甩王和 2：有普通整组就先出普通整组', () => {
    const hand = [...many('BJ', 2), ...many('5', 3), card('4')];
    const decision = decideMove(viewOf(hand), ruleSet, 'skilled', () => 0.5);
    expect(decision.combo).toEqual({ rank: '5', count: 3 });
    expect(decision.cards.every((item) => item < 64)).toBe(true);
  });

  it('标准档跟牌宁可用更大的整组，也不拆散三张的组', () => {
    // 压 2 张 5：7 有三张（用两张会只剩一张 → 拆组），8 恰好两张（整组出掉）
    const hand = [...many('7', 3), ...many('8', 2), card('4')];
    const view = viewOf(hand, { leadCombo: { rank: '5', count: 2 }, leadSeat: 1 });
    const decision = decideMove(view, ruleSet, 'skilled', () => 0.5);
    expect(decision.combo).toEqual({ rank: '8', count: 2 });
  });
});

describe('高手档搜索式决策', () => {
  it('中局决策只用自己的手牌，且结果合法', () => {
    const deal = dealRound(new Uint8Array(32).fill(33), 'ai-master', 1, 6);
    let state = createRound({
      roundNo: 1,
      hands: deal.hands,
      leadSeat: deal.markedSeat ?? 0,
      seedCommit: deal.seedCommit,
      ruleVersion: ruleSet.version,
      deadlineAt: null,
    });
    // 先用标准档走到中局
    for (let step = 0; step < 40 && state.phase === 'PLAYING'; step += 1) {
      const seat = state.turnSeat as number;
      const decision = decideMove(toPlayerView(state, seat), ruleSet, 'skilled', () => 0.5);
      if (decision.cards.length > 0) {
        const result = applyPlay(state, seat, decision.cards, ruleSet, 1000);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        state = result.value.state;
      } else {
        const passed = applyPass(state, seat, ruleSet, 1000);
        expect(passed.ok).toBe(true);
        if (!passed.ok) return;
        state = passed.value.state;
      }
    }
    expect(state.phase).toBe('PLAYING');

    const rng = (() => {
      let seed = 12345;
      return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
    })();

    // 连续 5 步高手决策：必须都能被规则引擎接受
    for (let step = 0; step < 5 && state.phase === 'PLAYING'; step += 1) {
      const seat = state.turnSeat as number;
      const view = toPlayerView(state, seat);
      const decision = decideMove(view, ruleSet, 'master', rng);
      if (decision.cards.length === 0) {
        const passed = applyPass(state, seat, ruleSet, 1000);
        expect(passed.ok).toBe(true);
        if (!passed.ok) return;
        state = passed.value.state;
        continue;
      }
      const owned = new Set(view.hand);
      expect(decision.cards.every((item) => owned.has(item))).toBe(true);
      const result = applyPlay(state, seat, decision.cards, ruleSet, 1000);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      state = result.value.state;
    }
  });
});
