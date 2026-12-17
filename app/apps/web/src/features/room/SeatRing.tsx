import type { CSSProperties } from 'react';
import Avatar from '../../shared/ui/Avatar';
import { formatAiLevel, formatScore } from '../../shared/ui/format';
import type { SeatView } from './room-model';

const SEAT_POS: Record<number, [number, number]> = {
  1: [50, 9],
  2: [84, 31],
  3: [84, 69],
  4: [50, 88],
  5: [16, 69],
  6: [16, 31],
};

type Vars = CSSProperties & Record<string, string | number>;

type SeatRingProps = {
  seats: SeatView[];
  started: boolean;
  onSelect: (seat: SeatView) => void;
};

function seatTag(seat: SeatView, started: boolean): { text: string; kind: string } {
  if (seat.occupantType === 'empty') {
    return { text: '点击入座', kind: '' };
  }
  if (seat.occupantType === 'ai') {
    if (seat.pendingTakeover) {
      return { text: `${seat.pendingTakeover.nickname} 待接管`, kind: 'ai' };
    }
    return { text: `AI · ${formatAiLevel(seat.aiLevel)}`, kind: 'ai' };
  }
  if (seat.trustee) return { text: '托管中', kind: 'off' };
  if (!seat.online) return { text: '重连中', kind: 'off' };
  if (seat.isMe) return { text: '我 · 已就绪', kind: 'ready' };
  if (started) return { text: formatScore(seat.totalPoints), kind: 'host' };
  return { text: seat.ready ? '已准备' : '未准备', kind: seat.ready ? 'ready' : '' };
}

export default function SeatRing({ seats, started, onSelect }: SeatRingProps) {
  return (
    <div className="table-stage">
      <div className="felt">
        <div className="felt-ring" />
        <div className="felt-logo">
          6<i>冲</i>
        </div>
        <div className="felt-sub">{started ? '对局进行中' : '等待玩家就座'}</div>
        <div className="felt-chips">
          <span>点击座位操作</span>
          <span>6 座环形</span>
        </div>
      </div>

      <div className="seat-layer">
        {seats.map((seat) => {
          const [x, y] = SEAT_POS[seat.displayNo] ?? [50, 50];
          const classes = [
            'seat',
            seat.occupantType === 'empty' ? 'empty' : '',
            seat.occupantType === 'ai' ? 'ai' : '',
            seat.isMe ? 'me' : '',
          ]
            .filter(Boolean)
            .join(' ');
          const style: Vars = { left: `${x}%`, top: `${y}%` };
          const tag = seatTag(seat, started);
          const name =
            seat.occupantType === 'empty' ? '空位' : seat.isMe ? '我' : seat.nickname;

          return (
            <div
              key={seat.seatNo}
              className={classes}
              style={style}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(seat)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') onSelect(seat);
              }}
            >
              <Avatar
                name={seat.nickname}
                ai={seat.occupantType === 'ai'}
                me={seat.isMe}
                size={52}
                className="seat-ava"
                badge={
                  seat.isOwner && seat.occupantType !== 'empty' ? (
                    <span className="seat-badge">房主</span>
                  ) : null
                }
              />
              <div className="seat-name">{name}</div>
              <span className={`seat-tag ${tag.kind}`}>{tag.text}</span>
              <div className="seat-no">{seat.displayNo} 号</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
