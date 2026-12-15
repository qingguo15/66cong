import Avatar from '../../shared/ui/Avatar';
import { formatScore } from '../../shared/ui/format';
import type { SeatView } from '../room/room-model';

type OpponentStripProps = {
  seats: SeatView[];
  activeSeat: number | null;
  passedSeats?: number[];
};

export default function OpponentStrip({ seats, activeSeat, passedSeats = [] }: OpponentStripProps) {
  return (
    <div className="g-opps">
      {seats.map((seat) => {
        const isAi = seat.occupantType === 'ai';
        const passed = passedSeats.includes(seat.seatNo);
        const tag = seat.trustee
          ? '托管'
          : !seat.online && !isAi
            ? '掉线'
            : isAi
              ? 'AI'
              : null;
        return (
          <div
            key={seat.seatNo}
            className={`opp team-${seat.team === 0 ? 'a' : 'b'}${isAi ? ' ai' : ''}${
              activeSeat === seat.seatNo ? ' active' : ''
            }${passed ? ' passed' : ''}`}
            aria-current={activeSeat === seat.seatNo ? 'true' : undefined}
          >
            <Avatar name={seat.nickname} ai={isAi} size={48} className="opp-ava" />
            {tag ? <span className={`opp-tag${seat.trustee ? ' auto' : ''}`}>{tag}</span> : null}
            {activeSeat === seat.seatNo ? <span className="opp-turn">出牌中</span> : null}
            {passed ? <span className="opp-pass">已过</span> : null}
            <div className="opp-name">
              {seat.displayNo}号 {seat.nickname}
            </div>
            <div className="opp-cards">
              <i />
              {seat.handCount > 0 ? seat.handCount : '—'}
            </div>
            <div className="opp-score">{formatScore(seat.totalPoints)}</div>
          </div>
        );
      })}
    </div>
  );
}
