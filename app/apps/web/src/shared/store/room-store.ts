import { create } from 'zustand';
import type { RoomDto, ServerEventPayloads } from '@6chong/protocol';
import type { RoomSnapshot, RoundRow, RoundSnapshot } from '../ws/events';
import { api } from '../api/client';
import { describeError } from '../api/errors';

export type RoomConnection = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

export type ScoreRow = { seatNo: number; team: number; totalPoints: number };

export type { RoundRow };

type RoundPatch = Partial<RoundSnapshot>;

type RoomStore = {
  code: string | null;
  room: RoomDto | null;
  snapshot: RoomSnapshot | null;
  connection: RoomConnection;
  loading: boolean;
  error: string | null;
  closedReason: string | null;
  loadByCode: (code: string) => Promise<RoomDto | null>;
  refresh: () => Promise<void>;
  applyRoom: (room: RoomDto) => void;
  applySnapshot: (snapshot: RoomSnapshot) => void;
  patchSeat: (payload: ServerEventPayloads['room.seat.updated']) => void;
  applyScores: (scores: ScoreRow[]) => void;
  appendRound: (round: RoundRow) => void;
  setRound: (patch: RoundPatch) => void;
  setConnection: (connection: RoomConnection) => void;
  markClosed: (reason: string) => void;
  reset: () => void;
};

const initialState = {
  code: null as string | null,
  room: null as RoomDto | null,
  snapshot: null as RoomSnapshot | null,
  connection: 'idle' as RoomConnection,
  loading: false,
  error: null as string | null,
  closedReason: null as string | null,
};

export const useRoomStore = create<RoomStore>((set, get) => ({
  ...initialState,

  loadByCode: async (code) => {
    const target = code.trim().toUpperCase();
    if (!target) return null;
    set({ code: target, loading: true, error: null });
    try {
      const room = await api.getRoomByCode(target);
      set({ room, loading: false });
      return room;
    } catch (error) {
      set({
        loading: false,
        error: describeError(
          error && typeof error === 'object' && 'code' in error ? String(error.code) : null,
          error instanceof Error ? error.message : undefined,
        ),
      });
      return null;
    }
  },

  refresh: async () => {
    const code = get().code;
    if (!code) return;
    try {
      const room = await api.getRoomByCode(code);
      set({ room, error: null });
    } catch {
      /* 轮询失败不打断当前页面，由连接状态提示 */
    }
  },

  applyRoom: (room) => set({ room, code: room.code, error: null }),

  applySnapshot: (snapshot) => {
    const room = get().room;
    set({
      snapshot,
      code: snapshot.room.code,
      loading: false,
      error: null,
      room: room
        ? {
            ...room,
            status: snapshot.room.status as RoomDto['status'],
            roundNo: snapshot.match?.roundNo ?? room.roundNo,
            plannedRounds: snapshot.room.plannedRounds,
            playerCount: snapshot.room.playerCount,
            baseScore: snapshot.room.baseScore,
            bgmPresetId: snapshot.room.bgmPresetId,
            allowVoice: snapshot.room.allowVoice,
            ownerId: snapshot.room.ownerId,
            currentMatchId: snapshot.match?.id ?? room.currentMatchId,
          }
        : room,
    });
  },

  patchSeat: (payload) => {
    const snapshot = get().snapshot;
    if (!snapshot) return;
    const seats = snapshot.seats.map((seat) =>
      seat.seatNo === payload.seatNo
        ? {
            ...seat,
            occupantType: payload.occupantType as typeof seat.occupantType,
            userId: payload.userId,
            nickname: payload.nickname,
            ready: payload.ready,
            online: payload.online,
            trustee: payload.trustee,
            isOwner: payload.isOwner,
            totalPoints: payload.totalPoints,
            pendingTakeover: payload.pendingTakeover ?? null,
          }
        : seat,
    );
    set({ snapshot: { ...snapshot, seats } });
  },

  applyScores: (scores) => {
    const snapshot = get().snapshot;
    if (!snapshot) return;
    set({ snapshot: { ...snapshot, scores } });
  },

  appendRound: (round) => {
    const snapshot = get().snapshot;
    if (!snapshot) return;
    const others = snapshot.rounds.filter((item) => item.roundNo !== round.roundNo);
    set({
      snapshot: {
        ...snapshot,
        rounds: [...others, round].sort((a, b) => a.roundNo - b.roundNo),
      },
    });
  },

  setRound: (patch) => {
    const snapshot = get().snapshot;
    if (!snapshot) return;
    const base: RoundSnapshot = snapshot.round ?? {
      roundNo: 0,
      phase: 'PLAYING',
      turnSeat: null,
      deadlineAt: null,
      leadCombo: null,
      leadSeat: null,
      finishOrder: [],
      seedCommit: null,
      passedSeats: [],
      markedCard: null,
    };
    set({ snapshot: { ...snapshot, round: { ...base, ...patch } } });
  },

  setConnection: (connection) => set({ connection }),

  markClosed: (reason) => set({ closedReason: reason, connection: 'closed' }),

  reset: () => set({ ...initialState }),
}));
