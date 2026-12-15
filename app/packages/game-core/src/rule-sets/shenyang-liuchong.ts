import { rankStrength, type CardId } from '../cards';
import {
  canBeat,
  checkSet,
  compareCombos,
  effectiveRank,
  enumerateMoves,
  pickCardsForCombo,
  type Combo,
} from '../moves';
import {
  createDefaultRuleConfig,
  type DeepPartial,
  type PlayValidation,
  type RuleConfig,
  type RuleSet,
} from '../rules';
import { scoreRound } from '../scoring';
import type { PlayerView } from '../types';

/**
 * 沈阳六冲规则包 v1.0.0（依据《沈阳六冲规则说明》）。
 *
 * 已确认：6 人 3v3 隔位同队、6 副牌每人 54 张、牌序、唯一牌型（同点数 1~24 张）、
 * 活牌 min 规则、接风、一队 3 人出完结束。
 * 待用户确认的三项（默认值按文档推荐）：
 *   - score.mode = dao_table（备选 catch_count）
 *   - tribute.enabled = false（备选 true，但未实现进贡阶段，开启会被校验拒绝）
 *   - turn.firstLead = marked_card（亮 3）
 */
export function createShenyangLiuchongRuleSet(overrides: DeepPartial<RuleConfig> = {}): RuleSet {
  const config = createDefaultRuleConfig(overrides);
  const wildRanks = config.ranks.wildRanks;
  const maxCards = config.pattern.maxCards;
  const minCards = config.pattern.minCards;

  const seatTeam = (seatNo: number): 'A' | 'B' => {
    const mapped = config.table.seatTeam[String(seatNo)];
    if (mapped) return mapped;
    return seatNo % 2 === 0 ? 'A' : 'B';
  };

  const movesOf = (view: PlayerView): Combo[] =>
    enumerateMoves(view.hand, view.leadCombo, wildRanks, maxCards);

  const validatePlay = (view: PlayerView, play: { cards: CardId[] }): PlayValidation => {
    const owned = new Set(view.hand);
    if (play.cards.length === 0) {
      return { ok: false, code: 'ILLEGAL_MOVE', reason: '请选择要出的牌' };
    }
    if (!play.cards.every((card) => owned.has(card))) {
      return { ok: false, code: 'CARDS_NOT_OWNED', reason: '手牌中没有这些牌' };
    }
    const checked = checkSet(play.cards, { wildRanks, maxCards, minCards });
    if (!checked.ok) return { ok: false, code: checked.code, reason: checked.reason };

    const combo: Combo = { rank: checked.rank, count: checked.count };
    const lead = view.leadCombo;
    if (lead) {
      if (combo.count !== lead.count) {
        return {
          ok: false,
          code: 'ILLEGAL_MOVE',
          reason: `必须出 ${lead.count} 张（可含活牌），当前选了 ${combo.count} 张`,
        };
      }
      if (!canBeat(combo, lead)) {
        return {
          ok: false,
          code: 'ILLEGAL_MOVE',
          reason: `有效点数 ${combo.rank} 压不过 ${lead.rank}`,
        };
      }
    }
    return { ok: true, combo };
  };

  return {
    id: 'shenyang-liuchong',
    version: config.version,
    config,
    seatTeam,
    effectiveRank,

    validatePlay,

    compare(a, b) {
      return compareCombos(a, b);
    },

    enumerateMoves: movesOf,

    hint(view) {
      return movesOf(view)
        .sort((a, b) => a.count - b.count || rankStrength(a.rank) - rankStrength(b.rank))
        .slice(0, 3)
        .map((combo) => ({ combo, cards: pickCardsForCombo(view.hand, combo, wildRanks) }))
        .filter((item) => item.cards.length === item.combo.count);
    },

    autoAction(view) {
      // 领出必须出牌：出最小单张（§6.7 firstLeadTimeoutPolicy = play_lowest_single）
      if (view.leadCombo !== null && config.turn.autoPassOnTimeout) {
        return { action: 'pass' };
      }
      const singles = movesOf(view).filter((move) => move.count === 1);
      const move = singles[0] ?? movesOf(view)[0];
      if (!move) return { action: 'pass' };
      return { action: 'play', cards: pickCardsForCombo(view.hand, move, wildRanks) };
    },

    scoreRound(input) {
      return scoreRound({
        ruleVersion: input.ruleVersion,
        teams: input.teams,
        finishOrder: input.finishOrder,
        seats: input.seats,
        playerCount: input.playerCount,
        config: { ...config.score, baseScore: input.config.baseScore },
      });
    },
  };
}

/** 校验房间提交的规则配置是否可用（建/开局前后端一致）。 */
export function assertSupportedRuleConfig(config: RuleConfig): void {
  if (config.tribute.enabled) {
    throw new Error('TRIBUTE_NOT_IMPLEMENTED: 进贡阶段尚未实现，请关闭 tribute.enabled');
  }
}
