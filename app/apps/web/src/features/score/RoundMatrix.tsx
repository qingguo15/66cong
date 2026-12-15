import { formatScore } from '../../shared/ui/format';

export type MatrixSeat = { seatNo: number; nickname: string; isAi: boolean };

export type MatrixRound = {
  roundNo: number;
  results: Array<{ seatNo: number; team: number; deltaPoints: number }>;
};

type RoundMatrixProps = {
  rounds: MatrixRound[];
  seats: MatrixSeat[];
  selfSeatNo?: number | null;
  emptyText?: string;
  /** 服务端下发两队累计队伍分（队内同值），有则展示两队合计 */
  teamScores?: [number, number] | null;
};

function teamDelta(round: MatrixRound, team: number): number | null {
  const row = round.results.find((item) => item.team === team);
  return row ? row.deltaPoints : null;
}

export default function RoundMatrix({
  rounds,
  seats,
  selfSeatNo = null,
  emptyText = '还没有完成的轮次',
  teamScores = null,
}: RoundMatrixProps) {
  const columns = `56px repeat(${Math.max(seats.length, 1)}, minmax(54px, 1fr))`;
  const sortedRounds = [...rounds].sort((a, b) => a.roundNo - b.roundNo);
  const zeroSumOk =
    sortedRounds.length > 0 &&
    sortedRounds.every((round) => (teamDelta(round, 0) ?? 0) + (teamDelta(round, 1) ?? 0) === 0);

  return (
    <>
      <div className="score-table">
        <div className="score-head" style={{ gridTemplateColumns: columns }}>
          <span className="c0">轮次</span>
          {seats.map((seat) => (
            <span key={seat.seatNo} className={seat.seatNo === selfSeatNo ? 'me' : ''}>
              {seat.seatNo === selfSeatNo ? '我' : seat.nickname}
              {seat.isAi ? <em>AI</em> : null}
            </span>
          ))}
        </div>

        {sortedRounds.length === 0 ? (
          <div className="score-empty">
            {emptyText}
            <br />
            <span>开始一局后，这里会按轮次记录每家队伍分</span>
          </div>
        ) : (
          sortedRounds.map((round, index) => (
            <div
              key={round.roundNo}
              className={`score-row${index === sortedRounds.length - 1 ? ' cur' : ''}`}
              style={{ gridTemplateColumns: columns }}
            >
              <span className="c0">第 {round.roundNo} 轮</span>
              {seats.map((seat) => {
                const row = round.results.find((item) => item.seatNo === seat.seatNo);
                const delta = row?.deltaPoints ?? 0;
                return (
                  <span
                    key={seat.seatNo}
                    className={`${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}${
                      seat.seatNo === selfSeatNo ? ' me' : ''
                    }`}
                  >
                    {row ? formatScore(delta) : '—'}
                  </span>
                );
              })}
            </div>
          ))
        )}

        {teamScores ? (
          <div className="score-teams">
            <div className="st-item">
              <span>A 队 合计</span>
              <b className={teamScores[0] < 0 ? 'neg' : ''}>{formatScore(teamScores[0])}</b>
            </div>
            <div className="st-item">
              <span>B 队 合计</span>
              <b className={teamScores[1] < 0 ? 'neg' : ''}>{formatScore(teamScores[1])}</b>
            </div>
            <em>队伍分（队内同值）</em>
          </div>
        ) : null}
      </div>

      <div className={`zero-note${zeroSumOk ? '' : ' warn'}`}>
        {zeroSumOk ? '✓' : '!'} 队伍零和校验：每轮 A 队 + B 队 = 0
        {zeroSumOk ? '（通过）' : '（存在异常轮次，请以服务端为准）'}
      </div>
    </>
  );
}
