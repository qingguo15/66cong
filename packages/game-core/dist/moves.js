"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_WILD_OPTIONS = void 0;
exports.effectiveRank = effectiveRank;
exports.checkSet = checkSet;
exports.capacityCards = capacityCards;
exports.capacityOf = capacityOf;
exports.pickCardsForCombo = pickCardsForCombo;
exports.compareCombos = compareCombos;
exports.canBeat = canBeat;
exports.enumerateMoves = enumerateMoves;
exports.comboLabel = comboLabel;
exports.groupHand = groupHand;
const cards_1 = require("./cards");
exports.DEFAULT_WILD_OPTIONS = {
    wildRanks: cards_1.DEFAULT_WILD_RANKS,
    maxCards: 24,
    minCards: 1,
};
/** 有效点数 = 组内牌力最弱的一张（活牌「等于最小牌」）。 */
function effectiveRank(cards) {
    if (cards.length === 0)
        return null;
    let weakest = (0, cards_1.rankOf)(cards[0]);
    for (const card of cards) {
        const rank = (0, cards_1.rankOf)(card);
        if ((0, cards_1.rankStrength)(rank) < (0, cards_1.rankStrength)(weakest))
            weakest = rank;
    }
    return weakest;
}
function checkSet(cards, options = exports.DEFAULT_WILD_OPTIONS) {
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
    if (!rank)
        return { ok: false, code: 'ILLEGAL_MOVE', reason: '没有可出的牌' };
    for (const card of cards) {
        const cardRank = (0, cards_1.rankOf)(card);
        if (cardRank === rank)
            continue;
        const isWild = options.wildRanks.includes(cardRank);
        // 活牌只能向下顶替：必须比有效点数更大，否则就是「用 2 顶 3」这类非法代牌
        if (isWild && (0, cards_1.rankStrength)(cardRank) > (0, cards_1.rankStrength)(rank))
            continue;
        return {
            ok: false,
            code: 'ILLEGAL_MOVE',
            reason: `牌面不一致：${cardRank} 不能与 ${rank} 组成一手`,
        };
    }
    return { ok: true, rank, count: cards.length };
}
/** 某点数的可出容量：自然牌 + 所有更强活牌（§5.3 推论）。 */
function capacityCards(hand, rank, wildRanks = cards_1.DEFAULT_WILD_RANKS) {
    const naturals = hand.filter((card) => (0, cards_1.rankOf)(card) === rank);
    const wilds = hand
        .filter((card) => {
        const cardRank = (0, cards_1.rankOf)(card);
        return wildRanks.includes(cardRank) && (0, cards_1.rankStrength)(cardRank) > (0, cards_1.rankStrength)(rank);
    })
        // 先用最弱的活牌，保留大王小王
        .sort((a, b) => (0, cards_1.rankStrength)((0, cards_1.rankOf)(a)) - (0, cards_1.rankStrength)((0, cards_1.rankOf)(b)));
    return [...naturals, ...wilds];
}
function capacityOf(hand, rank, wildRanks = cards_1.DEFAULT_WILD_RANKS) {
    return capacityCards(hand, rank, wildRanks).length;
}
/** 从手牌中挑出「rank × count」的具体牌；不足时返回空数组。 */
function pickCardsForCombo(hand, combo, wildRanks = cards_1.DEFAULT_WILD_RANKS) {
    const candidates = capacityCards(hand, combo.rank, wildRanks);
    if (candidates.length < combo.count)
        return [];
    return candidates.slice(0, combo.count);
}
function compareCombos(a, b) {
    if (a.count !== b.count)
        return a.count - b.count;
    return (0, cards_1.rankStrength)(a.rank) - (0, cards_1.rankStrength)(b.rank);
}
function canBeat(combo, lead) {
    return combo.count === lead.count && (0, cards_1.rankStrength)(combo.rank) > (0, cards_1.rankStrength)(lead.rank);
}
/**
 * 枚举合法走法（AI 与提示复用）。
 * - 跟牌：张数固定为 lead.count，点数必须更大；
 * - 领出：每个点数给出「单张」与「满容量」两种规模（避免 O(24×15) 枚举爆炸）。
 */
function enumerateMoves(hand, lead, wildRanks = cards_1.DEFAULT_WILD_RANKS, maxCards = 24) {
    const groups = (0, cards_1.groupCardsByRank)(hand);
    const moves = [];
    for (const group of groups) {
        const capacity = capacityOf(hand, group.rank, wildRanks);
        if (capacity < 1)
            continue;
        if (lead) {
            if (lead.count > maxCards)
                continue;
            if (capacity < lead.count)
                continue;
            if ((0, cards_1.rankStrength)(group.rank) <= (0, cards_1.rankStrength)(lead.rank))
                continue;
            moves.push({ rank: group.rank, count: lead.count });
        }
        else {
            moves.push({ rank: group.rank, count: 1 });
            const full = Math.min(capacity, maxCards);
            if (full > 1)
                moves.push({ rank: group.rank, count: full });
        }
    }
    return moves.sort((a, b) => (0, cards_1.rankStrength)(a.rank) - (0, cards_1.rankStrength)(b.rank) || a.count - b.count);
}
function comboLabel(combo) {
    return combo.count === 1 ? combo.rank : `${combo.count} 张 ${combo.rank}`;
}
function groupHand(hand) {
    return (0, cards_1.groupCardsByRank)(hand);
}
//# sourceMappingURL=moves.js.map