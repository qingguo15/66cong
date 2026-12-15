import { type DeepPartial, type RuleConfig, type RuleSet } from '../rules';
type RuleFactory = (overrides: DeepPartial<RuleConfig>) => RuleSet;
export declare function registerRuleSet(id: string, version: string, factory: RuleFactory): void;
export declare function hasRuleSet(id: string, version: string): boolean;
export declare function createRuleSet(id?: string, version?: string, overrides?: DeepPartial<RuleConfig>): RuleSet;
export declare function listRuleSets(): Array<{
    id: string;
    version: string;
}>;
export {};
//# sourceMappingURL=registry.d.ts.map