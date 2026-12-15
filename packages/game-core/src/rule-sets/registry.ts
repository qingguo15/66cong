import {
  DEFAULT_RULE_ID,
  DEFAULT_RULE_VERSION,
  type DeepPartial,
  type RuleConfig,
  type RuleSet,
} from '../rules';
import { createShenyangLiuchongRuleSet } from './shenyang-liuchong';

type RuleFactory = (overrides: DeepPartial<RuleConfig>) => RuleSet;

/**
 * 规则注册表：`id@version` → 工厂。
 * 规则文档到位后新增版本实现并在此注册；旧版本必须保留以便历史对局重放。
 */
const registry = new Map<string, RuleFactory>();

function key(id: string, version: string): string {
  return `${id}@${version}`;
}

export function registerRuleSet(id: string, version: string, factory: RuleFactory): void {
  registry.set(key(id, version), factory);
}

registerRuleSet(DEFAULT_RULE_ID, DEFAULT_RULE_VERSION, createShenyangLiuchongRuleSet);

export function hasRuleSet(id: string, version: string): boolean {
  return registry.has(key(id, version));
}

export function createRuleSet(
  id: string = DEFAULT_RULE_ID,
  version: string = DEFAULT_RULE_VERSION,
  overrides: DeepPartial<RuleConfig> = {},
): RuleSet {
  const factory = registry.get(key(id, version));
  if (!factory) {
    throw new Error(`RULE_VERSION_MISMATCH: ${id}@${version}`);
  }
  return factory(overrides);
}

export function listRuleSets(): Array<{ id: string; version: string }> {
  return [...registry.keys()].map((k) => {
    const [id, version] = k.split('@');
    return { id, version };
  });
}
