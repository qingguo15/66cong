import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, apiErrorMessage } from '../shared/api/client';
import { useAuthStore } from '../shared/store/auth-store';
import { useGameStore } from '../shared/store/game-store';
import { useRoomStore } from '../shared/store/room-store';
import { showToast } from '../shared/store/ui-store';
import { getRealtimeClient } from '../shared/ws/realtime-client';
import { useRoomSession } from '../shared/ws/use-room-session';
import Icon from '../shared/ui/Icon';
import Sheet from '../shared/ui/Sheet';
import SeatRing from '../features/room/SeatRing';
import SeatActionSheet from '../features/room/SeatActionSheet';
import {
  onlineCount,
  roomCodeOf,
  roomPlayerCount,
  roomStatus,
  toSeatViews,
  type SeatView,
} from '../features/room/room-model';

export default function RoomPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  useRoomSession(code);

  const room = useRoomStore((state) => state.room);
  const snapshot = useRoomStore((state) => state.snapshot);
  const loading = useRoomStore((state) => state.loading);
  const error = useRoomStore((state) => state.error);
  const connection = useRoomStore((state) => state.connection);
  const user = useAuthStore((state) => state.user);

  const [activeSeat, setActiveSeat] = useState<SeatView | null>(null);
  const [confirmStart, setConfirmStart] = useState(false);
  const [busy, setBusy] = useState(false);

  const seats = useMemo(
    () => toSeatViews(room, snapshot, user?.id ?? null),
    [room, snapshot, user?.id],
  );
  const status = roomStatus(room, snapshot);
  const playerCount = roomPlayerCount(room, snapshot);
  const roomCode = roomCodeOf(room, snapshot) || code;
  const ownerId = room?.ownerId ?? snapshot?.room.ownerId ?? null;
  const isOwner = Boolean(user && ownerId && user.id === ownerId);
  const selfSeat = seats.find((seat) => seat.isMe) ?? null;
  const started =
    status !== 'WAITING' && status !== 'READY' && status !== 'MATCH_END' && status !== 'CLOSED';
  const emptySeats = seats.filter((seat) => seat.occupantType === 'empty');
  const humans = seats.filter((seat) => seat.occupantType === 'human' && !seat.isBench).length;
  const minHumans = (room?.mode ?? snapshot?.room.mode ?? 'multi') === 'solo' ? 1 : 2;
  const online = onlineCount(seats);
  const seated = seats.filter((seat) => seat.occupantType !== 'empty').length;

  useEffect(() => {
    if (status === 'PLAYING' || status === 'SETTLING' || status === 'ROUND_END') {
      navigate(`/game/${roomCode}`, { replace: true });
    }
  }, [status, roomCode, navigate]);

  const applyRoom = useRoomStore((state) => state.applyRoom);

  const run = async (action: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (err) {
      showToast(apiErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const sit = (seatNo: number): void => {
    void run(async () => {
      const next = await api.sit(roomCode, seatNo);
      applyRoom(next);
      showToast(`已入座 ${seatNo + 1} 号位`);
    });
  };

  const stand = (seatNo: number): void => {
    void run(async () => {
      const next = await api.stand(roomCode, seatNo);
      applyRoom(next);
      showToast('已起座');
    });
  };

  const fillAi = (seatNo: number): void => {
    void run(async () => {
      const next = await api.aiSeat(roomCode, seatNo, 'fill');
      applyRoom(next);
      showToast(`AI 已补位 ${seatNo + 1} 号位`);
    });
  };

  const removeAi = (seatNo: number): void => {
    void run(async () => {
      const next = await api.aiSeat(roomCode, seatNo, 'remove');
      applyRoom(next);
      showToast('已移除 AI');
    });
  };

  const takeover = (seatNo: number): void => {
    void run(async () => {
      const next = await api.takeoverSeat(roomCode, seatNo);
      applyRoom(next);
      const pending = next.seats.find((seat) => seat.seatNo === seatNo)?.pendingTakeover;
      showToast(pending ? `已申请接管 ${seatNo + 1} 号位，下一轮生效` : `已接管 ${seatNo + 1} 号位`);
    });
  };

  const kick = (seatNo: number): void => {
    void run(async () => {
      await api.kickSeat(roomCode, seatNo);
      const next = await api.getRoomByCode(roomCode);
      applyRoom(next);
      showToast('已请出该玩家');
    });
  };

  const transferOwner = (seatNo: number): void => {
    void run(async () => {
      const next = await api.transferOwner(roomCode, seatNo);
      applyRoom(next);
      showToast(`房主已移交给 ${seatNo + 1} 号位`);
    });
  };

  const fillAll = (): Promise<void> =>
    run(async () => {
      let latest = room;
      for (const seat of emptySeats) {
        latest = await api.aiSeat(roomCode, seat.seatNo, 'fill');
      }
      if (latest) applyRoom(latest);
      showToast(emptySeats.length > 0 ? 'AI 已补位空座' : '没有空座需要补位');
    });

  const start = (): Promise<void> =>
    run(async () => {
      const next = await api.startGame(roomCode);
      applyRoom(next);
    });

  const requestStart = (): void => {
    if (humans < minHumans) {
      showToast(`好友房至少需要 ${minHumans} 名真人，还差 ${minHumans - humans} 人，可邀请好友加入`);
      return;
    }
    if (emptySeats.length > 0) {
      setConfirmStart(true);
      return;
    }
    void start();
  };

  const fillThenStart = (): void => {
    setConfirmStart(false);
    void run(async () => {
      let latest = room;
      for (const seat of emptySeats) {
        latest = await api.aiSeat(roomCode, seat.seatNo, 'fill');
      }
      if (latest) applyRoom(latest);
      const next = await api.startGame(roomCode);
      applyRoom(next);
    });
  };

  const toggleReady = (): void => {
    if (!selfSeat) {
      showToast('请先入座');
      return;
    }
    void run(async () => {
      const next = await api.setReady(roomCode, !selfSeat.ready);
      applyRoom(next);
      showToast(selfSeat.ready ? '已取消准备' : '已准备');
    });
  };

  const copyCode = async (): Promise<void> => {
    const text = `${roomCode}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast(`房号已复制：${text}`);
    } catch {
      showToast(`房号：${text}`);
    }
  };

  const inviteLink = `${window.location.origin}/?room=${roomCode}`;

  const copyInviteLink = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      showToast('邀请链接已复制');
    } catch {
      showToast(inviteLink);
    }
  };

  const share = async (): Promise<void> => {
    const url = inviteLink;
    const nav = navigator as Navigator & {
      share?: (data: { title: string; text: string; url: string }) => Promise<void>;
    };
    if (nav.share) {
      try {
        await nav.share({ title: '6冲 好友房', text: `房号 ${roomCode}，点开直接入座`, url });
        return;
      } catch {
        /* 用户取消分享时回退到复制 */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('邀请链接已复制');
    } catch {
      showToast(url);
    }
  };

  const invite = (): void => {
    void share();
  };

  const leaveLobby = (): void => {
    void (async () => {
      try {
        await api.leaveRoom(roomCode);
      } catch {
        /* 房间可能已解散，忽略 */
      }
      getRealtimeClient().leaveRoom();
      useGameStore.getState().reset();
      useRoomStore.getState().reset();
      navigate('/', { replace: true });
    })();
  };

  return (
    <section className="page page-room">
      <div className="topbar">
        <button type="button" className="icon-btn" onClick={leaveLobby} aria-label="离开房间">
          <Icon name="back" />
        </button>
        <div className="room-code">
          房号 <b>{roomCode || '------'}</b>
          <button type="button" className="copy-btn" onClick={() => void copyCode()} aria-label="复制房号">
            <Icon name="copy" />
          </button>
        </div>
        <button type="button" className="icon-btn" onClick={() => void share()} aria-label="分享">
          <Icon name="share" />
        </button>
      </div>

      <div className="room-meta">
        <span>
          {room?.mode === 'solo' || snapshot?.room.mode === 'solo'
            ? '单人房 · 1 真人 + 5 AI'
            : `好友房 · ${playerCount} 人局`}
        </span>
        <i className="dot" />
        <span>
          底分 {room?.baseScore ?? snapshot?.room.baseScore ?? 1} ·{' '}
          {room?.plannedRounds ?? snapshot?.room.plannedRounds ?? 8} 局
        </span>
        <span className="online">
          {online}/{seated || playerCount} 在线 · 真人 {humans}/{playerCount}
        </span>
      </div>

      {error && !room ? (
        <div className="page-state">
          <h3>房间加载失败</h3>
          <p>{error}</p>
          <button type="button" className="btn-ghost" onClick={() => void useRoomStore.getState().loadByCode(code)}>
            重试
          </button>
        </div>
      ) : (
        <SeatRing seats={seats} started={started} onSelect={setActiveSeat} />
      )}

      <div className="room-bottom">
        <div className={`room-hint${emptySeats.length > 0 && !started ? ' warn' : ''}`}>
          <Icon name="info" />
          <span>
            {loading
              ? '正在加载房间…'
              : started
                ? '对局进行中，可回到牌桌'
                : humans < minHumans
                  ? `好友房至少需要 ${minHumans} 名真人，当前 ${humans} 人；把房号或邀请链接发给好友，空位也可先用 AI 补位`
                  : emptySeats.length > 0
                    ? `还有 ${emptySeats.length} 个空位，可邀请好友或用 AI 补位后开局${
                        connection === 'open' ? '' : '（实时连接恢复中）'
                      }`
                    : '6 座已满，房主可以开始游戏'}
          </span>
        </div>

        <div className="btn-row">
          {isOwner ? (
            <>
              <button type="button" className="btn-ghost" disabled={busy || started} onClick={() => void fillAll()}>
                AI 补位
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => (started ? navigate(`/game/${roomCode}`) : requestStart())}
              >
                {started ? '回到对局' : busy ? '处理中…' : '开始游戏'}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn-ghost" onClick={() => void copyInviteLink()}>
                邀请链接
              </button>
              <button type="button" className="btn-primary" disabled={busy || started} onClick={toggleReady}>
                {started ? '对局进行中' : selfSeat?.ready ? '取消准备' : '准备'}
              </button>
            </>
          )}
        </div>
      </div>

      <SeatActionSheet
        seat={activeSeat}
        started={started}
        isOwner={isOwner}
        onClose={() => setActiveSeat(null)}
        onSit={sit}
        onStand={stand}
        onTakeover={takeover}
        onFillAi={fillAi}
        onRemoveAi={removeAi}
        onKick={kick}
        onTransferOwner={transferOwner}
        onInvite={invite}
      />

      <Sheet
        open={confirmStart}
        onClose={() => setConfirmStart(false)}
        title="还有空位"
        subtitle={`6 座必须坐满才能开局，还空 ${emptySeats.length} 个，是否用 AI 补位后立即开局？`}
      >
        <div className="sheet-list">
          <button
            type="button"
            className="sheet-item"
            onClick={fillThenStart}
          >
            <span className="si-icon">
              <Icon name="plus" />
            </span>
            <span className="si-main">
              <b>AI 补位并开局</b>
              <span>补位后立即可开始，房主可随时移除</span>
            </span>
            <span className="si-arrow">›</span>
          </button>
        </div>
        <button type="button" className="sheet-cancel" onClick={() => setConfirmStart(false)}>
          再等等
        </button>
      </Sheet>
    </section>
  );
}
