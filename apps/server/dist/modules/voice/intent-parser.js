"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseVoiceIntent = parseVoiceIntent;
const game_core_1 = require("@6chong/game-core");
/**
 * 确定性语法优先的意图解析（02 文档 §6）。
 * 语音只是输入法：解析结果仍要经过与 UI 相同的服务端校验。
 * TODO(E6)：接入 LLM function calling 兜底（超时 800ms），当前只做词表与正则。
 */
const RANK_ALIASES = {
    四: '4',
    五: '5',
    六: '6',
    七: '7',
    八: '8',
    九: '9',
    十: '10',
    J: 'J',
    Q: 'Q',
    K: 'K',
    A: 'A',
    尖: 'A',
    二: '2',
    三: '3',
    小王: 'SJ',
    大王: 'BJ',
};
function parseVoiceIntent(text, hand = []) {
    const raw = text.trim();
    if (!raw)
        return { intent: { type: 'UNKNOWN', text: raw }, confidence: 0 };
    const normalized = raw.replace(/\s+/g, '').toUpperCase();
    if (/^(过|不要|要不起|不出|PASS)$/.test(normalized)) {
        return { intent: { type: 'PASS' }, confidence: 0.98 };
    }
    if (/提示|推荐/.test(normalized))
        return { intent: { type: 'HINT' }, confidence: 0.95 };
    if (/^准备/.test(normalized))
        return { intent: { type: 'READY' }, confidence: 0.9 };
    if (/^开始/.test(normalized))
        return { intent: { type: 'START' }, confidence: 0.9 };
    if (/切歌|换歌|换音乐|下一首/.test(normalized)) {
        return { intent: { type: 'CHANGE_BGM' }, confidence: 0.9 };
    }
    const sit = normalized.match(/^(?:坐|去|换到?)(\d)号?(?:位|座位)?$/);
    if (sit) {
        const seatNo = Number(sit[1]) - 1;
        if (seatNo >= 0 && seatNo <= 5)
            return { intent: { type: 'SIT', seatNo }, confidence: 0.9 };
    }
    const play = normalized.match(/^(?:出|打)(?:一?对|一?张|个)?(.+?)(?:吧)?$/);
    if (play) {
        const token = play[1];
        const rank = resolveRank(token);
        if (rank) {
            const isPair = /对/.test(normalized);
            const cards = hand.filter((card) => (0, game_core_1.rankOf)(card) === rank).slice(0, isPair ? 2 : 1);
            if (cards.length > 0) {
                return { intent: { type: 'PLAY_CARDS', cards }, confidence: 0.82 };
            }
        }
    }
    return { intent: { type: 'CHAT', text: raw }, confidence: 0.7 };
}
function resolveRank(token) {
    const upper = token.toUpperCase();
    if (/^10$/.test(upper))
        return '10';
    if (RANK_ALIASES[upper])
        return RANK_ALIASES[upper];
    if (/^[4-9]$/.test(upper))
        return upper;
    if (/^[JQKA2]$/.test(upper))
        return upper;
    return null;
}
//# sourceMappingURL=intent-parser.js.map