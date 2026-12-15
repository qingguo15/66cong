"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requiresConfirm = requiresConfirm;
/** 需要二次确认的意图：影响牌局且识别可能出错。 */
function requiresConfirm(intent, confidence) {
    if (intent.type === 'PLAY_CARDS')
        return true;
    if (intent.type === 'SIT' || intent.type === 'START')
        return confidence < 0.85;
    return confidence < 0.6;
}
//# sourceMappingURL=intent.js.map