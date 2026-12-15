import { useEffect } from 'react';
import type { ServerEventPayloads } from '@6chong/protocol';
import { describeError } from '../api/errors';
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

    case 'auth.kicked':
      showToast('账号已在其它设备登录', 'error');
      useUiStore.getState().setSessionClosed('账号已在其它设备登录');
      break;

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

  useEffect(() => {
    if (!code) return;
    void loadByCode(code);
  }, [code, loadByCode]);

  useEffect(() => {
    if (!roomId) return;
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
  }, [roomId]);

  useEffect(() => {
    if (connection === 'open') return;
    const timer = window.setInterval(() => {
      void useRoomStore.getState().refresh();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [connection]);

  useEffect(() => {
    if (!error) return;
    const down = /网络|后端/.test(error);
    useUiStore.getState().setBackendDown(down);
  }, [error]);
}
