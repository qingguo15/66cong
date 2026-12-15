import { decodeCard, sortCardsByRank } from '../../shared/card/decode';

export type HandGroup = {
  /** 折叠键：点数文案（大王/小王各自独立） */
  key: string;
  /** 该点数下的所有牌，顺序沿用展示排序 */
  cards: number[];
};

/** 按点数折叠手牌：同点数归为一组，大小王各自成组。 */
export function groupHand(cards: number[]): HandGroup[] {
  const groups = new Map<string, HandGroup>();
  for (const cardId of sortCardsByRank(cards)) {
    const key = decodeCard(cardId).rankText;
    const existing = groups.get(key);
    if (existing) {
      existing.cards.push(cardId);
      continue;
    }
    groups.set(key, { key, cards: [cardId] });
  }
  return [...groups.values()];
}
