/**
 * 牌编码（01 文档 §4.2）+ 牌序（《沈阳六冲规则说明》§5.1）：
 *   CardId = deckIndex * 64 + rankIndex * 4 + suitIndex
 *
 * RANKS 按**牌力从大到小**排列（下标 0 最大），与规则文档 §12.2 的 ORDER 一致，
 * 因此「min 有效点数」= 取组内下标最大 / 牌力最弱的一张。
 * 大小王各占一个 rankIndex，suitIndex 固定 0。
 */

export const CARD_STRIDE = 64;

export const RANKS = ['BJ', 'SJ', '3', '2', 'A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4'] as const;
export type Rank = (typeof RANKS)[number];
export type Suit = 0 | 1 | 2 | 3;
export type CardId = number;

export const RANK_COUNT = RANKS.length;
export const SUITS: readonly Suit[] = [0, 1, 2, 3];
export const SUIT_COUNT = 4;
export const SUIT_SYMBOLS: Record<Suit, string> = { 0: '♠', 1: '♥', 2: '♦', 3: '♣' };

export const DECK_COUNT = 6;
export const CARDS_PER_DECK = 54;
export const TOTAL_CARDS = DECK_COUNT * CARDS_PER_DECK;

/** 活牌（混牌）默认集合：大王、小王、3、2（规则 §5.3） */
export const DEFAULT_WILD_RANKS: readonly Rank[] = ['BJ', 'SJ', '3', '2'];

export function isJokerRank(rank: Rank): boolean {
  return rank === 'BJ' || rank === 'SJ';
}

export function rankIndexOf(rank: Rank): number {
  return RANKS.indexOf(rank);
}

/** 牌力：数值越大越强（4 最小，大王最大）。 */
export function rankStrength(rank: Rank): number {
  return RANK_COUNT - rankIndexOf(rank);
}

export function rankIndexFromCard(cardId: CardId): number {
  return Math.floor((cardId % CARD_STRIDE) / SUIT_COUNT);
}

export function deckIndexOf(cardId: CardId): number {
  return Math.floor(cardId / CARD_STRIDE);
}

export function suitOf(cardId: CardId): Suit {
  return ((cardId % CARD_STRIDE) % SUIT_COUNT) as Suit;
}

export function rankOf(cardId: CardId): Rank {
  return RANKS[rankIndexFromCard(cardId)];
}

export function cardIdOf(deckIndex: number, rankIndex: number, suitIndex: number): CardId {
  return deckIndex * CARD_STRIDE + rankIndex * SUIT_COUNT + suitIndex;
}

export function isWildCard(cardId: CardId, wildRanks: readonly Rank[] = DEFAULT_WILD_RANKS): boolean {
  return wildRanks.includes(rankOf(cardId));
}

export function formatCard(cardId: CardId): string {
  const rank = rankOf(cardId);
  return isJokerRank(rank) ? rank : `${SUIT_SYMBOLS[suitOf(cardId)]}${rank}`;
}

/** 构建 6 副牌（324 张）：每副 52 张普通牌 + 大小王各 1。 */
export function buildDeck(decks = DECK_COUNT): CardId[] {
  const cards: CardId[] = [];
  for (let d = 0; d < decks; d += 1) {
    RANKS.forEach((rank, rankIndex) => {
      if (isJokerRank(rank)) {
        cards.push(cardIdOf(d, rankIndex, 0));
      } else {
        for (let suit = 0; suit < SUIT_COUNT; suit += 1) cards.push(cardIdOf(d, rankIndex, suit));
      }
    });
  }
  return cards;
}

export type RankGroup = { rank: Rank; cards: CardId[] };

/** 按点数分组：组内按 cardId 升序，组间按牌力从弱到强。 */
export function groupCardsByRank(cards: CardId[]): RankGroup[] {
  const map = new Map<Rank, CardId[]>();
  for (const card of cards) {
    const rank = rankOf(card);
    const list = map.get(rank);
    if (list) list.push(card);
    else map.set(rank, [card]);
  }
  return [...map.entries()]
    .map(([rank, group]) => ({ rank, cards: group.sort((a, b) => a - b) }))
    .sort((a, b) => rankStrength(a.rank) - rankStrength(b.rank));
}

/** 手牌排序：牌力从大到小（大王在前），同点数按 cardId 固定顺序，避免刷新跳动。 */
export function sortHand(cards: CardId[]): CardId[] {
  return [...cards].sort((a, b) => {
    const byRank = rankStrength(rankOf(b)) - rankStrength(rankOf(a));
    return byRank !== 0 ? byRank : a - b;
  });
}
