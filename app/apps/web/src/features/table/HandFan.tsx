import type { CSSProperties } from 'react';
import { sortCardsByRank } from '../../shared/card/decode';
import PlayingCard from './PlayingCard';

type HandFanProps = {
  cards: number[];
  selected: number[];
  disabled?: boolean;
  onToggle: (cardId: number) => void;
};

type Vars = CSSProperties & Record<string, string | number>;

/** dense 模式卡片宽度：移动端 34px，桌面端由 CSS 变量 --dense-w 放大 */
const DENSE_CARD_WIDTH = 34;

export default function HandFan({ cards, selected, disabled = false, onToggle }: HandFanProps) {
  const sorted = sortCardsByRank(cards);
  const total = sorted.length;
  const dense = total > 18;

  // 54 张手牌单行放不下：按张数折成 2~3 行，按可用宽度自动计算重叠步长
  const rows: number[][] = [];
  const rowCount = total > 40 ? 3 : total > 20 ? 2 : 1;
  const perRow = Math.ceil(total / rowCount);
  for (let i = 0; i < rowCount; i += 1) {
    rows.push(sorted.slice(i * perRow, (i + 1) * perRow));
  }

  return (
    <div className={`hand${dense ? ' dense' : ''}`}>
      {rows.map((row, rowIndex) => {
        // 用 CSS 变量 --dense-w 参与计算，桌面端放大卡片时仍能按容器宽度均分重叠
        const step =
          row.length > 1
            ? `calc((100% - var(--dense-w, ${DENSE_CARD_WIDTH}px)) / ${row.length - 1} - var(--dense-w, ${DENSE_CARD_WIDTH}px))`
            : '0px';
        const rowVars: Vars = { '--step': step };
        return (
          <div key={rowIndex} className="hand-row" style={rowVars}>
            {row.map((cardId, index) => {
              const rotation = (index - (row.length - 1) / 2) * (dense ? 0.9 : 2.6);
              const style: Vars = { '--rot': `${rotation}deg` };
              return (
                <PlayingCard
                  key={cardId}
                  cardId={cardId}
                  selected={selected.includes(cardId)}
                  disabled={disabled}
                  style={style}
                  onClick={() => onToggle(cardId)}
                />
              );
            })}
          </div>
        );
      })}
      {total === 0 ? <div className="hand-empty">等待发牌…</div> : null}
    </div>
  );
}
