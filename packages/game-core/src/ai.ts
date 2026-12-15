import { rankStrength } from './cards';
import { pickCardsForCombo, type Combo } from './moves';
import type { RuleSet } from './rules';
import type { AiLevel, PlayerView } from './types';

/**
 * 规则型 AI（L1 + L2 简化）：只读 PlayerView，绝不接触他人手牌。
 * 决策完全基于 RuleSet.enumerateMoves，规则（含活牌容量）变化后自动跟随。
 */

export type AiDecision = { combo: Combo | null; cards: number[] };

export function decideMove(
  view: PlayerView,
  ruleSet: RuleSet,
  level: AiLevel,
  rng: () => number = Math.random,
): AiDecision {
  const wildRanks = ruleSet.config.ranks.wildRanks;
  const moves = ruleSet
    .enumerateMoves(view)
    .slice()
    .sort((a, b) => rankStrength(a.rank) - rankStrength(b.rank) || a.count - b.count);

  if (moves.length === 0) return { combo: null, cards: [] };

  const following = view.leadCombo !== null;
  let chosen: Combo | undefined;

  if (level === 'novice') {
    const pool = moves.slice(0, Math.min(3, moves.length));
    chosen = pool[Math.floor(rng() * pool.length) % pool.length];
  } else if (level === 'skilled') {
    chosen = moves[0];
  } else if (!following) {
    // master 领出：优先甩多张的弱牌（尽早减手）
    const dump = moves
      .filter((move) => move.count > 1 && rankStrength(move.rank) < rankStrength('A'))
      .sort((a, b) => b.count - a.count || rankStrength(a.rank) - rankStrength(b.rank))[0];
    chosen = dump ?? moves[0];
  } else {
    chosen = moves[0];
  }

  if (!chosen) return { combo: null, cards: [] };
  const cards = pickCardsForCombo(view.hand, chosen, wildRanks);
  if (cards.length !== chosen.count) {
    const fallback = ruleSet.hint(view)[0];
    return fallback ? { combo: fallback.combo, cards: fallback.cards } : { combo: null, cards: [] };
  }
  return { combo: chosen, cards };
}

/** AI 思考延时，观感自然（0.5–1.4s），不阻塞 Actor。 */
export function aiThinkDelayMs(level: AiLevel, rng: () => number = Math.random): number {
  const base: Record<AiLevel, number> = { novice: 900, skilled: 750, master: 600 };
  return base[level] + Math.floor(rng() * 500);
}
