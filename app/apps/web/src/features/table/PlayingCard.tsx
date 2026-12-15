import type { CSSProperties } from 'react';
import { decodeCard, displayRank } from '../../shared/card/decode';

type PlayingCardProps = {
  cardId?: number;
  rank?: string;
  suit?: string;
  back?: boolean;
  selected?: boolean;
  disabled?: boolean;
  /** 角标（折叠手牌的张数/已选数） */
  badge?: string;
  badgeOn?: boolean;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
};

export default function PlayingCard({
  cardId,
  rank,
  suit,
  back = false,
  selected = false,
  disabled = false,
  badge,
  badgeOn = false,
  className,
  style,
  onClick,
}: PlayingCardProps) {
  if (back) {
    return <div className={`card card-back${className ? ` ${className}` : ''}`} style={style} />;
  }

  const decoded = typeof cardId === 'number' ? decodeCard(cardId) : null;
  const rankLabel = decoded ? decoded.rankText : displayRank(rank ?? '?');
  const suitLabel = decoded?.suit ?? suit ?? '';
  const red = decoded ? decoded.isRed : suitLabel === '♥' || suitLabel === '♦';
  const classes = [
    'card',
    red ? 'red' : '',
    decoded?.isJoker ? 'joker' : '',
    selected ? 'sel' : '',
    disabled ? 'dis' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={classes}
      style={style}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <span className="r">{rankLabel}</span>
      {suitLabel ? <span className="s">{suitLabel}</span> : null}
      <span className="big">{suitLabel || (decoded?.isJoker ? '王' : '')}</span>
      {badge ? <span className={`card-badge${badgeOn ? ' on' : ''}`}>{badge}</span> : null}
    </div>
  );
}
