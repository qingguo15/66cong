import {
  DEFAULT_WILD_RANKS,
  rankOf,
  rankStrength,
  type CardId,
  type Rank,
  type RankGroup,
  groupCardsByRank,
} from './cards';

/**
 * 牌型与活牌算法（《沈阳六冲规则说明》§5.2/§5.3）。
 *
 * 唯一牌型：同有效点数 n 张（1 ≤ n ≤ 24），无顺子/连对/炸弹。
 * 活牌：大王、小王、3、2 可代替「比自身点数小」的牌；整手牌按其中**最小的那张**计值。
 *
 * 判定实现比文档伪代码更严格：仅靠 min 会把「4 + 5」误判为两张 5，
 * 但 4 不是活牌、不能顶 5。正确条件是：每张牌要么等于有效点数，要么是更强的活牌。
 */
export type Combo = { rank: Rank; count: number };

export type SetCheck =
  | { ok: true; rank: Rank; count: number }
  | { ok: false; reason: string; code: 'ILLEGAL_MOVE' };

export type WildOptions = {
  wildRanks: readonly Rank[];
  maxCards: number;
  minCards: number;
};

export const DEFAULT_WILD_OPTIONS: WildOptions = {
  wildRanks: DEFAULT_WILD_RANKS,
  maxCards: 24,
  minCards: 1,
};

/** 有效点数 = 组内牌力最弱的一张（活牌「等于最小牌」）。 */
export function effectiveRank(cards: CardId[]): Rank | null {
  if (cards.length === 0) return null;
  let weakest = rankOf(cards[0]);
  for (const card of cards) {
    const rank = rankOf(card);
    if (rankStrength(rank) < rankStrength(weakest)) weakest = rank;
  }
  return weakest;
}

export function checkSet(cards: CardId[], options: WildOptions = DEFAULT_WILD_OPTIONS): SetCheck {
  if (cards.length < options.minCards) {
    return { ok: false, code: 'ILLEGAL_MOVE', reason: '至少出 1 张牌' };
  }
  if (cards.length > options.maxCards) {
    return { ok: false, code: 'ILLEGAL_MOVE', reason: `单次最多 ${options.maxCards} 张` };
  }
  const unique = new Set(cards);
  if (unique.size !== cards.length) {
    return { ok: false, code: 'ILLEGAL_MOVE', reason: '存在重复的牌' };
  }
  const rank = effectiveRank(cards);
  if (!rank) return { ok: false, code: 'ILLEGAL_MOVE', reason: '没有可出的牌' };
  for (const card of cards) {
    const cardRank = rankOf(card);
    if (cardRank === rank) continue;
    const isWild = options.wildRanks.includes(cardRank);
    // 活牌只能向下顶替：必须比有效点数更大，否则就是「用 2 顶 3」这类非法代牌
    if (isWild && rankStrength(cardRank) > rankStrength(rank)) continue;
    return {
      ok: false,
      code: 'ILLEGAL_MOVE',
      reason: `牌面不一致：${cardRank} 不能与 ${rank} 组成一手`,
    };
  }
  return { ok: true, rank, count: cards.length };
}

/** 某点数的可出容量：自然牌 + 所有更强活牌（§5.3 推论）。 */
export function capacityCards(
  hand: CardId[],
  rank: Rank,
  wildRanks: readonly Rank[] = DEFAULT_WILD_RANKS,
): CardId[] {
  const naturals = hand.filter((card) => rankOf(card) === rank);
  const wilds = hand
    .filter((card) => {
      const cardRank = rankOf(card);
      return wildRanks.includes(cardRank) && rankStrength(cardRank) > rankStrength(rank);
    })
    // 先用最弱的活牌，保留大王小王
    .sort((a, b) => rankStrength(rankOf(a)) - rankStrength(rankOf(b)));
  return [...naturals, ...wilds];
}

export function capacityOf(
  hand: CardId[],
  rank: Rank,
  wildRanks: readonly Rank[] = DEFAULT_WILD_RANKS,
): number {
  return capacityCards(hand, rank, wildRanks).length;
}

/** 从手牌中挑出「rank × count」的具体牌；不足时返回空数组。 */
export function pickCardsForCombo(
  hand: CardId[],
  combo: Combo,
  wildRanks: readonly Rank[] = DEFAULT_WILD_RANKS,
): CardId[] {
  const candidates = capacityCards(hand, combo.rank, wildRanks);
  if (candidates.length < combo.count) return [];
  return candidates.slice(0, combo.count);
}

export function compareCombos(a: Combo, b: Combo): number {
  if (a.count !== b.count) return a.count - b.count;
  return rankStrength(a.rank) - rankStrength(b.rank);
}

export function canBeat(combo: Combo, lead: Combo): boolean {
  return combo.count === lead.count && rankStrength(combo.rank) > rankStrength(lead.rank);
}

/**
 * 枚举合法走法（AI 与提示复用）。
 * - 跟牌：张数固定为 lead.count，点数必须更大；
 * - 领出：每个点数给出「单张」与「满容量」两种规模（避免 O(24×15) 枚举爆炸）。
 */
export function enumerateMoves(
  hand: CardId[],
  lead: Combo | null,
  wildRanks: readonly Rank[] = DEFAULT_WILD_RANKS,
  maxCards = 24,
): Combo[] {
  const groups = groupCardsByRank(hand);
  const moves: Combo[] = [];
  for (const group of groups) {
    const capacity = capacityOf(hand, group.rank, wildRanks);
    if (capacity < 1) continue;
    if (lead) {
      if (lead.count > maxCards) continue;
      if (capacity < lead.count) continue;
      if (rankStrength(group.rank) <= rankStrength(lead.rank)) continue;
      moves.push({ rank: group.rank, count: lead.count });
    } else {
      moves.push({ rank: group.rank, count: 1 });
      const full = Math.min(capacity, maxCards);
      if (full > 1) moves.push({ rank: group.rank, count: full });
    }
  }
  return moves.sort(
    (a, b) => rankStrength(a.rank) - rankStrength(b.rank) || a.count - b.count,
  );
}

export function comboLabel(combo: Combo): string {
  return combo.count === 1 ? combo.rank : `${combo.count} 张 ${combo.rank}`;
}

export function groupHand(hand: CardId[]): RankGroup[] {
  return groupCardsByRank(hand);
}
