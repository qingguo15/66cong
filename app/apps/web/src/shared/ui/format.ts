/** 展示层格式化：只做文案与配色，不参与任何规则/算分。 */

import { aiAvatarOf } from '@6chong/game-core';

export function formatScore(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0';
  return value > 0 ? `+${value}` : String(value);
}

const PALETTE: Array<[string, string]> = [
  ['var(--avatar-1-a)', 'var(--avatar-1-b)'],
  ['var(--avatar-2-a)', 'var(--avatar-2-b)'],
  ['var(--avatar-3-a)', 'var(--avatar-3-b)'],
  ['var(--avatar-4-a)', 'var(--avatar-4-b)'],
  ['var(--avatar-5-a)', 'var(--avatar-5-b)'],
  ['var(--avatar-6-a)', 'var(--avatar-6-b)'],
];

export function avatarColors(seed: string): { c1: string; c2: string } {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 9973;
  }
  const [c1, c2] = PALETTE[hash % PALETTE.length];
  return { c1, c2 };
}

/** 头像字形：AI 人设名用专属头像，其他人用首字。 */
export function avatarGlyph(name: string): string {
  return aiAvatarOf(name) ?? initialsOf(name);
}

export function initialsOf(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const plain = trimmed.replace(/^AI[·\-_\s]*/i, '');
  return (plain || trimmed).slice(0, 1).toUpperCase();
}

const AI_LEVEL_LABELS: Record<string, string> = {
  novice: '入门',
  skilled: '标准',
  master: '高手',
};

/** AI 难度中文名：入门 / 标准 / 高手 */
export function formatAiLevel(level: string | null | undefined): string {
  if (!level) return AI_LEVEL_LABELS.skilled;
  return AI_LEVEL_LABELS[level] ?? level;
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  if (sameDay) return `今天 ${time}`;
  return `${date.getMonth() + 1}/${date.getDate()} ${time}`;
}

export function shortHex(hex: string | null | undefined, length = 10): string {
  if (!hex) return '—';
  return hex.length > length ? `${hex.slice(0, length)}…` : hex;
}
