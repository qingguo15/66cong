"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AI_PROFILES = void 0;
exports.aiProfileById = aiProfileById;
exports.aiProfileByLevel = aiProfileByLevel;
exports.toAiProfileDto = toAiProfileDto;
/** AI 人设（E5）。难度映射到 AI 决策强度；LLM 桌聊仅用 persona，不接触手牌。 */
exports.AI_PROFILES = [
    {
        id: '11111111-1111-4111-8111-111111111101',
        code: 'xiaoliu',
        name: 'AI·小六',
        difficulty: 'normal',
        level: 'skilled',
        avatarUrl: null,
        persona: '沉稳的东北牌搭子，话少，偶尔提醒队友别急。',
    },
    {
        id: '11111111-1111-4111-8111-111111111102',
        code: 'qinghe',
        name: 'AI·青禾',
        difficulty: 'easy',
        level: 'novice',
        avatarUrl: null,
        persona: '新手，喜欢问“这手能出吗”，语气轻松。',
    },
    {
        id: '11111111-1111-4111-8111-111111111103',
        code: 'shitou',
        name: 'AI·石头',
        difficulty: 'hard',
        level: 'master',
        avatarUrl: null,
        persona: '老手，出牌快，偶尔点评残局。',
    },
];
function aiProfileById(id) {
    if (!id)
        return null;
    return exports.AI_PROFILES.find((profile) => profile.id === id) ?? null;
}
function aiProfileByLevel(level, usedIds = []) {
    const preferred = exports.AI_PROFILES.filter((p) => p.level === level);
    const pool = preferred.length > 0 ? preferred : exports.AI_PROFILES;
    return pool.find((p) => !usedIds.includes(p.id)) ?? pool[0];
}
function toAiProfileDto(profile) {
    return {
        id: profile.id,
        code: profile.code,
        name: profile.name,
        difficulty: profile.difficulty,
        avatarUrl: profile.avatarUrl,
    };
}
//# sourceMappingURL=ai-profiles.js.map