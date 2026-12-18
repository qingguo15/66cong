import type { AiLevel } from './types';

/**
 * AI 人设池（单机 / 联机共用）。
 *
 * 每个 AI 有独立的中文名字、头像（emoji）与默认难度；同一局内按名字去重，
 * 名字一旦落到座位上就固定下来，牌桌、座位条、记分、历史回放都读同一份座位数据。
 */
export type AiRosterEntry = {
  id: string;
  code: string;
  name: string;
  /** 头像：emoji 字形，客户端头像组件直接渲染 */
  emoji: string;
  /** 默认难度（联机开房选择的难度会覆盖到座位 aiLevel） */
  level: AiLevel;
  /** 头像底色序号 1~6，保证同局 AI 头像底色也不撞 */
  tone: number;
  persona: string;
};

export const AI_ROSTER: readonly AiRosterEntry[] = [
  // 入门
  {
    id: '11111111-1111-4111-8111-111111111102',
    code: 'qinghe',
    name: '青禾',
    emoji: '🌱',
    level: 'novice',
    tone: 1,
    persona: '新手，爱问「这手能出吗」，语气轻松。',
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    code: 'erya',
    name: '二丫',
    emoji: '🐰',
    level: 'novice',
    tone: 2,
    persona: '嘴快心直，出牌前爱念叨两句。',
  },
  {
    id: '11111111-1111-4111-8111-111111111105',
    code: 'xiwang',
    name: '喜旺',
    emoji: '🐶',
    level: 'novice',
    tone: 3,
    persona: '乐呵的陪练，输了也夸对手。',
  },
  {
    id: '11111111-1111-4111-8111-111111111106',
    code: 'chunni',
    name: '春妮',
    emoji: '🌸',
    level: 'novice',
    tone: 4,
    persona: '刚学会记牌，喜欢问队友要不要压。',
  },
  {
    id: '11111111-1111-4111-8111-111111111107',
    code: 'maisui',
    name: '麦穗',
    emoji: '🌾',
    level: 'novice',
    tone: 5,
    persona: '慢性子，出牌稳当但想得久。',
  },
  // 标准
  {
    id: '11111111-1111-4111-8111-111111111101',
    code: 'xiaoliu',
    name: '小六',
    emoji: '🦊',
    level: 'skilled',
    tone: 1,
    persona: '沉稳的东北牌搭子，话少，偶尔提醒队友别急。',
  },
  {
    id: '11111111-1111-4111-8111-111111111108',
    code: 'mancang',
    name: '满仓',
    emoji: '🐼',
    level: 'skilled',
    tone: 2,
    persona: '算账型选手，喜欢先走长组。',
  },
  {
    id: '11111111-1111-4111-8111-111111111109',
    code: 'laonian',
    name: '老蔫',
    emoji: '🐨',
    level: 'skilled',
    tone: 3,
    persona: '不声不响，关键手才吭声。',
  },
  {
    id: '11111111-1111-4111-8111-111111111110',
    code: 'shuanzi',
    name: '栓子',
    emoji: '🐯',
    level: 'skilled',
    tone: 4,
    persona: '冲劲足，爱抢牌权。',
  },
  {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'dazhuang',
    name: '大壮',
    emoji: '🐮',
    level: 'skilled',
    tone: 5,
    persona: '直来直去，压牌不犹豫。',
  },
  // 高手
  {
    id: '11111111-1111-4111-8111-111111111103',
    code: 'shitou',
    name: '石头',
    emoji: '🪨',
    level: 'master',
    tone: 1,
    persona: '老手，出牌快，偶尔点评残局。',
  },
  {
    id: '11111111-1111-4111-8111-111111111112',
    code: 'tiezhu',
    name: '铁柱',
    emoji: '🦁',
    level: 'master',
    tone: 2,
    persona: '记牌准，专挑对手快走完时拦。',
  },
  {
    id: '11111111-1111-4111-8111-111111111113',
    code: 'menguan',
    name: '闷罐',
    emoji: '🐻',
    level: 'master',
    tone: 3,
    persona: '惜字如金，牌路极稳。',
  },
  {
    id: '11111111-1111-4111-8111-111111111114',
    code: 'huajiao',
    name: '花椒',
    emoji: '🐵',
    level: 'master',
    tone: 4,
    persona: '嘴贫手狠，喜欢用小单张试探。',
  },
  {
    id: '11111111-1111-4111-8111-111111111115',
    code: 'yemao',
    name: '夜猫',
    emoji: '🦉',
    level: 'master',
    tone: 5,
    persona: '夜里最精神，残局算得清。',
  },
];

/** 按名字找人设（兼容历史上带「AI·」前缀的称呼）。 */
export function aiRosterOf(name: string | null | undefined): AiRosterEntry | null {
  if (!name) return null;
  const trimmed = name.trim();
  const plain = trimmed.replace(/^AI[·\-_\s]*/i, '');
  return AI_ROSTER.find((entry) => entry.name === trimmed || entry.name === plain) ?? null;
}

/** 名字对应的头像字形；不是 AI 人设名则返回 null。 */
export function aiAvatarOf(name: string | null | undefined): string | null {
  return aiRosterOf(name)?.emoji ?? null;
}

/**
 * 抽取 `count` 个互不重名的人设：优先取同难度，人数不够时用全池补齐。
 * rng 可注入，便于测试与复现。
 */
export function pickAiRoster(
  count: number,
  level: AiLevel | null = null,
  rng: () => number = Math.random,
): AiRosterEntry[] {
  const preferred = AI_ROSTER.filter((entry) => entry.level === level);
  const pool = preferred.length >= count ? preferred.slice() : AI_ROSTER.slice();
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = pool[i];
    pool[i] = pool[j];
    pool[j] = swap;
  }
  return pool.slice(0, Math.max(0, count));
}
