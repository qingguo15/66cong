import { create } from 'zustand';
import type { UserDto } from '@6chong/protocol';
import { api, ApiError, setAuthToken } from '../api/client';
import {
  getAuthToken,
  getRefreshToken,
  setRefreshToken,
} from '../api/http';
import { describeError } from '../api/errors';

const DEVICE_KEY = '6chong.deviceId';

function createDeviceId(): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `dev-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  return `web-${random}`;
}

export function getDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created = createDeviceId();
    window.localStorage.setItem(DEVICE_KEY, created);
    return created;
  } catch {
    return createDeviceId();
  }
}

type AuthStatus = 'idle' | 'loading' | 'ready' | 'error';

type AuthStore = {
  user: UserDto | null;
  status: AuthStatus;
  error: string | null;
  initialize: () => Promise<void>;
  ensureUser: () => Promise<UserDto | null>;
  updateProfile: (patch: { nickname?: string }) => Promise<boolean>;
  clearError: () => void;
};

let inflight: Promise<void> | null = null;

export const useAuthStore = create<AuthStore>((set, get) => ({
  user: null,
  status: 'idle',
  error: null,

  clearError: () => set({ error: null }),

  initialize: () => {
    if (get().status === 'ready') return Promise.resolve();
    if (inflight) return inflight;

    const run = async (): Promise<void> => {
      set({ status: 'loading', error: null });
      const token = getAuthToken();
      if (token) {
        try {
          const user = await api.getMe();
          set({ user, status: 'ready' });
          return;
        } catch {
          setAuthToken(null);
          setRefreshToken(null);
        }
      }
      try {
        const session = await api.guestLogin(getDeviceId());
        setAuthToken(session.accessToken);
        setRefreshToken(session.refreshToken);
        set({ user: session.user, status: 'ready', error: null });
      } catch (error) {
        const code = error instanceof ApiError ? error.code : 'NETWORK';
        set({
          status: 'error',
          error: describeError(code, error instanceof Error ? error.message : undefined),
        });
      }
    };

    inflight = run().finally(() => {
      inflight = null;
    });
    return inflight;
  },

  ensureUser: async () => {
    const current = get().user;
    if (current) return current;
    await get().initialize();
    return get().user;
  },

  updateProfile: async (patch) => {
    try {
      const user = await api.updateMe(patch);
      set({ user });
      return true;
    } catch (error) {
      const message =
        error instanceof Error && error.message ? error.message : '昵称更新失败';
      set({ error: message });
      return false;
    }
  },
}));

export function hasStoredSession(): boolean {
  return Boolean(getAuthToken() || getRefreshToken());
}
