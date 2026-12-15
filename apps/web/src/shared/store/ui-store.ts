import { create } from 'zustand';

export type Prefs = {
  /** 背景音乐开关 */
  bgmOn: boolean;
  /** 本地曲目 id（yehang / zhuying / juli / mute） */
  bgmTrackId: string;
  /** 0-100 */
  bgmVolume: number;
  /** 跟随房主切歌 */
  bgmFollowOwner: boolean;
  sfxOn: boolean;
  /** 语音指令出牌（默认关闭） */
  voiceCmdOn: boolean;
};

export type ToastKind = 'info' | 'error' | 'success';

export type ToastPayload = { id: number; text: string; kind: ToastKind };

const PREFS_KEY = '6chong.prefs';

const DEFAULT_PREFS: Prefs = {
  bgmOn: true,
  bgmTrackId: 'yehang',
  bgmVolume: 40,
  bgmFollowOwner: true,
  sfxOn: true,
  voiceCmdOn: false,
};

function readPrefs(): Prefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_PREFS;
    const record = parsed as Record<string, unknown>;
    return {
      bgmOn: typeof record.bgmOn === 'boolean' ? record.bgmOn : DEFAULT_PREFS.bgmOn,
      bgmTrackId:
        typeof record.bgmTrackId === 'string' ? record.bgmTrackId : DEFAULT_PREFS.bgmTrackId,
      bgmVolume:
        typeof record.bgmVolume === 'number'
          ? Math.min(100, Math.max(0, record.bgmVolume))
          : DEFAULT_PREFS.bgmVolume,
      bgmFollowOwner:
        typeof record.bgmFollowOwner === 'boolean'
          ? record.bgmFollowOwner
          : DEFAULT_PREFS.bgmFollowOwner,
      sfxOn: typeof record.sfxOn === 'boolean' ? record.sfxOn : DEFAULT_PREFS.sfxOn,
      voiceCmdOn:
        typeof record.voiceCmdOn === 'boolean' ? record.voiceCmdOn : DEFAULT_PREFS.voiceCmdOn,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function persistPrefs(prefs: Prefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

type UiStore = {
  toast: ToastPayload | null;
  showToast: (text: string, kind?: ToastKind) => void;
  clearToast: () => void;
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs>) => void;
  backendDown: boolean;
  setBackendDown: (down: boolean) => void;
  sessionClosed: string | null;
  setSessionClosed: (reason: string | null) => void;
};

let toastSeq = 0;
let toastTimer: number | null = null;

export const useUiStore = create<UiStore>((set, get) => ({
  toast: null,
  showToast: (text, kind = 'info') => {
    toastSeq += 1;
    set({ toast: { id: toastSeq, text, kind } });
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => set({ toast: null }), 2200);
  },
  clearToast: () => {
    if (toastTimer) window.clearTimeout(toastTimer);
    set({ toast: null });
  },
  prefs: readPrefs(),
  setPrefs: (patch) => {
    const prefs = { ...get().prefs, ...patch };
    persistPrefs(prefs);
    set({ prefs });
  },
  backendDown: false,
  setBackendDown: (down) => set({ backendDown: down }),
  sessionClosed: null,
  setSessionClosed: (reason) => set({ sessionClosed: reason }),
}));

export function showToast(text: string, kind: ToastKind = 'info'): void {
  useUiStore.getState().showToast(text, kind);
}
