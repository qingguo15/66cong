import Avatar from '../../shared/ui/Avatar';
import { formatScore } from '../../shared/ui/format';
import type { RoundResult } from '../../shared/store/game-store';
import type { ScoreRow } from '../../shared/store/room-store';
import type { SeatView } from '../room/room-model';

type RoundResultOverlayProps = {
  result: RoundResult | null;
  seats: SeatView[];
  selfSeatNo: number | null;
  plannedRounds: number;
  scores: ScoreRow[];
  onClose: () => void;
  onOpenScores: () => void;
};

export default function RoundResultOverlay({
  result,
  seats,
  selfSeatNo,
  plannedRounds,
  scores,
  onClose,
  onOpenScores,
}: RoundResultOverlayProps) {
  const open = result !== null;
  const rows = result
    ? [...result.results].sort((a, b) => b.deltaPoints - a.deltaPoints)
    : [];
  const mine = result?.results.find((row) => row.seatNo === selfSeatNo) ?? null;

  const seatOf = (seatNo: number): SeatView | undefined =>
    seats.find((seat) => seat.seatNo === seatNo);

  const totalOf = (seatNo: number, team: number): number => {
    const seatRow = scores.find((row) => row.seatNo === seatNo);
    if (seatRow) return seatRow.totalPoints;
    const teamRow = scores.find((row) => row.team === team);
    return teamRow?.totalPoints ?? 0;
  };

  return (
    <>
      <div className={`settle-mask${open ? ' show' : ''}`} onClick={onClose} />
      <div className={`settle-card${open ? ' show' : ''}`} role="dialog" aria-hidden={!open}>
        <div className="settle-top">
          <span>
            第 {result?.roundNo ?? 0} / {plannedRounds} 轮结算
          </span>
          <b className={mine && mine.deltaPoints < 0 ? 'neg' : ''}>
            {formatScore(mine?.deltaPoints ?? 0)}
          </b>
          <small>我的本轮队伍分</small>
          {result && (typeof result.dao === 'number' || result.patternName) ? (
            <div className="settle-pattern">
              {typeof result.dao === 'number' ? `道值 ${formatScore(result.dao)}` : ''}
              {result.patternName ? `${typeof result.dao === 'number' ? ' · ' : ''}${result.patternName}` : ''}
            </div>
          ) : null}
        </div>

        <div className="settle-list">
          {rows.map((row) => {
            const seat = seatOf(row.seatNo);
            const isAi = seat?.occupantType === 'ai';
            return (
              <div key={row.seatNo} className="settle-row">
                <Avatar
                  name={seat?.nickname ?? `${row.seatNo + 1} 号位`}
                  ai={isAi}
                  size={26}
                  className="settle-ava"
                />
                <b>
                  {row.seatNo === selfSeatNo ? '我' : seat?.nickname ?? `${row.seatNo + 1} 号位`}
                  {isAi ? ' · AI' : ''}
                </b>
                <em className={row.deltaPoints >= 0 ? 'pos' : 'neg'}>
                  {formatScore(row.deltaPoints)}
                </em>
                <u>总 {formatScore(totalOf(row.seatNo, row.team))}</u>
              </div>
            );
          })}
        </div>

        <div className="settle-actions">
          <button type="button" className="btn-ghost" onClick={onOpenScores}>
            查看明细
          </button>
          <button type="button" className="btn-primary" onClick={onClose}>
            继续
          </button>
        </div>
      </div>
    </>
  );
}
