import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MatchSummaryDto } from '@6chong/protocol';
import { api, apiErrorMessage } from '../shared/api/client';
import { LOCAL_ROOM_CODE, OFFLINE_MODE } from '../shared/env';
import { useAuthStore } from '../shared/store/auth-store';
import { showToast } from '../shared/store/ui-store';
import type { AiLevel } from '@6chong/game-core';
import Segment from '../shared/ui/Segment';
import Icon from '../shared/ui/Icon';
import { formatDateTime, formatScore } from '../shared/ui/format';

const AI_LEVEL_OPTIONS: Array<{ value: AiLevel; label: string }> = [
  { value: 'novice', label: '入门' },
  { value: 'skilled', label: '标准' },
  { value: 'master', label: '高手' },
];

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
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState<'solo' | 'join' | null>(null);
  const [soloLevel, setSoloLevel] = useState<AiLevel>('skilled');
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
    if (OFFLINE_MODE || !user) return;
    void loadRecent();
  }, [user, loadRecent]);

  /** 单机模式：规则引擎、AI、结算全部在浏览器本地运行，不请求后端 */
  const startSolo = (): void => {
    navigate(`/game/${LOCAL_ROOM_CODE}?level=${soloLevel}`);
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

        <div className="solo-level">
          <span>单机 AI 难度</span>
          <Segment
            options={AI_LEVEL_OPTIONS}
            value={soloLevel}
            onChange={setSoloLevel}
            ariaLabel="单机 AI 难度"
          />
        </div>

        <button type="button" className="mode-card" onClick={startSolo}>
          <div className="mc-glow" />
          <div className="mc-top">
            <span className="tag tag-gold">无需等人</span>
            <span className="tag">本地运行 · 无需联网</span>
          </div>
          <h2>单机开局</h2>
          <p>1 个真人 + 5 个 AI，规则与结算全在手机本地运行</p>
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

        {!OFFLINE_MODE ? (
        <>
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
        </>
        ) : null}

        {!OFFLINE_MODE ? (
        <>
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
        </>
        ) : null}

        <div className="home-tip">
          <Icon name="info" />
          <span>牌型、压制与算分由 game-core 规则包统一裁决，单机模式在本地运行。</span>
        </div>
      </div>
    </section>
  );
}
