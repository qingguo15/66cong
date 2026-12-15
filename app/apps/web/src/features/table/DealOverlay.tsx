import type { CSSProperties } from 'react';
import { decodeCard } from '../../shared/card/decode';
import type { DealInfo } from '../../shared/store/game-store';

type DealOverlayProps = {
  deal: DealInfo | null;
  roundNo: number;
  onSkip: () => void;
};

type Vars = CSSProperties & Record<string, string | number>;

const TARGETS: Array<[number, number]> = [
  [-120, -190],
  [0, -205],
  [118, -185],
  [0, 165],
  [-96, 60],
  [96, 60],
];

export default function DealOverlay({ deal, roundNo, onSkip }: DealOverlayProps) {
  const open = deal !== null;
  const cardsTotal = deal ? deal.handCounts.reduce((sum, count) => sum + count, 0) : 0;

  return (
    <div className={`deal-overlay${open ? ' show' : ''}`} aria-hidden={!open}>
      <div className="deal-center">
        <div className="deal-deck">
          <i />
          <i />
          <i />
        </div>
        <div className="deal-title">正在发牌</div>
        <div className="deal-progress">
          第 {roundNo} 轮 · {cardsTotal > 0 ? cardsTotal : '—'} 张
        </div>
        {deal?.markedCard ? (
          <div className="deal-marked">
            亮 {decodeCard(deal.markedCard.cardId).rankText} · 首出 · {deal.markedCard.seat + 1} 号位
            （待确认）
          </div>
        ) : null}
        <div className="deal-tip">AI 荷官按座位顺序逐张发牌，牌序由服务端决定</div>
      </div>

      <div className="fly-layer" aria-hidden="true">
        {Array.from({ length: 24 }, (_, index) => {
          const [dx, dy] = TARGETS[index % TARGETS.length];
          const jitterX = (index % 5) * 6 - 12;
          const jitterY = (index % 3) * 8 - 8;
          const style: Vars = {
            '--dx': `${dx + jitterX}px`,
            '--dy': `${dy + jitterY}px`,
            '--rr': `${(index % 7) * 3 - 9}deg`,
            '--d': `${index * 0.055}s`,
          };
          return <div key={index} className="flying" style={style} />;
        })}
      </div>

      <button type="button" className="deal-skip" onClick={onSkip}>
        跳过
      </button>
    </div>
  );
}
