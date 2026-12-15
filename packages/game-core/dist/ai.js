"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.decideMove = decideMove;
exports.aiThinkDelayMs = aiThinkDelayMs;
const cards_1 = require("./cards");
const moves_1 = require("./moves");
function decideMove(view, ruleSet, level, rng = Math.random) {
    const wildRanks = ruleSet.config.ranks.wildRanks;
    const moves = ruleSet
        .enumerateMoves(view)
        .slice()
        .sort((a, b) => (0, cards_1.rankStrength)(a.rank) - (0, cards_1.rankStrength)(b.rank) || a.count - b.count);
    if (moves.length === 0)
        return { combo: null, cards: [] };
    const following = view.leadCombo !== null;
    let chosen;
    if (level === 'novice') {
        const pool = moves.slice(0, Math.min(3, moves.length));
        chosen = pool[Math.floor(rng() * pool.length) % pool.length];
    }
    else if (level === 'skilled') {
        chosen = moves[0];
    }
    else if (!following) {
        // master 领出：优先甩多张的弱牌（尽早减手）
        const dump = moves
            .filter((move) => move.count > 1 && (0, cards_1.rankStrength)(move.rank) < (0, cards_1.rankStrength)('A'))
            .sort((a, b) => b.count - a.count || (0, cards_1.rankStrength)(a.rank) - (0, cards_1.rankStrength)(b.rank))[0];
        chosen = dump ?? moves[0];
    }
    else {
        chosen = moves[0];
    }
    if (!chosen)
        return { combo: null, cards: [] };
    const cards = (0, moves_1.pickCardsForCombo)(view.hand, chosen, wildRanks);
    if (cards.length !== chosen.count) {
        const fallback = ruleSet.hint(view)[0];
        return fallback ? { combo: fallback.combo, cards: fallback.cards } : { combo: null, cards: [] };
    }
    return { combo: chosen, cards };
}
/** AI 思考延时，观感自然（0.5–1.4s），不阻塞 Actor。 */
function aiThinkDelayMs(level, rng = Math.random) {
    const base = { novice: 900, skilled: 750, master: 600 };
    return base[level] + Math.floor(rng() * 500);
}
//# sourceMappingURL=ai.js.map