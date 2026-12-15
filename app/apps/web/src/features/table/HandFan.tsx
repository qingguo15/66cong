import type { CSSProperties } from 'react';
import { sortCardsByRank } from '../../shared/card/decode';
import PlayingCard from './PlayingCard';

type HandFanProps = {
  cards: number[];
  selected: number[];
  disabled?: boolean;
  expanded?: boolean;
  onToggle: (cardId: number) => void;
};

type Vars = CSSProperties & Record<string, string | number>;

/**
 * 手牌紧凑叠放：单行、按张数自动压紧。
 * 54 张时在桌面端刚好铺满一屏；移动端与“展开”状态横向滑动查看。
 */
export default function HandFan({
  cards,
  selected,
  disabled = false,
  expanded = false,
  onToggle,
}: HandFanProps) {
  const sorted = sortCardsByRank(cards);
  const total = sorted.length;
  // 用 CSS 变量 --card-w 计算重叠步长；展开时由 CSS 覆盖为固定步长
  const step =
    total > 1
      ? `calc((100% - var(--card-w, 48px)) / ${total - 1} - var(--card-w, 48px))`
      : '0px';

  return (
    <div
      className={`hand single${expanded ? ' expanded' : ''}`}
      style={{ '--step': step } as Vars}
      data-count={total}
    >
      {sorted.map((cardId, index) => (
        <PlayingCard
          key={cardId}
          cardId={cardId}
          selected={selected.includes(cardId)}
          disabled={disabled}
          style={{ zIndex: index + 1, '--rot': '0deg' } as Vars}
          onClick={() => onToggle(cardId)}
        />
      ))}
      {total === 0 ? <div className="hand-empty">等待发牌…</div> : null}
    </div>
  );
}
