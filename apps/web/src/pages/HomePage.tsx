import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MatchSummaryDto } from '@6chong/protocol';
import { api, apiErrorMessage } from '../shared/api/client';
import { useAuthStore } from '../shared/store/auth-store';
import { useUiStore, showToast } from '../shared/store/ui-store';
import Icon from '../shared/ui/Icon';
import { formatDateTime, formatScore } from '../shared/ui/format';

type Stats = { games: number; winRate: number | null; avgScore: number | null };

function computeStats(matches: MatchSummaryDto[], nickname: string | null): Stats {
  if (!nickname) return { games: matches.length, winRate: null, avgScore: null };
  const rows = matches
    .map((match) => ({
      match,
      mine: match.players.find((player) => player.nickname === nickname) ?? null,
    }))
    .filter((row) => row.mine !== null);

  const finished = rows.filter(
    (row) => row.match.status === 'FINISHED' && row.match.winnerTeam !== null,
  );
  const wins = finished.filter((row) => (row.mine?.seatNo ?? 0) % 2 === row.match.winnerTeam).length;
  const totalPoints = rows.reduce((sum, row) => sum + (row.mine?.totalPoints ?? 0), 0);

  return {
    games: matches.length,
    winRate: finished.length > 0 ? Math.round((wins / finished.length) * 100) : null,
    avgScore: rows.length > 0 ? Math.round((totalPoints / rows.length) * 10) / 10 : null,
  };
}

export default function HomePage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const prefs = useUiStore((state) => state.prefs);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState<'solo' | 'join' | null>(null);
  const [recent, setRecent] = useState<MatchSummaryDto[]>([]);
  const [stats, setStats] = useState<Stats>({ games: 0, winRate: null, avgScore: null });

  const loadRecent = useCallback(async () => {
    try {
      const page = await api.getMyMatches(20);
      setRecent(page.items.slice(0, 3));
      setStats(computeStats(page.items, useAuthStore.getState().user?.nickname ?? null));
    } catch {
      setRecent([]);
      setStats({ games: 0, winRate: null, avgScore: null });
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadRecent();
  }, [user, loadRecent]);

  const startSolo = async (): Promise<void> => {
    if (busy) return;
    setBusy('solo');
    try {
      const me = await useAuthStore.getState().ensureUser();
      if (!me) throw new Error('游客身份创建失败');
      let room = await api.createRoom({
        mode: 'solo',
        playerCount: 6,
        plannedRounds: 8,
        baseScore: 1,
        aiFill: true,
        allowVoice: true,
        aiLevel: 'skilled',
        bgmPresetId: prefs.bgmTrackId,
      });

      if (!room.seats.some((seat) => seat.userId === me.id)) {
        const target = room.seats.find(
          (seat) => seat.occupantType === 'empty' && seat.seatNo < room.playerCount,
        );
        if (target) room = await api.sit(room.code, target.seatNo);
      }

      for (const seat of [...room.seats]) {
        if (seat.seatNo >= room.playerCount) continue;
        if (seat.occupantType === 'empty') {
          room = await api.aiSeat(room.code, seat.seatNo, 'fill');
        }
      }

      try {
        await api.startGame(room.code);
      } catch (error) {
        showToast(apiErrorMessage(error), 'error');
      }
      navigate(`/room/${room.code}`);
    } catch (error) {
      showToast(apiErrorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const joinRoom = async (): Promise<void> => {
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 6) {
      showToast('请输入 6 位房号');
      return;
    }
    setBusy('join');
    try {
      await useAuthStore.getState().ensureUser();
      await api.getRoomByCode(code);
      await api.joinRoom(code);
      navigate(`/room/${code}`);
    } catch (error) {
      showToast(apiErrorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="page page-home">
      <div className="scroll home-scroll">
        <div className="brand-row">
          <div className="logo">
            6<span>冲</span>
          </div>
          <div className="brand-sub">AI 陪打 · 好友房 · 多轮记分</div>
        </div>

        <button type="button" className="mode-card" onClick={() => void startSolo()} disabled={busy === 'solo'}>
          <div className="mc-glow" />
          <div className="mc-top">
            <span className="tag tag-gold">无需等人</span>
            <span className="tag">AI 替代真人</span>
          </div>
          <h2>立即开局</h2>
          <p>{busy === 'solo' ? '正在创建房间并准备发牌…' : '1 个真人 + 5 个 AI，随时暂停'}</p>
          <div className="mc-foot">
            <div className="mini-avatars">
              <i className="me">我</i>
              <i className="ai">AI</i>
              <i className="ai">AI</i>
              <i className="ai">AI</i>
              <i className="ai">AI</i>
              <i className="ai">AI</i>
            </div>
            <span className="mc-go">
              开始 <Icon name="back" />
            </span>
          </div>
        </button>

        <button type="button" className="mode-card multi" onClick={() => navigate('/create')}>
          <div className="mc-top">
            <span className="tag tag-green">6 人局</span>
            <span className="tag">多轮记分可查</span>
          </div>
          <h2>创建好友房</h2>
          <p>房号 / 链接邀请，6 座坐满即开局，空位 AI 补位</p>
          <div className="mc-foot">
            <div className="mini-avatars">
              <i className="me">我</i>
              <i>岚</i>
              <i>周</i>
              <i className="empty">+</i>
            </div>
            <span className="mc-go">
              建房 <Icon name="back" />
            </span>
          </div>
        </button>

        <div className="join-row">
          <input
            value={joinCode}
            inputMode="text"
            maxLength={6}
            placeholder="输入 6 位房号加入"
            onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void joinRoom();
            }}
          />
          <button type="button" className="btn-mini" disabled={busy === 'join'} onClick={() => void joinRoom()}>
            {busy === 'join' ? '加入中' : '加入'}
          </button>
        </div>

        <div className="stat-card">
          <div className="stat-item">
            <b>{stats.games}</b>
            <span>总场次</span>
          </div>
          <div className="stat-item">
            <b>{stats.winRate === null ? '—' : `${stats.winRate}%`}</b>
            <span>胜率</span>
          </div>
          <div className="stat-item">
            <b>{stats.avgScore === null ? '—' : formatScore(stats.avgScore)}</b>
            <span>场均分</span>
          </div>
          <div className="stat-item">
            <b>{recent.length}</b>
            <span>近期记录</span>
          </div>
        </div>

        <div className="section-title">
          <span>最近战绩</span>
          <button type="button" className="link" onClick={() => navigate('/history')}>
            全部记录
          </button>
        </div>

        <div className="recent-list">
          {recent.map((match) => {
            const mine = match.players.find((player) => player.nickname === user?.nickname);
            return (
              <button
                key={match.id}
                type="button"
                className="recent-item"
                onClick={() => navigate(`/history?match=${match.id}`)}
              >
                <span className={`ri-mode${match.mode === 'solo' ? ' solo' : ''}`}>
                  {match.mode === 'solo' ? '单人' : '多人'}
                </span>
                <div className="ri-main">
                  <b>
                    {match.mode === 'solo' ? '单人练习' : '好友房'} ·{' '}
                    {match.players
                      .slice(0, 3)
                      .map((player) => player.nickname)
                      .join('/')}
                  </b>
                  <span>
                    {formatDateTime(match.startedAt)} · {match.roundsPlayed}/{match.plannedRounds} 局
                  </span>
                </div>
                <span className={`ri-score${mine && mine.totalPoints < 0 ? ' neg' : ' pos'}`}>
                  {mine ? formatScore(mine.totalPoints) : '—'}
                </span>
              </button>
            );
          })}
          {recent.length === 0 ? (
            <div className="score-empty">
              还没有战绩
              <br />
              <span>打一局后这里会显示最近对局</span>
            </div>
          ) : null}
        </div>

        <div className="home-tip">
          <Icon name="info" />
          <span>
            本页规则占位待确认：牌型、压制与算分均由服务端规则包裁决，前端只展示服务端下发的组合与队伍分。
          </span>
        </div>
      </div>
    </section>
  );
}
