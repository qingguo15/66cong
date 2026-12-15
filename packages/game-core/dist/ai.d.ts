import { type Combo } from './moves';
import type { RuleSet } from './rules';
import type { AiLevel, PlayerView } from './types';
/**
 * 规则型 AI（L1 + L2 简化）：只读 PlayerView，绝不接触他人手牌。
 * 决策完全基于 RuleSet.enumerateMoves，规则（含活牌容量）变化后自动跟随。
 */
export type AiDecision = {
    combo: Combo | null;
    cards: number[];
};
export declare function decideMove(view: PlayerView, ruleSet: RuleSet, level: AiLevel, rng?: () => number): AiDecision;
/** AI 思考延时，观感自然（0.5–1.4s），不阻塞 Actor。 */
export declare function aiThinkDelayMs(level: AiLevel, rng?: () => number): number;
//# sourceMappingURL=ai.d.ts.map