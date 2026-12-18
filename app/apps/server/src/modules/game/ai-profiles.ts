import type { AiProfileDto } from '@6chong/protocol';
import { AI_ROSTER, type AiLevel } from '@6chong/game-core';

export type AiProfile = AiProfileDto & { level: AiLevel; persona: string };

/**
 * AI 人设（E5）：名字/头像来自 @6chong/game-core 的公共人设池，与单机共用。
 * 难度映射到 AI 决策强度；LLM 桌聊仅用 persona，不接触手牌。
 */
const DIFFICULTY: Record<AiLevel, AiProfileDto['difficulty']> = {
  novice: 'easy',
  skilled: 'normal',
  master: 'hard',
};

export const AI_PROFILES: AiProfile[] = AI_ROSTER.map((entry) => ({
  id: entry.id,
  code: entry.code,
  name: entry.name,
  difficulty: DIFFICULTY[entry.level],
  level: entry.level,
  avatarUrl: null,
  persona: entry.persona,
}));

export function aiProfileById(id: string | null | undefined): AiProfile | null {
  if (!id) return null;
  return AI_PROFILES.find((profile) => profile.id === id) ?? null;
}

/** 取一个未被本局占用的 AI 人设，保证同桌不重名。 */
export function aiProfileByLevel(level: AiLevel, usedIds: string[] = []): AiProfile {
  const preferred = AI_PROFILES.filter((profile) => profile.level === level);
  const unusedPreferred = preferred.find((profile) => !usedIds.includes(profile.id));
  if (unusedPreferred) return unusedPreferred;
  const unusedAny = AI_PROFILES.find((profile) => !usedIds.includes(profile.id));
  return unusedAny ?? preferred[0] ?? AI_PROFILES[0];
}

export function toAiProfileDto(profile: AiProfile): AiProfileDto {
  return {
    id: profile.id,
    code: profile.code,
    name: profile.name,
    difficulty: profile.difficulty,
    avatarUrl: profile.avatarUrl,
  };
}
