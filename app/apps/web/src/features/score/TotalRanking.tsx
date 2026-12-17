import Avatar from '../../shared/ui/Avatar';
import { formatAiLevel, formatScore } from '../../shared/ui/format';
import type { ScoreRow } from '../../shared/store/room-store';
import { teamLabel, type SeatView } from '../room/room-model';

type TotalRankingProps = {
  seats: SeatView[];
  scores: ScoreRow[];
  selfSeatNo?: number | null;
};

export default function TotalRanking({ seats, scores, selfSeatNo = null }: TotalRankingProps) {
  const teamValue = (team: number): number => {
    const row = scores.find((item) => item.team === team);
    return row?.totalPoints ?? 0;
  };

  const ranked = [...seats]
    .filter((seat) => seat.occupantType !== 'empty')
    .sort((a, b) => b.totalPoints - a.totalPoints);

  return (
    <>
      <div className="team-cards">
        {[0, 1].map((team) => (
          <div key={team} className={`team-card team-${team}`}>
            <span>{teamLabel(team)} 队伍分</span>
            <b>{formatScore(teamValue(team))}</b>
            <small>队内三座同值</small>
          </div>
        ))}
      </div>

      <div className="rank-list">
        {ranked.map((seat, index) => (
          <div key={seat.seatNo} className={`rank-item${seat.seatNo === selfSeatNo ? ' me' : ''}`}>
            <span className="rank-no">{index + 1}</span>
            <Avatar
              name={seat.nickname}
              ai={seat.occupantType === 'ai'}
              me={seat.seatNo === selfSeatNo}
              size={36}
              className="rank-ava"
            />
            <span className="rank-info">
              <b>{seat.seatNo === selfSeatNo ? '我' : seat.nickname}</b>
              <span>
                {seat.occupantType === 'ai' ? `AI · ${formatAiLevel(seat.aiLevel)}` : '真人玩家'} ·{' '}
                {seat.displayNo} 号位 · {teamLabel(seat.team)}
              </span>
            </span>
            <span className={`rank-score${seat.totalPoints < 0 ? ' neg' : ''}`}>
              {formatScore(seat.totalPoints)}
            </span>
          </div>
        ))}
        {ranked.length === 0 ? <div className="score-empty">暂无座位数据</div> : null}
      </div>

      <div className="zero-note">
        ✓ 展示的是队伍分（同队三座同值），未按座位求和
      </div>
    </>
  );
}
