import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../shared/api/client';
import { useAuthStore } from '../shared/store/auth-store';
import { useGameStore } from '../shared/store/game-store';
import { useRoomStore } from '../shared/store/room-store';
import { showToast } from '../shared/store/ui-store';
import { useRoomSession } from '../shared/ws/use-room-session';
import { LOCAL_ROOM_CODE } from '../shared/env';
import { getRealtimeClient } from '../shared/ws/realtime-client';
import Avatar from '../shared/ui/Avatar';
import { formatAiLevel, formatScore } from '../shared/ui/format';
import { teamLabel, toSeatViews } from '../features/room/room-model';

export default function SummaryPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  useRoomSession(code);

  const room = useRoomStore((state) => state.room);
  const snapshot = useRoomStore((state) => state.snapshot);
  const user = useAuthStore((state) => state.user);
  const matchEnded = useGameStore((state) => state.matchEnded);
  const [fetchedScores, setFetchedScores] = useState<
    Array<{ seatNo: number; team: number; totalPoints: number }>
  >([]);

  const seats = toSeatViews(room, snapshot, user?.id ?? null);
  const scores = matchEnded?.scores?.length ? matchEnded.scores : snapshot?.scores ?? [];

  const matchId = room?.currentMatchId ?? snapshot?.match?.id ?? null;
  useEffect(() => {
    if (scores.length > 0 || !matchId) return;
    let cancelled = false;
    api
      .getMatchScores(matchId)
      .then((result) => {
        if (!cancelled) setFetchedScores(result.seats);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [matchId, scores.length]);

  const effectiveScores = scores.length > 0 ? scores : fetchedScores;

  const ranked = useMemo(() => {
    return seats
      .filter((seat) => seat.occupantType !== 'empty')
      .map((seat) => ({
        ...seat,
        totalPoints:
          effectiveScores.find((row) => row.seatNo === seat.seatNo)?.totalPoints ??
          seat.totalPoints,
      }))
      .sort((a, b) => b.totalPoints - a.totalPoints || a.seatNo - b.seatNo);
  }, [seats, effectiveScores]);

  const myIndex = ranked.findIndex((seat) => seat.isMe);
  const title = myIndex === 0 ? '你赢了这一场' : myIndex > 0 ? `你排第 ${myIndex + 1} 名` : '本场结束';
  const plannedRounds = room?.plannedRounds ?? snapshot?.room.plannedRounds ?? 8;
  const roundsPlayed = snapshot?.rounds?.length ?? 0;

  const again = (): void => {
    useGameStore.getState().reset();
    useRoomStore.getState().reset();
    navigate(code === LOCAL_ROOM_CODE ? `/game/${LOCAL_ROOM_CODE}` : `/room/${code}`, {
      replace: true,
    });
  };

  const share = async (): Promise<void> => {
    const text = `6冲 战绩 · 房号 ${code} · ${title} · ${formatScore(ranked[myIndex]?.totalPoints ?? 0)} 分`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('战绩文案已复制');
    } catch {
      showToast(text);
    }
  };

  return (
    <section className="page page-summary">
      <div className="scroll summary-scroll">
        <div className="summary-head">
          <span className="summary-tag">
            本场结束 · {roundsPlayed}/{plannedRounds} 局
          </span>
          <h2>{title}</h2>
          <p>
            底分 {room?.baseScore ?? snapshot?.room.baseScore ?? 1} ·
            {matchEnded?.winnerTeam !== null && matchEnded?.winnerTeam !== undefined
              ? ` ${teamLabel(matchEnded.winnerTeam)} 获胜`
              : ' 以服务端结算为准'}
          </p>
        </div>

        <div className="rank-list">
          {ranked.map((seat, index) => (
            <div key={seat.seatNo} className={`rank-item${seat.isMe ? ' me' : ''}`}>
              <span className="rank-no">{index + 1}</span>
              <Avatar
                name={seat.nickname}
                ai={seat.occupantType === 'ai'}
                me={seat.isMe}
                size={36}
                className="rank-ava"
              />
              <span className="rank-info">
                <b>{seat.isMe ? '我' : seat.nickname}</b>
                <span>
                  {seat.occupantType === 'ai' ? `AI · ${formatAiLevel(seat.aiLevel)}` : '真人玩家'} ·{' '}
                  {teamLabel(seat.team)}
                </span>
              </span>
              <span className={`rank-score${seat.totalPoints < 0 ? ' neg' : ''}`}>
                {formatScore(seat.totalPoints)}
              </span>
            </div>
          ))}
          {ranked.length === 0 ? (
            <div className="score-empty">
              暂无结算数据
              <br />
              <span>请从对局页进入，或等待服务端结算完成</span>
            </div>
          ) : null}
        </div>

        <p className="fine-print">名次与分数均为规则引擎结算的队伍分，队内三座同值，未按座位求和</p>

        <div className="summary-actions">
          <button type="button" className="btn-primary btn-block" onClick={again}>
            再来一局
          </button>
          <div className="btn-row">
            <button type="button" className="btn-ghost" onClick={() => void share()}>
              分享战绩
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                useGameStore.getState().reset();
                useRoomStore.getState().reset();
                getRealtimeClient().leaveRoom();
                navigate('/', { replace: true });
              }}
            >
              返回首页
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
