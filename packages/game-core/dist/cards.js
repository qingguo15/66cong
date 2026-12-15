"use strict";
/**
 * 牌编码（01 文档 §4.2）+ 牌序（《沈阳六冲规则说明》§5.1）：
 *   CardId = deckIndex * 64 + rankIndex * 4 + suitIndex
 *
 * RANKS 按**牌力从大到小**排列（下标 0 最大），与规则文档 §12.2 的 ORDER 一致，
 * 因此「min 有效点数」= 取组内下标最大 / 牌力最弱的一张。
 * 大小王各占一个 rankIndex，suitIndex 固定 0。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_WILD_RANKS = exports.TOTAL_CARDS = exports.CARDS_PER_DECK = exports.DECK_COUNT = exports.SUIT_SYMBOLS = exports.SUIT_COUNT = exports.SUITS = exports.RANK_COUNT = exports.RANKS = exports.CARD_STRIDE = void 0;
exports.isJokerRank = isJokerRank;
exports.rankIndexOf = rankIndexOf;
exports.rankStrength = rankStrength;
exports.rankIndexFromCard = rankIndexFromCard;
exports.deckIndexOf = deckIndexOf;
exports.suitOf = suitOf;
exports.rankOf = rankOf;
exports.cardIdOf = cardIdOf;
exports.isWildCard = isWildCard;
exports.formatCard = formatCard;
exports.buildDeck = buildDeck;
exports.groupCardsByRank = groupCardsByRank;
exports.sortHand = sortHand;
exports.CARD_STRIDE = 64;
exports.RANKS = ['BJ', 'SJ', '3', '2', 'A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4'];
exports.RANK_COUNT = exports.RANKS.length;
exports.SUITS = [0, 1, 2, 3];
exports.SUIT_COUNT = 4;
exports.SUIT_SYMBOLS = { 0: '♠', 1: '♥', 2: '♦', 3: '♣' };
exports.DECK_COUNT = 6;
exports.CARDS_PER_DECK = 54;
exports.TOTAL_CARDS = exports.DECK_COUNT * exports.CARDS_PER_DECK;
/** 活牌（混牌）默认集合：大王、小王、3、2（规则 §5.3） */
exports.DEFAULT_WILD_RANKS = ['BJ', 'SJ', '3', '2'];
function isJokerRank(rank) {
    return rank === 'BJ' || rank === 'SJ';
}
function rankIndexOf(rank) {
    return exports.RANKS.indexOf(rank);
}
/** 牌力：数值越大越强（4 最小，大王最大）。 */
function rankStrength(rank) {
    return exports.RANK_COUNT - rankIndexOf(rank);
}
function rankIndexFromCard(cardId) {
    return Math.floor((cardId % exports.CARD_STRIDE) / exports.SUIT_COUNT);
}
function deckIndexOf(cardId) {
    return Math.floor(cardId / exports.CARD_STRIDE);
}
function suitOf(cardId) {
    return ((cardId % exports.CARD_STRIDE) % exports.SUIT_COUNT);
}
function rankOf(cardId) {
    return exports.RANKS[rankIndexFromCard(cardId)];
}
function cardIdOf(deckIndex, rankIndex, suitIndex) {
    return deckIndex * exports.CARD_STRIDE + rankIndex * exports.SUIT_COUNT + suitIndex;
}
function isWildCard(cardId, wildRanks = exports.DEFAULT_WILD_RANKS) {
    return wildRanks.includes(rankOf(cardId));
}
function formatCard(cardId) {
    const rank = rankOf(cardId);
    return isJokerRank(rank) ? rank : `${exports.SUIT_SYMBOLS[suitOf(cardId)]}${rank}`;
}
/** 构建 6 副牌（324 张）：每副 52 张普通牌 + 大小王各 1。 */
function buildDeck(decks = exports.DECK_COUNT) {
    const cards = [];
    for (let d = 0; d < decks; d += 1) {
        exports.RANKS.forEach((rank, rankIndex) => {
            if (isJokerRank(rank)) {
                cards.push(cardIdOf(d, rankIndex, 0));
            }
            else {
                for (let suit = 0; suit < exports.SUIT_COUNT; suit += 1)
                    cards.push(cardIdOf(d, rankIndex, suit));
            }
        });
    }
    return cards;
}
/** 按点数分组：组内按 cardId 升序，组间按牌力从弱到强。 */
function groupCardsByRank(cards) {
    const map = new Map();
    for (const card of cards) {
        const rank = rankOf(card);
        const list = map.get(rank);
        if (list)
            list.push(card);
        else
            map.set(rank, [card]);
    }
    return [...map.entries()]
        .map(([rank, group]) => ({ rank, cards: group.sort((a, b) => a - b) }))
        .sort((a, b) => rankStrength(a.rank) - rankStrength(b.rank));
}
/** 手牌排序：牌力从大到小（大王在前），同点数按 cardId 固定顺序，避免刷新跳动。 */
function sortHand(cards) {
    return [...cards].sort((a, b) => {
        const byRank = rankStrength(rankOf(b)) - rankStrength(rankOf(a));
        return byRank !== 0 ? byRank : a - b;
    });
}
//# sourceMappingURL=cards.js.map