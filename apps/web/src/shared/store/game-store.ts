import { create } from 'zustand';
import type { ComboDto, ServerEventPayloads, SnapshotDto } from '@6chong/protocol';
import type { DealtPayload, MarkedCard, PassedPayload, RoundEndedPayload } from '../ws/events';

export type ChatMessage = {
  id: string;
  seatNo: number | null;
  nickname: string;
  text: string;
  kind: 'chat' | 'voice' | 'ai' | 'system';
};

export type LastPlay = { seatNo: number; combo: ComboDto; remaining: number };

export type HintCombo = { rank: string; count: number; cards: number[] };

export type DealInfo = {
  roundNo: number;
  handCounts: number[];
  markedCard?: MarkedCard | null;
};

export type RoundResult = RoundEndedPayload;

export type MatchEnded = ServerEventPayloads['game.match.ended'];

type GameStore = {
  hand: number[];
  selected: number[];
  selfSeatNo: number | null;
  lastPlay: LastPlay | null;
  lastPassSeat: number | null;
  hint: HintCombo[];
  pending: boolean;
  deal: DealInfo | null;
  roundResult: RoundResult | null;
  matchEnded: MatchEnded | null;
  messages: ChatMessage[];
  toggleCard: (cardId: number) => void;
  setSelection: (cardIds: number[]) => void;
  clearSelection: () => void;
  setPending: (pending: boolean) => void;
  syncFromSnapshot: (snapshot: SnapshotDto) => void;
  applyDeal: (payload: DealtPayload) => void;
  commitPlay: (cards: number[]) => void;
  applyPlayed: (payload: ServerEventPayloads['game.played']) => void;
  applyPassed: (payload: PassedPayload) => void;
  setHint: (hint: HintCombo[]) => void;
  setDeal: (deal: DealInfo | null) => void;
  setRoundResult: (result: RoundResult | null) => void;
  setMatchEnded: (payload: MatchEnded | null) => void;
  pushMessage: (message: Omit<ChatMessage, 'id'>) => void;
  reset: () => void;
};

const initialState = {
  hand: [] as number[],
  selected: [] as number[],
  selfSeatNo: null as number | null,
  lastPlay: null as LastPlay | null,
  lastPassSeat: null as number | null,
  hint: [] as HintCombo[],
  pending: false,
  deal: null as DealInfo | null,
  roundResult: null as RoundResult | null,
  matchEnded: null as MatchEnded | null,
  messages: [] as ChatMessage[],
};

let messageSeq = 0;

export const useGameStore = create<GameStore>((set, get) => ({
  ...initialState,

  toggleCard: (cardId) => {
    const selected = get().selected;
    set({
      selected: selected.includes(cardId)
        ? selected.filter((id) => id !== cardId)
        : [...selected, cardId],
    });
  },

  setSelection: (cardIds) => set({ selected: cardIds }),

  clearSelection: () => set({ selected: [] }),

  setPending: (pending) => set({ pending }),

  syncFromSnapshot: (snapshot) => {
    set({
      hand: snapshot.self?.hand ?? [],
      selfSeatNo: snapshot.self?.seatNo ?? null,
      selected: [],
      pending: false,
    });
  },

  applyDeal: (payload) => {
    set({
      hand: payload.hand,
      selected: [],
      pending: false,
      deal: {
        roundNo: payload.roundNo,
        handCounts: payload.handCounts,
        markedCard: payload.markedCard ?? null,
      },
      lastPlay: null,
      lastPassSeat: null,
      roundResult: null,
      hint: [],
    });
  },

  commitPlay: (cards) => {
    const hand = get().hand;
    set({
      hand: hand.filter((id) => !cards.includes(id)),
      selected: [],
    });
  },

  applyPlayed: (payload) => {
    set({
      lastPlay: {
        seatNo: payload.seatNo,
        combo: payload.combo,
        remaining: payload.remaining,
      },
      lastPassSeat: null,
      hint: [],
      pending: false,
    });
  },

  applyPassed: (payload) => set({ lastPassSeat: payload.seatNo, pending: false }),

  setHint: (hint) => set({ hint }),

  setDeal: (deal) => set({ deal }),

  setRoundResult: (roundResult) => set({ roundResult, selected: [], pending: false }),

  setMatchEnded: (matchEnded) => set({ matchEnded }),

  pushMessage: (message) => {
    messageSeq += 1;
    const id = `msg-${messageSeq}`;
    set({ messages: [...get().messages, { ...message, id }].slice(-4) });
    window.setTimeout(() => {
      set({ messages: get().messages.filter((item) => item.id !== id) });
    }, 7000);
  },

  reset: () => set({ ...initialState }),
}));
