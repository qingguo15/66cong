"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerRuleSet = registerRuleSet;
exports.hasRuleSet = hasRuleSet;
exports.createRuleSet = createRuleSet;
exports.listRuleSets = listRuleSets;
const rules_1 = require("../rules");
const shenyang_liuchong_1 = require("./shenyang-liuchong");
/**
 * 规则注册表：`id@version` → 工厂。
 * 规则文档到位后新增版本实现并在此注册；旧版本必须保留以便历史对局重放。
 */
const registry = new Map();
function key(id, version) {
    return `${id}@${version}`;
}
function registerRuleSet(id, version, factory) {
    registry.set(key(id, version), factory);
}
registerRuleSet(rules_1.DEFAULT_RULE_ID, rules_1.DEFAULT_RULE_VERSION, shenyang_liuchong_1.createShenyangLiuchongRuleSet);
function hasRuleSet(id, version) {
    return registry.has(key(id, version));
}
function createRuleSet(id = rules_1.DEFAULT_RULE_ID, version = rules_1.DEFAULT_RULE_VERSION, overrides = {}) {
    const factory = registry.get(key(id, version));
    if (!factory) {
        throw new Error(`RULE_VERSION_MISMATCH: ${id}@${version}`);
    }
    return factory(overrides);
}
function listRuleSets() {
    return [...registry.keys()].map((k) => {
        const [id, version] = k.split('@');
        return { id, version };
    });
}
//# sourceMappingURL=registry.js.map