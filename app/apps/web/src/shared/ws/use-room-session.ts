import { useEffect } from 'react';
import type { ServerEventPayloads } from '@6chong/protocol';
import { describeError } from '../api/errors';
import { LOCAL_ROOM_CODE } from '../env';
import { useAuthStore } from '../store/auth-store';
import { useGameStore } from '../store/game-store';
import { useRoomStore } from '../store/room-store';
import { showToast, useUiStore } from '../store/ui-store';
import type {
  DealtPayload,
  PassedPayload,
  RoomSnapshot,
  RoundEndedPayload,
  RoundStartedPayload,
} from './events';
import { getRealtimeClient } from './realtime-client';

type Payload<T extends keyof ServerEventPayloads> = ServerEventPayloads[T];

function seatNickname(seatNo: number): string {
  const snapshot = useRoomStore.getState().snapshot;
  const seat = snapshot?.seats.find((item) => item.seatNo === seatNo);
  return seat?.nickname ?? `${seatNo + 1} 号位`;
}

/** 服务端事件 → 本地 store（只做状态映射，不做规则裁决） */
export function applyServerEvent(t: string, d: unknown): void {
  const room = useRoomStore.getState();
  const game = useGameStore.getState();

  switch (t) {
    case 'room.snapshot': {
      const snapshot = d as RoomSnapshot;
      room.applySnapshot(snapshot);
      game.syncFromSnapshot(snapshot);
      if (snapshot.seats.some((seat) => seat.trustee && seat.seatNo === snapshot.self?.seatNo)) {
        showToast('你已进入托管，回来后可继续出牌');
      }
      break;
    }

    case 'room.patch': {
      const payload = d as Payload<'room.patch'>;
      for (const event of payload.events ?? []) {
        if (typeof event.t === 'string') applyServerEvent(event.t, event.d);
      }
      break;
    }

    case 'room.seat.updated':
      room.patchSeat(d as Payload<'room.seat.updated'>);
      break;

    case 'room.started':
      showToast('对局开始，正在发牌');
      break;

    case 'room.closed': {
      const payload = d as Payload<'room.closed'>;
      room.markClosed(payload.reason ?? '房间已关闭');
      useUiStore.getState().setSessionClosed('房间已关闭');
      break;
    }

    case 'game.round.started': {
      const payload = d as RoundStartedPayload;
      game.setRoundResult(null);
      game.setMatchEnded(null);
      room.setRound({
        roundNo: payload.roundNo,
        phase: 'DEALING',
        turnSeat: null,
        deadlineAt: null,
        leadCombo: null,
        leadSeat: payload.leadSeat ?? null,
        finishOrder: [],
        seedCommit: payload.seedCommit,
        passedSeats: [],
        markedCard: payload.markedCard ?? null,
      });
      break;
    }

    case 'game.dealt': {
      const payload = d as DealtPayload;
      game.applyDeal(payload);
      room.setRound({
        roundNo: payload.roundNo,
        phase: 'PLAYING',
        markedCard: payload.markedCard ?? null,
      });
      break;
    }

    case 'game.turn': {
      const payload = d as Payload<'game.turn'>;
      const prev = room.snapshot?.round;
      room.setRound({
        turnSeat: payload.seatNo,
        deadlineAt: payload.deadlineAt,
        leadCombo: payload.leadCombo,
        leadSeat: payload.leadCombo ? (prev?.leadSeat ?? null) : null,
        passedSeats: payload.leadCombo ? (prev?.passedSeats ?? []) : [],
      });
      if (payload.seatNo === room.snapshot?.self?.seatNo) {
        game.setHint([]);
      }
      break;
    }

    case 'game.played': {
      const payload = d as Payload<'game.played'>;
      game.applyPlayed(payload);
      room.setRound({
        leadCombo: payload.combo,
        leadSeat: payload.seatNo,
        passedSeats: [],
      });
      break;
    }

    case 'game.passed': {
      const payload = d as PassedPayload;
      game.applyPassed(payload);
      const prev = room.snapshot?.round;
      const passed = payload.trickReset ? [] : (prev?.passedSeats ?? []);
      const nextPassed = passed.includes(payload.seatNo) ? passed : [...passed, payload.seatNo];
      room.setRound({
        passedSeats: nextPassed,
        leadCombo: payload.trickReset ? null : prev?.leadCombo ?? null,
        leadSeat: payload.trickReset ? null : prev?.leadSeat ?? null,
        turnSeat: payload.nextLeadSeat ?? prev?.turnSeat ?? null,
      });
      if (payload.jiefeng) showToast('接风');
      break;
    }

    case 'game.timeout': {
      const payload = d as Payload<'game.timeout'>;
      showToast(
        `${seatNickname(payload.seatNo)} 超时，自动${payload.autoAction === 'pass' ? '不要' : '出牌'}`,
      );
      break;
    }

    case 'game.hint': {
      const payload = d as Payload<'game.hint'>;
      game.setHint(payload.combos ?? []);
      break;
    }

    case 'game.round.ended': {
      const payload = d as RoundEndedPayload;
      game.setRoundResult(payload);
      room.appendRound({
        roundNo: payload.roundNo,
        finishOrder: payload.finishOrder,
        results: payload.results,
        dao: payload.dao ?? null,
        pattern: payload.pattern ?? null,
        patternName: payload.patternName ?? null,
        passedSeats: [],
      });
      room.setRound({ phase: 'SETTLED', turnSeat: null, deadlineAt: null });
      break;
    }

    case 'game.match.ended': {
      const payload = d as Payload<'game.match.ended'>;
      game.setMatchEnded(payload);
      room.applyScores(payload.scores);
      break;
    }

    case 'score.updated': {
      const payload = d as Payload<'score.updated'>;
      room.applyScores(payload.scores);
      break;
    }

    case 'ai.said': {
      const payload = d as Payload<'ai.said'>;
      game.pushMessage({
        seatNo: payload.seatNo,
        nickname: seatNickname(payload.seatNo),
        text: payload.text,
        kind: 'ai',
      });
      break;
    }

    case 'room.takeover.pending': {
      const payload = d as Payload<'room.takeover.pending'>;
      showToast(`${payload.nickname} 申请接管 ${payload.seatNo + 1} 号位，第 ${payload.effectiveRound} 轮生效`);
      break;
    }

    case 'room.owner.changed': {
      const payload = d as Payload<'room.owner.changed'>;
      showToast(payload.seatNo === null ? '房主已变更' : `房主已移交给 ${payload.seatNo + 1} 号位`);
      break;
    }

    case 'auth.kicked': {
      const payload = d as Payload<'auth.kicked'>;
      const reason = payload.reason === 'owner_kicked' ? '你已被房主请出房间' : '账号已在其它设备登录';
      showToast(reason, 'error');
      useUiStore.getState().setSessionClosed(reason);
      break;
    }

    case 'error': {
      const payload = d as Payload<'error'>;
      game.setPending(false);
      showToast(describeError(payload.code, payload.message), 'error');
      break;
    }

    default:
      break;
  }
}

/**
 * 房间会话：REST 首屏 + WS 实时 +（未连上时）3 秒轮询兜底。
 * 连接由 realtime-client 单例持有，路由在 /room 与 /game 之间切换不会断线。
 */
export function useRoomSession(code: string | undefined): void {
  const loadByCode = useRoomStore((state) => state.loadByCode);
  const roomId = useRoomStore((state) => state.room?.id ?? state.snapshot?.room.id ?? null);
  const connection = useRoomStore((state) => state.connection);
  const error = useRoomStore((state) => state.error);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const isLocal = code === LOCAL_ROOM_CODE;

  useEffect(() => {
    // 单机房间完全本地运行，不请求 REST / WS
    if (isLocal) return;
    // 邀请链接直达时游客身份可能还在初始化，等鉴权完成再拉房间，避免首屏 401
    if (!code || !userId) return;
    void loadByCode(code);
  }, [code, userId, loadByCode, isLocal]);

  useEffect(() => {
    if (isLocal || !roomId) return;
    const client = getRealtimeClient();
    const offEvent = client.onEvent(({ t, d }) => {
      try {
        applyServerEvent(t, d);
      } catch {
        /* 单条事件映射失败不影响连接 */
      }
    });
    const offStatus = client.onStatus((status) => {
      useRoomStore.getState().setConnection(status);
    });
    client.connect(roomId);
    return () => {
      offEvent();
      offStatus();
    };
  }, [roomId, isLocal]);

  useEffect(() => {
    if (isLocal || connection === 'open') return;
    const timer = window.setInterval(() => {
      void useRoomStore.getState().refresh();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [connection, isLocal]);

  useEffect(() => {
    if (!error) return;
    const down = /网络|后端/.test(error);
    useUiStore.getState().setBackendDown(down);
  }, [error]);
}
