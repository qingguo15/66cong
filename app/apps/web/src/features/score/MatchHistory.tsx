import { useCallback, useEffect, useState } from 'react';
import type { MatchScoreDto, MatchSummaryDto, RoundDto } from '@6chong/protocol';
import { api } from '../../shared/api/client';
import { describeError } from '../../shared/api/errors';
import { useAuthStore } from '../../shared/store/auth-store';
import { avatarGlyph, formatDateTime, formatScore } from '../../shared/ui/format';
import RoundMatrix, { type MatrixSeat } from './RoundMatrix';

type MatchHistoryProps = {
  activeMatchId: string | null;
  onOpenMatch: (matchId: string) => void;
  onCloseDetail: () => void;
};

type Detail = {
  match: MatchSummaryDto;
  rounds: RoundDto[];
  scores: MatchScoreDto | null;
};

function statusLabel(status: MatchSummaryDto['status']): string {
  if (status === 'FINISHED') return '已完成';
  if (status === 'ABORTED') return '未完成';
  return '进行中';
}

export default function MatchHistory({
  activeMatchId,
  onOpenMatch,
  onCloseDetail,
}: MatchHistoryProps) {
  const myNickname = useAuthStore((state) => state.user?.nickname ?? null);
  const [items, setItems] = useState<MatchSummaryDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadPage = useCallback(async (cursor?: string) => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.getMyMatches(20, cursor);
      setItems((prev) => (cursor ? [...prev, ...page.items] : page.items));
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(
        describeError(
          err && typeof err === 'object' && 'code' in err ? String(err.code) : null,
          err instanceof Error ? err.message : undefined,
        ),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  useEffect(() => {
    if (!activeMatchId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    Promise.all([
      api.getMatch(activeMatchId),
      api.getMatchRounds(activeMatchId, 50),
      api.getMatchScores(activeMatchId).catch(() => null),
    ])
      .then(([match, rounds, scores]) => {
        if (cancelled) return;
        setDetail({ match, rounds: rounds.items, scores });
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeMatchId]);

  const myRow = detail
    ? detail.match.players.find((player) => player.nickname === myNickname)
    : null;

  const matrixSeats: MatrixSeat[] = detail
    ? detail.match.players.map((player) => ({
        seatNo: player.seatNo,
        nickname: player.nickname,
        isAi: player.isAi,
      }))
    : [];

  const detailTeamScores: [number, number] | null = detail?.scores
    ? [
        detail.scores.teams.find((row) => row.team === 0)?.totalPoints ?? 0,
        detail.scores.teams.find((row) => row.team === 1)?.totalPoints ?? 0,
      ]
    : null;

  return (
    <div>
      {detailLoading ? <div className="score-empty">正在加载对局明细…</div> : null}

      {detail ? (
        <div className="history-detail">
          <div className="hd-meta">
            <span>房号 {detail.match.roomCode}</span>
            <i className="dot" />
            <span>{formatDateTime(detail.match.startedAt)}</span>
            <i className="dot" />
            <span>
              {detail.match.roundsPlayed}/{detail.match.plannedRounds} 局 ·{' '}
              {statusLabel(detail.match.status)}
            </span>
          </div>

          <div className="hd-rule">
            规则 {detail.match.ruleSetId} · v{detail.match.ruleVersion}
            {myRow ? ` · 我的队伍分 ${formatScore(myRow.totalPoints)}` : ''}
          </div>

          <RoundMatrix
            rounds={detail.rounds.map((round) => ({
              roundNo: round.roundNo,
              results: round.results,
            }))}
            seats={matrixSeats}
            selfSeatNo={myRow?.seatNo ?? null}
            emptyText="该场没有轮次记录"
            teamScores={detailTeamScores}
          />

          <div className="seed-list">
            {detail.rounds
              .slice()
              .sort((a, b) => a.roundNo - b.roundNo)
              .map((round) => {
                const extra = round as RoundDto & {
                  dao?: number | null;
                  patternName?: string | null;
                };
                return (
                  <div key={round.roundNo} className="seed-row">
                    <b>第 {round.roundNo} 轮</b>
                    <span>
                      {extra.patternName ? `${extra.patternName} · ` : ''}
                      出完顺序 {round.finishOrder.map((no) => no + 1).join(' → ') || '—'}
                    </span>
                    <code title={round.seedReveal ?? ''}>
                      seed {round.seedReveal ? `${round.seedReveal.slice(0, 12)}…` : '未揭示'}
                    </code>
                  </div>
                );
              })}
          </div>

          <button type="button" className="btn-ghost btn-block" onClick={onCloseDetail}>
            收起明细
          </button>
        </div>
      ) : null}

      <div className="history-list">
        {items.map((match) => {
          const mine = match.players.find((player) => player.nickname === myNickname);
          return (
            <button
              key={match.id}
              type="button"
              className={`history-item${match.id === activeMatchId ? ' active' : ''}`}
              onClick={() => onOpenMatch(match.id)}
            >
              <div className="hi-top">
                <span className={`hi-mode${match.mode === 'solo' ? ' solo' : ''}`}>
                  {match.mode === 'solo' ? '单人' : '好友房'}
                </span>
                <b>
                  {formatDateTime(match.startedAt)} · {match.roundsPlayed}/{match.plannedRounds} 局
                </b>
                <span className={`hi-rank${mine && mine.totalPoints < 0 ? ' neg' : ''}`}>
                  {mine ? formatScore(mine.totalPoints) : '—'}
                </span>
              </div>
              <div className="hi-bottom">
                <span className="hi-players">
                  {match.players.slice(0, 5).map((player) => (
                    <i key={player.seatNo} className={player.isAi ? 'ai' : ''}>
                      {avatarGlyph(player.nickname)}
                    </i>
                  ))}
                  {match.players.length > 5 ? <i className="more">…</i> : null}
                </span>
                <span>
                  房号 {match.roomCode} · {statusLabel(match.status)}
                </span>
              </div>
            </button>
          );
        })}

        {items.length === 0 && !loading ? (
          <div className="score-empty">
            还没有历史对局
            <br />
            <span>打一局之后，这里可以回看每轮明细与种子</span>
          </div>
        ) : null}

        {error ? <div className="form-error">{error}</div> : null}

        {nextCursor ? (
          <button
            type="button"
            className="btn-ghost btn-block"
            disabled={loading}
            onClick={() => void loadPage(nextCursor)}
          >
            {loading ? '加载中…' : '加载更多'}
          </button>
        ) : null}
      </div>
    </div>
  );
}
