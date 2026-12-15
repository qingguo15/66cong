import { type CardId, type Rank, type RankGroup } from './cards';
/**
 * 牌型与活牌算法（《沈阳六冲规则说明》§5.2/§5.3）。
 *
 * 唯一牌型：同有效点数 n 张（1 ≤ n ≤ 24），无顺子/连对/炸弹。
 * 活牌：大王、小王、3、2 可代替「比自身点数小」的牌；整手牌按其中**最小的那张**计值。
 *
 * 判定实现比文档伪代码更严格：仅靠 min 会把「4 + 5」误判为两张 5，
 * 但 4 不是活牌、不能顶 5。正确条件是：每张牌要么等于有效点数，要么是更强的活牌。
 */
export type Combo = {
    rank: Rank;
    count: number;
};
export type SetCheck = {
    ok: true;
    rank: Rank;
    count: number;
} | {
    ok: false;
    reason: string;
    code: 'ILLEGAL_MOVE';
};
export type WildOptions = {
    wildRanks: readonly Rank[];
    maxCards: number;
    minCards: number;
};
export declare const DEFAULT_WILD_OPTIONS: WildOptions;
/** 有效点数 = 组内牌力最弱的一张（活牌「等于最小牌」）。 */
export declare function effectiveRank(cards: CardId[]): Rank | null;
export declare function checkSet(cards: CardId[], options?: WildOptions): SetCheck;
/** 某点数的可出容量：自然牌 + 所有更强活牌（§5.3 推论）。 */
export declare function capacityCards(hand: CardId[], rank: Rank, wildRanks?: readonly Rank[]): CardId[];
export declare function capacityOf(hand: CardId[], rank: Rank, wildRanks?: readonly Rank[]): number;
/** 从手牌中挑出「rank × count」的具体牌；不足时返回空数组。 */
export declare function pickCardsForCombo(hand: CardId[], combo: Combo, wildRanks?: readonly Rank[]): CardId[];
export declare function compareCombos(a: Combo, b: Combo): number;
export declare function canBeat(combo: Combo, lead: Combo): boolean;
/**
 * 枚举合法走法（AI 与提示复用）。
 * - 跟牌：张数固定为 lead.count，点数必须更大；
 * - 领出：每个点数给出「单张」与「满容量」两种规模（避免 O(24×15) 枚举爆炸）。
 */
export declare function enumerateMoves(hand: CardId[], lead: Combo | null, wildRanks?: readonly Rank[], maxCards?: number): Combo[];
export declare function comboLabel(combo: Combo): string;
export declare function groupHand(hand: CardId[]): RankGroup[];
//# sourceMappingURL=moves.d.ts.map