import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../shared/store/auth-store';
import { useRoomStore } from '../shared/store/room-store';
import { useRoomSession } from '../shared/ws/use-room-session';
import Icon from '../shared/ui/Icon';
import MatchHistory from '../features/score/MatchHistory';
import RoundMatrix from '../features/score/RoundMatrix';
import TotalRanking from '../features/score/TotalRanking';
import { toSeatViews, teamTotals } from '../features/room/room-model';

type TabKey = 'round' | 'total' | 'history';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'round', label: '本局轮次' },
  { key: 'total', label: '总分榜' },
  { key: 'history', label: '历史' },
];

export default function HistoryPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<TabKey>('round');

  const roomCode = useRoomStore((state) => state.code ?? '');
  useRoomSession(roomCode || undefined);

  const room = useRoomStore((state) => state.room);
  const snapshot = useRoomStore((state) => state.snapshot);
  const user = useAuthStore((state) => state.user);

  const seats = toSeatViews(room, snapshot, user?.id ?? null);
  const activeSeats = seats.filter((seat) => seat.occupantType !== 'empty' && !seat.isBench);
  const mySeatNo = seats.find((seat) => seat.isMe)?.seatNo ?? null;
  const rounds = snapshot?.rounds ?? [];
  const scores = snapshot?.scores ?? [];
  const activeMatchId = params.get('match');

  useEffect(() => {
    if (activeMatchId) setTab('history');
  }, [activeMatchId]);

  const goBack = (): void => {
    if (roomCode) navigate(`/game/${roomCode}`);
    else navigate('/');
  };

  return (
    <section className="page page-score">
      <div className="topbar">
        <button type="button" className="icon-btn" onClick={goBack} aria-label="返回">
          <Icon name="back" />
        </button>
        <div className="topbar-title">记分与历史</div>
        <span className="topbar-right" />
      </div>

      <div className="seg-tabs" role="tablist">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={tab === item.key ? 'on' : ''}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="scroll score-scroll">
        {tab === 'round' ? (
          <div className="tab-pane">
            <RoundMatrix
              rounds={rounds.map((round) => ({
                roundNo: round.roundNo,
                results: round.results,
              }))}
              seats={activeSeats.map((seat) => ({
                seatNo: seat.seatNo,
                nickname: seat.isMe ? '我' : seat.nickname,
                isAi: seat.occupantType === 'ai',
              }))}
              selfSeatNo={mySeatNo}
              teamScores={scores.length > 0 ? teamTotals(scores) : null}
            />
            {rounds.length > 0 ? (
              <p className="fine-print">
                本轮/历史均可横向滑动查看；每格为服务端下发的 deltaPoints（队伍分，队内同值）。
              </p>
            ) : null}
          </div>
        ) : null}

        {tab === 'total' ? (
          <div className="tab-pane">
            <TotalRanking seats={activeSeats} scores={scores} selfSeatNo={mySeatNo} />
          </div>
        ) : null}

        {tab === 'history' ? (
          <div className="tab-pane">
            <MatchHistory
              activeMatchId={activeMatchId}
              onOpenMatch={(matchId) => {
                const next = new URLSearchParams(params);
                next.set('match', matchId);
                setParams(next, { replace: false });
              }}
              onCloseDetail={() => {
                const next = new URLSearchParams(params);
                next.delete('match');
                setParams(next, { replace: false });
              }}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
