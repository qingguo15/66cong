import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import PlayingCard from './PlayingCard';
import { groupHand } from './hand-groups';

type HandFanProps = {
  cards: number[];
  selected: number[];
  /** 当前展开逐张选牌的点数分组键 */
  openGroup?: string | null;
  disabled?: boolean;
  onToggle: (cardId: number) => void;
  onOpenGroup: (key: string | null) => void;
};

type Vars = CSSProperties & Record<string, string | number>;

/**
 * 手牌按点数折叠：同点数只占一张，角标显示张数。
 * 默认单行紧凑排布（桌面按可用宽度自动压紧，移动端按组数压紧）；
 * 点开某组后逐张展示，可单张点选，整行支持横向滑动。
 */
export default function HandFan({
  cards,
  selected,
  openGroup = null,
  disabled = false,
  onToggle,
  onOpenGroup,
}: HandFanProps) {
  const groups = useMemo(() => groupHand(cards), [cards]);
  const visible = groups.reduce(
    (sum, group) => sum + (group.key === openGroup ? group.cards.length : 1),
    0,
  );
  const step =
    visible > 1
      ? `calc((100% - var(--card-w, 48px)) / ${visible - 1} - var(--card-w, 48px))`
      : '0px';
  let order = 0;

  return (
    <div
      className={`hand single${openGroup ? ' picking' : ''}`}
      style={{ '--step': step } as Vars}
      data-count={visible}
      data-cards={cards.length}
    >
      {groups.map((group) => {
        const picked = group.cards.filter((cardId) => selected.includes(cardId)).length;
        if (group.key === openGroup) {
          return group.cards.map((cardId) => (
            <PlayingCard
              key={cardId}
              cardId={cardId}
              selected={selected.includes(cardId)}
              disabled={disabled}
              style={{
                zIndex: selected.includes(cardId) ? 600 : ++order,
                '--rot': '0deg',
              } as Vars}
              onClick={() => onToggle(cardId)}
            />
          ));
        }
        const total = group.cards.length;
        const badge =
          total > 1 ? (picked > 0 && picked < total ? `${picked}/${total}` : `×${total}`) : undefined;
        return (
          <PlayingCard
            key={group.key}
            cardId={group.cards[0]}
            selected={picked > 0}
            disabled={disabled}
            badge={badge}
            badgeOn={picked > 0}
            style={{ zIndex: picked > 0 ? 600 : ++order, '--rot': '0deg' } as Vars}
            onClick={() => {
              if (total > 1) onOpenGroup(group.key);
              else onToggle(group.cards[0]);
            }}
          />
        );
      })}
      {cards.length === 0 ? <div className="hand-empty">等待发牌…</div> : null}
    </div>
  );
}
