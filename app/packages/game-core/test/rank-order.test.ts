import { describe, expect, it } from 'vitest';
import {
  RANKS,
  cardIdOf,
  createShenyangLiuchongRuleSet,
  rankIndexOf,
  rankStrength,
  sortHand,
  type Combo,
  type PlayerView,
  type Rank,
} from '../src';

const ORDER: Rank[] = ['BJ', 'SJ', '3', '2', 'A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4'];
const ruleSet = createShenyangLiuchongRuleSet();

function card(rank: Rank, deck = 0, suit = 0): number {
  return cardIdOf(deck, rankIndexOf(rank), suit);
}

function viewOf(hand: number[], leadCombo: Combo | null): PlayerView {
  return {
    seatNo: 0,
    playerCount: 6,
    hand,
    handCounts: [hand.length, 53, 53, 53, 53, 53],
    turnSeat: 0,
    leadCombo,
    leadSeat: leadCombo ? 1 : null,
    passedSeats: [],
    finishOrder: [],
    playedCards: [],
    phase: 'PLAYING',
    ruleVersion: ruleSet.version,
  };
}

describe('牌序与牌力一致', () => {
  it('RANKS 顺序固定为 大王>小王>3>2>A>K>Q>J>10>9>8>7>6>5>4', () => {
    expect([...RANKS]).toEqual(ORDER);
  });

  it('rankStrength 严格递减：3、2 高于 A，4 最小', () => {
    for (let i = 1; i < ORDER.length; i += 1) {
      expect(rankStrength(ORDER[i - 1])).toBeGreaterThan(rankStrength(ORDER[i]));
    }
    expect(rankStrength('3')).toBeGreaterThan(rankStrength('A'));
    expect(rankStrength('2')).toBeGreaterThan(rankStrength('A'));
    expect(rankStrength('4')).toBeLessThan(rankStrength('5'));
  });

  it('手牌排序按同一顺序（从左到右）', () => {
    const hand = ['4', 'A', 'BJ', '5', '2', 'SJ', '10', '3'].map((rank) => card(rank as Rank));
    const sorted = sortHand(hand).map((id) => RANKS[Math.floor((id % 64) / 4)]);
    expect(sorted).toEqual(['BJ', 'SJ', '3', '2', 'A', '10', '5', '4']);
  });

  it('规则判定与排序一致：3 能压 2、2 能压 A、4 压不了 3', () => {
    expect(ruleSet.validatePlay(viewOf([card('3')], { rank: '2', count: 1 }), { cards: [card('3')] }).ok).toBe(true);
    expect(ruleSet.validatePlay(viewOf([card('2')], { rank: 'A', count: 1 }), { cards: [card('2')] }).ok).toBe(true);
    expect(ruleSet.validatePlay(viewOf([card('A')], { rank: 'K', count: 1 }), { cards: [card('A')] }).ok).toBe(true);
    expect(ruleSet.validatePlay(viewOf([card('4')], { rank: '3', count: 1 }), { cards: [card('4')] }).ok).toBe(false);
  });
});
