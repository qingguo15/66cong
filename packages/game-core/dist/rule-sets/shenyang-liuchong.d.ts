import { type DeepPartial, type RuleConfig, type RuleSet } from '../rules';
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
export declare function createShenyangLiuchongRuleSet(overrides?: DeepPartial<RuleConfig>): RuleSet;
/** 校验房间提交的规则配置是否可用（建/开局前后端一致）。 */
export declare function assertSupportedRuleConfig(config: RuleConfig): void;
//# sourceMappingURL=shenyang-liuchong.d.ts.map