import { describe, expect, it } from 'vitest';
import { AI_ROSTER, aiAvatarOf, aiRosterOf, pickAiRoster } from '../src';

describe('AI 人设池', () => {
  it('名字、头像、id 全池不重复', () => {
    expect(AI_ROSTER.length).toBeGreaterThanOrEqual(15);
    expect(new Set(AI_ROSTER.map((entry) => entry.name)).size).toBe(AI_ROSTER.length);
    expect(new Set(AI_ROSTER.map((entry) => entry.emoji)).size).toBe(AI_ROSTER.length);
    expect(new Set(AI_ROSTER.map((entry) => entry.id)).size).toBe(AI_ROSTER.length);
    expect(new Set(AI_ROSTER.map((entry) => entry.code)).size).toBe(AI_ROSTER.length);
  });

  it('每局抽 5 个 AI 不重名，且同难度优先', () => {
    for (const level of ['novice', 'skilled', 'master'] as const) {
      for (const seed of [1, 7, 42]) {
        let state = seed;
        const rng = () => {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
          return state / 4294967296;
        };
        const picked = pickAiRoster(5, level, rng);
        expect(picked).toHaveLength(5);
        expect(new Set(picked.map((entry) => entry.name)).size).toBe(5);
        expect(picked.every((entry) => entry.level === level)).toBe(true);
      }
    }
  });

  it('头像按名字查找，兼容旧「AI·」前缀', () => {
    expect(aiAvatarOf('小六')).toBe('🦊');
    expect(aiAvatarOf('AI·小六')).toBe('🦊');
    expect(aiRosterOf('石头')?.emoji).toBe('🪨');
    expect(aiAvatarOf('我')).toBeNull();
  });
});
