import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, apiErrorMessage } from '../shared/api/client';
import { decodeCard, formatCombo } from '../shared/card/decode';
import { useAuthStore } from '../shared/store/auth-store';
import { useGameStore } from '../shared/store/game-store';
import { useRoomStore } from '../shared/store/room-store';
import { showToast, useUiStore } from '../shared/store/ui-store';
import { getRealtimeClient } from '../shared/ws/realtime-client';
import { applyServerEvent, useRoomSession } from '../shared/ws/use-room-session';
import { LOCAL_ROOM_CODE } from '../shared/env';
import { useLocalSession } from '../features/local/local-session';
import Icon from '../shared/ui/Icon';
import Sheet from '../shared/ui/Sheet';
import { formatAiLevel, formatScore } from '../shared/ui/format';
import { bgmEngine } from '../features/bgm/audio-engine';
import BgmSheet from '../features/bgm/BgmSheet';
import DealOverlay from '../features/table/DealOverlay';
import HandFan from '../features/table/HandFan';
import { groupHand } from '../features/table/hand-groups';
import MessageStrip from '../features/table/MessageStrip';
import OpponentStrip from '../features/table/OpponentStrip';
import PlayingCard from '../features/table/PlayingCard';
import RoundResultOverlay from '../features/table/RoundResultOverlay';
import TurnTimer from '../features/table/TurnTimer';
import VoiceSheet from '../features/voice/VoiceSheet';
import { useVoice } from '../features/voice/use-voice';
import { roomStatus, toSeatViews } from '../features/room/room-model';

const TURN_TOTAL_MS = 25_000;

export default function GamePage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const isLocal = code === LOCAL_ROOM_CODE;
  useRoomSession(code);
  useLocalSession(isLocal, applyServerEvent);

  const room = useRoomStore((state) => state.room);
  const snapshot = useRoomStore((state) => state.snapshot);
  const user = useAuthStore((state) => state.user);
  const prefs = useUiStore((state) => state.prefs);

  const hand = useGameStore((state) => state.hand);
  const selected = useGameStore((state) => state.selected);
  const toggleCard = useGameStore((state) => state.toggleCard);
  const setSelection = useGameStore((state) => state.setSelection);
  const pending = useGameStore((state) => state.pending);
  const setPending = useGameStore((state) => state.setPending);
  const lastPlay = useGameStore((state) => state.lastPlay);
  const lastPassSeat = useGameStore((state) => state.lastPassSeat);
  const deal = useGameStore((state) => state.deal);
  const setDeal = useGameStore((state) => state.setDeal);
  const roundResult = useGameStore((state) => state.roundResult);
  const setRoundResult = useGameStore((state) => state.setRoundResult);
  const hint = useGameStore((state) => state.hint);
  const matchEnded = useGameStore((state) => state.matchEnded);
  const messages = useGameStore((state) => state.messages);
  const pushMessage = useGameStore((state) => state.pushMessage);

  const [bgmOpen, setBgmOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [takeoverOpen, setTakeoverOpen] = useState(false);
  const [takeoverBusy, setTakeoverBusy] = useState(false);
  const [exitArmed, setExitArmed] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  // 竖屏提示：安卓包已锁横屏，这里只兜底手机浏览器竖屏访问
  const [rotateHint, setRotateHint] = useState(true);

  const seats = useMemo(
    () => toSeatViews(room, snapshot, user?.id ?? null),
    [room, snapshot, user?.id],
  );
  const status = roomStatus(room, snapshot);
  const round = snapshot?.round ?? null;
  const selfSeatNo = snapshot?.self?.seatNo ?? null;
  const mySeat = seats.find((seat) => seat.seatNo === selfSeatNo) ?? null;
  const turnSeat = round?.turnSeat ?? null;
  const isMyTurn = turnSeat !== null && selfSeatNo !== null && turnSeat === selfSeatNo;
  const handGroups = useMemo(() => groupHand(hand), [hand]);
  const openGroupCards = handGroups.find((group) => group.key === openGroup)?.cards ?? [];
  const pickedInGroup = openGroupCards.filter((cardId) => selected.includes(cardId)).length;
  const roundNo = snapshot?.match?.roundNo ?? round?.roundNo ?? 0;
  const aiSeats = seats.filter(
    (seat) => seat.occupantType === 'ai' && !seat.pendingTakeover && !seat.isBench,
  );
  const myPending = seats.find((seat) => seat.pendingTakeover?.userId === user?.id) ?? null;

  const takeoverSeat = async (seatNo: number): Promise<void> => {
    if (takeoverBusy) return;
    setTakeoverBusy(true);
    try {
      const next = await api.takeoverSeat(code, seatNo);
      useRoomStore.getState().applyRoom(next);
      showToast(`已申请接管 ${seatNo + 1} 号位，下一轮生效`);
      setTakeoverOpen(false);
    } catch (error) {
      showToast(apiErrorMessage(error), 'error');
    } finally {
      setTakeoverBusy(false);
    }
  };
  const plannedRounds = room?.plannedRounds ?? snapshot?.room.plannedRounds ?? 8;
  const opponents = seats.filter(
    (seat) => seat.occupantType !== 'empty' && !seat.isBench && seat.seatNo !== selfSeatNo,
  );
  const myScore = snapshot?.scores?.find((row) => row.seatNo === selfSeatNo)?.totalPoints ?? 0;
  const lastRound = snapshot?.rounds?.[snapshot.rounds.length - 1] ?? null;
  const myRoundDelta =
    lastRound?.results.find((row) => row.seatNo === selfSeatNo)?.deltaPoints ?? 0;

  const pile = lastPlay
    ? { seatNo: lastPlay.seatNo, combo: lastPlay.combo, remaining: lastPlay.remaining }
    : round?.leadCombo
      ? { seatNo: round.leadSeat ?? -1, combo: round.leadCombo, remaining: 0 }
      : null;

  const seatName = (seatNo: number): string => {
    if (seatNo === selfSeatNo) return '我';
    const seat = seats.find((item) => item.seatNo === seatNo);
    return seat?.nickname ?? `${seatNo + 1} 号位`;
  };

  const voice = useVoice({
    intentEnabled: prefs.voiceCmdOn,
    onSendText: (text) => {
      pushMessage({ seatNo: selfSeatNo, nickname: '我', text, kind: 'voice' });
      const sent = getRealtimeClient().send('chat.text', { text });
      if (!sent) showToast('未连接服务器，消息未发送', 'error');
    },
    onIntent: (type, payload, text) => {
      const sent = getRealtimeClient().send('voice.intent', {
        type,
        payload,
        confidence: 0.95,
        cmdId: crypto.randomUUID(),
      });
      pushMessage({ seatNo: selfSeatNo, nickname: '我', text, kind: 'voice' });
      showToast(sent ? `语音指令已发送：${type}` : '未连接服务器，指令未发送', sent ? 'info' : 'error');
    },
  });

  useEffect(() => {
    // 单机房间没有 REST 房间页，首帧快照未就绪时不做跳转
    if (isLocal) return;
    if (status === 'WAITING' || status === 'READY') {
      navigate(`/room/${code}`, { replace: true });
    } else if (status === 'MATCH_END' && !matchEnded) {
      navigate(`/room/${code}`, { replace: true });
    }
  }, [status, code, navigate, matchEnded, isLocal]);

  useEffect(() => {
    if (matchEnded) navigate(`/summary/${code}`);
  }, [matchEnded, code, navigate]);

  useEffect(() => {
    if (!deal) return;
    const timer = window.setTimeout(() => setDeal(null), 1800);
    return () => window.clearTimeout(timer);
  }, [deal, setDeal]);

  useEffect(() => {
    const first = hint[0];
    if (!first || !Array.isArray(first.cards) || first.cards.length === 0) return;
    const available = first.cards.filter((cardId) => hand.includes(cardId));
    if (available.length === 0) return;
    setSelection(available);
    showToast(`已选中 ${formatCombo({ rank: first.rank, count: first.count })}`);
  }, [hint, hand, setSelection]);

  // 实际手牌变化（发牌/出牌）后收起已展开的点数分组
  useEffect(() => {
    setOpenGroup(null);
  }, [hand.length]);

  useEffect(() => {
    bgmEngine.setDuck(voice.open || roundResult !== null);
  }, [voice.open, roundResult]);

  useEffect(() => {
    if (!roundResult || !prefs.sfxOn) return;
    const mine = roundResult.results.find((row) => row.seatNo === selfSeatNo);
    bgmEngine.playSfx((mine?.deltaPoints ?? 0) >= 0 ? 'win' : 'lose');
  }, [roundResult, selfSeatNo, prefs.sfxOn]);

  const guardMyTurn = (): boolean => {
    if (isMyTurn) return true;
    showToast('还没轮到你出牌');
    return false;
  };

  const selectWholeGroup = (): void => {
    if (!guardMyTurn()) return;
    const picked = new Set(selected);
    openGroupCards.forEach((cardId) => picked.add(cardId));
    setSelection([...picked]);
  };

  const clearGroup = (): void => {
    setSelection(selected.filter((cardId) => !openGroupCards.includes(cardId)));
  };

  const play = (): void => {
    if (!isMyTurn || pending || selected.length === 0) return;
    const sent = getRealtimeClient().send('game.play', {
      cards: [...selected],
      cmdId: crypto.randomUUID(),
    });
    if (!sent) {
      showToast('未连接服务器，正在重连…', 'error');
      return;
    }
    setPending(true);
    if (prefs.sfxOn) bgmEngine.playSfx('play');
    window.setTimeout(() => {
      if (useGameStore.getState().pending) useGameStore.getState().setPending(false);
    }, 5000);
  };

  const pass = (): void => {
    if (!isMyTurn || pending) return;
    const sent = getRealtimeClient().send('game.pass', { cmdId: crypto.randomUUID() });
    if (!sent) {
      showToast('未连接服务器，正在重连…', 'error');
      return;
    }
    setPending(true);
    if (prefs.sfxOn) bgmEngine.playSfx('pass');
    window.setTimeout(() => {
      if (useGameStore.getState().pending) useGameStore.getState().setPending(false);
    }, 5000);
  };

  const requestHint = (): void => {
    if (!isMyTurn) return;
    const sent = getRealtimeClient().send('game.hint', {});
    if (!sent) showToast('未连接服务器，无法获取提示', 'error');
  };

  const exitRoom = (): void => {
    void (async () => {
      if (!isLocal) {
        try {
          await api.leaveRoom(code);
        } catch (error) {
          showToast(apiErrorMessage(error), 'error');
        }
      }
      getRealtimeClient().leaveRoom();
      useGameStore.getState().reset();
      useRoomStore.getState().reset();
      navigate('/', { replace: true });
    })();
  };

  // 队伍按座位 1/3/5（A 队，金）与 2/4/6（B 队，绿）固定分组
  const myTeam = selfSeatNo !== null ? selfSeatNo % 2 : 0;
  const isMateSeat = (seatNo: number): boolean =>
    selfSeatNo !== null && seatNo !== selfSeatNo && seatNo % 2 === myTeam;
  const isLeading = !round?.leadCombo;
  const turnTitle = deal
    ? '正在发牌…'
    : isMyTurn
      ? '轮到你出牌'
      : turnSeat !== null
        ? `轮到 ${seatName(turnSeat)} 出牌`
        : lastPassSeat !== null
          ? `${seatName(lastPassSeat)} 不要`
          : '等待其他玩家';
  const turnSub = deal
    ? ''
    : isMyTurn && turnSeat !== null
      ? isLeading
        ? '你领出'
        : '你跟牌'
      : turnSeat !== null
        ? `${isMateSeat(turnSeat) ? '队友' : '对手'}${isLeading ? '领出' : '压牌'}`
        : '';

  return (
    <section className="page page-game">
      <div className="g-top">
        <div className="g-meta">
          <span>
            第 {roundNo} / {plannedRounds} 轮
          </span>
          <span className="g-base">底分 {room?.baseScore ?? snapshot?.room.baseScore ?? 1}</span>
          <span className="team-legend" aria-label="队伍颜色图例">
            <i className={myTeam === 0 ? 'team-a' : 'team-b'} />队友
            <i className={myTeam === 0 ? 'team-b' : 'team-a'} />对手
          </span>
          <span className={`now-playing${prefs.bgmOn ? '' : ' muted'}`}>
            <i className="eq">
              <b />
              <b />
              <b />
            </i>
            <em>{prefs.bgmOn ? '实况合成 BGM' : '音乐已关'}</em>
          </span>
        </div>
        <OpponentStrip seats={opponents} activeSeat={turnSeat} passedSeats={round?.passedSeats ?? []} />
      </div>

      <div className="g-table">
        <div className="g-felt" />
        <div
          className={`g-turn${isMyTurn ? ' mine' : ''}${
            turnSeat !== null ? ` side-${turnSeat % 2 === 0 ? 'a' : 'b'}` : ''
          }${!isMyTurn && turnSeat !== null ? (isMateSeat(turnSeat) ? ' mate' : ' rival') : ''}`}
        >
          <b>{turnTitle}</b>
          {turnSub ? <span className="g-turn-sub">{turnSub}</span> : null}
        </div>

        {round?.markedCard ? (
          <div className="g-marked">
            <PlayingCard cardId={round.markedCard.cardId} className="g-marked-card" />
            <span>
              亮 {decodeCard(round.markedCard.cardId).rankText} · 首出 ·{' '}
              {seatName(round.markedCard.seat)}
            </span>
          </div>
        ) : null}

        <div className="g-pile">
          {pile && pile.combo.count > 0 ? (
            <>
              <div className="pile-cap">
                {seatName(pile.seatNo)} 出牌 · {formatCombo(pile.combo)}
                {pile.remaining > 0 ? ` · 剩 ${pile.remaining} 张` : ''}
              </div>
              {Array.from({ length: Math.min(pile.combo.count, 5) }, (_, index) => (
                <PlayingCard key={index} rank={pile.combo.rank} className="pile-card" />
              ))}
            </>
          ) : (
            <span className="pile-empty">{deal ? '发牌中…' : '等待出牌'}</span>
          )}
        </div>

        <TurnTimer
          deadlineAt={round?.deadlineAt ?? null}
          totalMs={TURN_TOTAL_MS}
          muted={!isMyTurn}
          label={turnSeat !== null ? `${seatName(turnSeat)} 倒计时` : undefined}
          tone={turnSeat !== null ? (turnSeat % 2 === 0 ? 'a' : 'b') : undefined}
        />
        <div className="g-deck" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>

      <div className={`g-me team-${myTeam === 0 ? 'a' : 'b'}${isMyTurn ? ' my-turn' : ''}`}>
        <div className="g-me-row">
          <div className="g-me-id">
            <span className="g-me-dot" /> {mySeat?.nickname ?? '我'}
            <em>{selfSeatNo !== null ? `${selfSeatNo + 1} 号位 · 你` : '观战中'}</em>
          </div>
          {openGroup ? (
            <div className="g-me-pick">
              <span>
                {openGroup} · 已选 <b>{pickedInGroup}</b>/{openGroupCards.length}
              </span>
              <button type="button" className="hand-toggle" onClick={selectWholeGroup}>
                全选
              </button>
              <button type="button" className="hand-toggle" onClick={clearGroup}>
                清空
              </button>
              <button
                type="button"
                className="hand-toggle on"
                onClick={() => setOpenGroup(null)}
              >
                收起
              </button>
            </div>
          ) : (
            <div className="g-me-score">
              本轮 <b>{formatScore(myRoundDelta)}</b> · 总分 <b>{formatScore(myScore)}</b> · 手牌{' '}
              <b>{hand.length}</b>
            </div>
          )}
        </div>

        <HandFan
          cards={hand}
          selected={selected}
          openGroup={openGroup}
          disabled={!isMyTurn || deal !== null}
          onOpenGroup={(key) => setOpenGroup(key)}
          onToggle={(cardId) => {
            if (!isMyTurn) {
              showToast('还没轮到你出牌');
              return;
            }
            toggleCard(cardId);
          }}
        />

        <div className="g-actions">
          <button type="button" className="btn-ghost" disabled={!isMyTurn || pending} onClick={pass}>
            不要
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!isMyTurn || pending || selected.length === 0}
            onClick={play}
          >
            {pending ? '出牌中…' : `出牌${selected.length > 0 ? `(${selected.length})` : ''}`}
          </button>
          <button type="button" className="btn-ghost" disabled={!isMyTurn || pending} onClick={requestHint}>
            提示
          </button>
        </div>
      </div>

      <div className="g-rail">
        <button
          type="button"
          className={`rail-btn mic${voice.phase === 'recording' ? ' rec' : ''}`}
          title="按住说话"
          onPointerDown={voice.handlePressStart}
          onPointerUp={voice.handlePressEnd}
          onPointerCancel={voice.handlePressEnd}
          onContextMenu={(event) => event.preventDefault()}
        >
          <Icon name="mic" />
        </button>
        <button type="button" className="rail-btn" title="背景音乐" onClick={() => setBgmOpen(true)}>
          <Icon name="music" />
        </button>
        <button
          type="button"
          className="rail-btn"
          title="记分与历史"
          onClick={() => {
            if (isLocal) {
              showToast('单机模式暂不保存历史战绩');
              return;
            }
            navigate('/history');
          }}
        >
          <Icon name="chart" />
        </button>
        <button type="button" className="rail-btn" title="更多" onClick={() => setMenuOpen(true)}>
          <Icon name="gear" />
        </button>
      </div>

      <div className={`rotate-hint${rotateHint ? '' : ' off'}`} role="status">
        <span className="rotate-glyph" aria-hidden="true">
          ⟳
        </span>
        <b>请横屏体验</b>
        <em>横屏后牌桌铺满、手牌一行更开阔</em>
        <button type="button" className="rotate-skip" onClick={() => setRotateHint(false)}>
          继续竖屏
        </button>
      </div>

      <MessageStrip messages={messages} />

      <DealOverlay deal={deal} roundNo={roundNo} onSkip={() => setDeal(null)} />

      <RoundResultOverlay
        result={roundResult}
        seats={seats}
        selfSeatNo={selfSeatNo}
        plannedRounds={plannedRounds}
        scores={snapshot?.scores ?? []}
        onClose={() => setRoundResult(null)}
        onOpenScores={() => {
          setRoundResult(null);
          navigate('/history');
        }}
      />

      <BgmSheet open={bgmOpen} onClose={() => setBgmOpen(false)} />
      <VoiceSheet controller={voice} />

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="对局设置" subtitle="语音、切歌、记分都不打断回合计时">
        <div className="sheet-list">
          {!selfSeatNo ? (
            <button
              type="button"
              className="sheet-item"
              onClick={() => {
                setMenuOpen(false);
                setTakeoverOpen(true);
              }}
            >
              <span className="si-icon">
                <Icon name="users" />
              </span>
              <span className="si-main">
                <b>{myPending ? `已申请接管 ${myPending.seatNo + 1} 号位` : '接管 AI 座位'}</b>
                <span>
                  {myPending
                    ? `第 ${myPending.pendingTakeover?.effectiveRound ?? roundNo + 1} 轮生效，保留该座位累计分`
                    : '中途加入可接管 AI 座位，从下一轮生效'}
                </span>
              </span>
              <span className="si-arrow">›</span>
            </button>
          ) : null}
          <button
            type="button"
            className="sheet-item"
            onClick={() => {
              setMenuOpen(false);
              if (isLocal) {
                showToast('单机模式暂不保存历史战绩');
                return;
              }
              navigate('/history');
            }}
          >
            <span className="si-icon">
              <Icon name="chart" />
            </span>
            <span className="si-main">
              <b>记分与历史</b>
              <span>本轮明细 / 总分榜 / 历史房间</span>
            </span>
            <span className="si-arrow">›</span>
          </button>
          <button
            type="button"
            className="sheet-item"
            onClick={() => {
              setMenuOpen(false);
              showToast('掉线超过 30 秒会自动进入 AI 托管，回来后可继续出牌');
            }}
          >
            <span className="si-icon">
              <Icon name="info" />
            </span>
            <span className="si-main">
              <b>托管说明</b>
              <span>托管由服务端触发，前端只做提示</span>
            </span>
            <span className="si-arrow">›</span>
          </button>
          <button
            type="button"
            className="sheet-item"
            onClick={() => {
              setExitArmed(true);
              showToast('再点一次「确认退出」即可离开，本场将标记未完成');
            }}
          >
            <span className="si-icon">
              <Icon name="close" />
            </span>
            <span className="si-main">
              <b>退出本局</b>
              <span>退出后本场标记未完成，分数保留在历史</span>
            </span>
            <span className="si-arrow">›</span>
          </button>
          {exitArmed ? (
            <button
              type="button"
              className="sheet-item danger"
              onClick={() => {
                setMenuOpen(false);
                setExitArmed(false);
                exitRoom();
              }}
            >
              <span className="si-icon">
                <Icon name="close" />
              </span>
              <span className="si-main">
                <b>确认退出</b>
                <span>离开房间并返回首页</span>
              </span>
              <span className="si-arrow">›</span>
            </button>
          ) : null}
        </div>
        <button type="button" className="sheet-cancel" onClick={() => setMenuOpen(false)}>
          取消
        </button>
      </Sheet>

      <Sheet
        open={takeoverOpen}
        onClose={() => setTakeoverOpen(false)}
        title="接管 AI 座位"
        subtitle="接管从下一轮发牌前生效，保留该座位已累计的队伍分"
      >
        <div className="sheet-list">
          {aiSeats.length === 0 ? (
            <div className="sheet-item">
              <span className="si-main">
                <b>暂无可接管的 AI 座位</b>
                <span>可能已被其他玩家申请接管，或本局没有 AI 补位</span>
              </span>
            </div>
          ) : (
            aiSeats.map((seat) => (
              <button
                key={seat.seatNo}
                type="button"
                className="sheet-item"
                disabled={takeoverBusy}
                onClick={() => void takeoverSeat(seat.seatNo)}
              >
                <span className="si-icon">
                  <Icon name="users" />
                </span>
                <span className="si-main">
                  <b>
                    {seat.displayNo} 号位 · {seat.nickname}
                  </b>
                  <span>
                    AI {formatAiLevel(seat.aiLevel)} · 当前累计 {formatScore(seat.totalPoints)}
                  </span>
                </span>
                <span className="si-arrow">›</span>
              </button>
            ))
          )}
        </div>
        <button type="button" className="sheet-cancel" onClick={() => setTakeoverOpen(false)}>
          取消
        </button>
      </Sheet>
    </section>
  );
}
