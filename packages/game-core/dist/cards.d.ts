/**
 * 牌编码（01 文档 §4.2）+ 牌序（《沈阳六冲规则说明》§5.1）：
 *   CardId = deckIndex * 64 + rankIndex * 4 + suitIndex
 *
 * RANKS 按**牌力从大到小**排列（下标 0 最大），与规则文档 §12.2 的 ORDER 一致，
 * 因此「min 有效点数」= 取组内下标最大 / 牌力最弱的一张。
 * 大小王各占一个 rankIndex，suitIndex 固定 0。
 */
export declare const CARD_STRIDE = 64;
export declare const RANKS: readonly ["BJ", "SJ", "3", "2", "A", "K", "Q", "J", "10", "9", "8", "7", "6", "5", "4"];
export type Rank = (typeof RANKS)[number];
export type Suit = 0 | 1 | 2 | 3;
export type CardId = number;
export declare const RANK_COUNT: 15;
export declare const SUITS: readonly Suit[];
export declare const SUIT_COUNT = 4;
export declare const SUIT_SYMBOLS: Record<Suit, string>;
export declare const DECK_COUNT = 6;
export declare const CARDS_PER_DECK = 54;
export declare const TOTAL_CARDS: number;
/** 活牌（混牌）默认集合：大王、小王、3、2（规则 §5.3） */
export declare const DEFAULT_WILD_RANKS: readonly Rank[];
export declare function isJokerRank(rank: Rank): boolean;
export declare function rankIndexOf(rank: Rank): number;
/** 牌力：数值越大越强（4 最小，大王最大）。 */
export declare function rankStrength(rank: Rank): number;
export declare function rankIndexFromCard(cardId: CardId): number;
export declare function deckIndexOf(cardId: CardId): number;
export declare function suitOf(cardId: CardId): Suit;
export declare function rankOf(cardId: CardId): Rank;
export declare function cardIdOf(deckIndex: number, rankIndex: number, suitIndex: number): CardId;
export declare function isWildCard(cardId: CardId, wildRanks?: readonly Rank[]): boolean;
export declare function formatCard(cardId: CardId): string;
/** 构建 6 副牌（324 张）：每副 52 张普通牌 + 大小王各 1。 */
export declare function buildDeck(decks?: number): CardId[];
export type RankGroup = {
    rank: Rank;
    cards: CardId[];
};
/** 按点数分组：组内按 cardId 升序，组间按牌力从弱到强。 */
export declare function groupCardsByRank(cards: CardId[]): RankGroup[];
/** 手牌排序：牌力从大到小（大王在前），同点数按 cardId 固定顺序，避免刷新跳动。 */
export declare function sortHand(cards: CardId[]): CardId[];
//# sourceMappingURL=cards.d.ts.map