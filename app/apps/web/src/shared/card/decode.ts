/**
 * 牌面解码：仅用于展示（rank/suit 文案、排序）。
 * rankIndex 0..14 = ['BJ','SJ','3','2','A','K','Q','J','10','9','8','7','6','5','4']（0 最大）。
 * 活牌（王/3/2 向下顶替）的有效点数由服务端换算，前端不做任何规则判断。
 */

export const RANK_LABELS = [
  'BJ',
  'SJ',
  '3',
  '2',
  'A',
  'K',
  'Q',
  'J',
  '10',
  '9',
  '8',
  '7',
  '6',
  '5',
  '4',
] as const;

export const SUIT_SYMBOLS = ['♠', '♥', '♦', '♣'] as const;

export type DecodedCard = {
  id: number;
  deckIndex: number;
  rankIndex: number;
  suitIndex: number;
  /** 协议 rank 字符串（'BJ'/'SJ'/'3'...） */
  rank: string;
  /** 展示文案（大王/小王/3） */
  rankText: string;
  suit: string;
  /** 王：无花色 */
  isJoker: boolean;
  isRed: boolean;
  /** 无障碍/调试用的可读标签 */
  label: string;
};

const RANK_SIZE = 4;

/** 展示映射：只换文案，不改协议值 */
export function displayRank(rank: string): string {
  if (rank === 'BJ') return '大王';
  if (rank === 'SJ') return '小王';
  return rank;
}

export function decodeCard(id: number): DecodedCard {
  const safeId = Number.isFinite(id) && id >= 0 ? Math.floor(id) : 0;
  const deckIndex = Math.floor(safeId / 64);
  const rest = safeId % 64;
  const rankIndex = Math.floor(rest / RANK_SIZE);
  const suitIndex = rest % RANK_SIZE;
  const rank = RANK_LABELS[rankIndex] ?? RANK_LABELS[0];
  const isJoker = rankIndex <= 1;
  const suit = isJoker ? '' : SUIT_SYMBOLS[suitIndex] ?? SUIT_SYMBOLS[0];
  const isRed = !isJoker && (suitIndex === 1 || suitIndex === 2);
  const rankText = displayRank(rank);

  return {
    id: safeId,
    deckIndex,
    rankIndex,
    suitIndex,
    rank,
    rankText,
    suit,
    isJoker,
    isRed,
    label: isJoker ? rankText : `${suit}${rank}`,
  };
}

/** 展示顺序：大牌在前（rankIndex 0 最大，仅用于排版） */
export function sortCardsByRank(ids: number[]): number[] {
  return [...ids].sort((a, b) => {
    const ca = decodeCard(a);
    const cb = decodeCard(b);
    if (ca.rankIndex !== cb.rankIndex) return ca.rankIndex - cb.rankIndex;
    if (ca.suitIndex !== cb.suitIndex) return ca.suitIndex - cb.suitIndex;
    return ca.deckIndex - cb.deckIndex;
  });
}

export type ComboLike = { rank: string; count: number };

/** 统一文案：只展示「N 张 X」，不解释牌型 */
export function formatCombo(combo: ComboLike | null | undefined): string {
  if (!combo || combo.count <= 0) return '—';
  return `${combo.count} 张 ${displayRank(combo.rank)}`;
}

export function formatComboInline(combo: ComboLike | null | undefined): string {
  if (!combo || combo.count <= 0) return '—';
  return `${combo.count}张${displayRank(combo.rank)}`;
}
