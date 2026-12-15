import type {
  AiProfileDto,
  BgmPresetDto,
  MatchScoreDto,
  MatchSummaryDto,
  RoomDto,
  RoundDto,
  UserDto,
} from '@6chong/protocol';
import { ApiError, httpRequest, setAuthToken } from './http';
import { describeError } from './errors';

export { ApiError };

/** 统一把异常转成可展示文案 */
export function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return describeError(error.code, error.message);
  if (error instanceof Error) return describeError(null, error.message);
  return describeError(null);
}

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  user: UserDto;
};

export type Paged<T> = { items: T[]; nextCursor: string | null };

export type CreateRoomPayload = {
  mode: 'solo' | 'multi';
  playerCount: number;
  plannedRounds: number;
  baseScore: number;
  aiFill: boolean;
  allowVoice: boolean;
  aiLevel: 'novice' | 'skilled' | 'master';
  bgmPresetId?: string;
};

export type RoomSettingsPayload = {
  bgmPresetId?: string;
  allowVoice?: boolean;
};

const enc = encodeURIComponent;

export const api = {
  /* ---------- 认证与用户 ---------- */
  guestLogin(deviceId: string, nickname?: string): Promise<AuthSession> {
    return httpRequest<AuthSession>('/auth/guest', {
      method: 'POST',
      body: { deviceId, ...(nickname ? { nickname } : {}) },
      auth: false,
    });
  },

  refresh(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
    return httpRequest('/auth/refresh', {
      method: 'POST',
      body: { refreshToken },
      auth: false,
    });
  },

  logout(): Promise<void> {
    return httpRequest<void>('/auth/logout', { method: 'POST' });
  },

  getTicket(): Promise<{ ticket: string; expiresIn: number }> {
    return httpRequest('/ws/ticket', { method: 'POST' });
  },

  getMe(): Promise<UserDto> {
    return httpRequest('/users/me');
  },

  updateMe(patch: { nickname?: string; avatarUrl?: string }): Promise<UserDto> {
    return httpRequest('/users/me', { method: 'PATCH', body: patch });
  },

  /* ---------- 房间与座位 ---------- */
  createRoom(payload: CreateRoomPayload): Promise<RoomDto> {
    return httpRequest('/rooms', { method: 'POST', body: payload });
  },

  getRoomByCode(code: string): Promise<RoomDto> {
    return httpRequest(`/rooms/by-code/${enc(code)}`);
  },

  getRoom(idOrCode: string): Promise<RoomDto> {
    return httpRequest(`/rooms/${enc(idOrCode)}`);
  },

  joinRoom(idOrCode: string, seatNo?: number): Promise<RoomDto> {
    return httpRequest(`/rooms/${enc(idOrCode)}/join`, {
      method: 'POST',
      body: typeof seatNo === 'number' ? { seatNo } : {},
    });
  },

  leaveRoom(idOrCode: string): Promise<void> {
    return httpRequest<void>(`/rooms/${enc(idOrCode)}/leave`, { method: 'POST' });
  },

  sit(idOrCode: string, seatNo: number): Promise<RoomDto> {
    return httpRequest(`/rooms/${enc(idOrCode)}/seats/${seatNo}/sit`, { method: 'POST', body: {} });
  },

  stand(idOrCode: string, seatNo: number): Promise<RoomDto> {
    return httpRequest(`/rooms/${enc(idOrCode)}/seats/${seatNo}/stand`, {
      method: 'POST',
      body: {},
    });
  },

  aiSeat(idOrCode: string, seatNo: number, action: 'fill' | 'remove'): Promise<RoomDto> {
    return httpRequest(`/rooms/${enc(idOrCode)}/seats/${seatNo}/ai`, {
      method: 'POST',
      body: { action },
    });
  },

  /** 接管 AI 座位：等待态立即生效，对局中下一轮生效 */
  takeoverSeat(idOrCode: string, seatNo: number): Promise<RoomDto> {
    return httpRequest(`/rooms/${enc(idOrCode)}/seats/${seatNo}/takeover`, {
      method: 'POST',
      body: {},
    });
  },

  /** 房主踢人 */
  kickSeat(idOrCode: string, seatNo: number): Promise<void> {
    return httpRequest<void>(`/rooms/${enc(idOrCode)}/seats/${seatNo}/kick`, {
      method: 'POST',
      body: {},
    });
  },

  /** 房主移交 */
  transferOwner(idOrCode: string, seatNo: number): Promise<RoomDto> {
    return httpRequest(`/rooms/${enc(idOrCode)}/owner`, {
      method: 'POST',
      body: { seatNo },
    });
  },

  setReady(idOrCode: string, ready: boolean): Promise<RoomDto> {
    return httpRequest(`/rooms/${enc(idOrCode)}/ready`, { method: 'POST', body: { ready } });
  },

  startGame(idOrCode: string): Promise<RoomDto> {
    return httpRequest(`/rooms/${enc(idOrCode)}/start`, { method: 'POST', body: {} });
  },

  updateRoomSettings(idOrCode: string, payload: RoomSettingsPayload): Promise<RoomDto> {
    return httpRequest(`/rooms/${enc(idOrCode)}/settings`, { method: 'PATCH', body: payload });
  },

  dissolveRoom(idOrCode: string): Promise<void> {
    return httpRequest<void>(`/rooms/${enc(idOrCode)}/dissolve`, { method: 'POST' });
  },

  /* ---------- 对局与记分 ---------- */
  getMatch(matchId: string): Promise<MatchSummaryDto> {
    return httpRequest(`/matches/${enc(matchId)}`);
  },

  getMatchRounds(matchId: string, limit = 20, cursor?: string): Promise<Paged<RoundDto>> {
    const q = cursor ? `?limit=${limit}&cursor=${enc(cursor)}` : `?limit=${limit}`;
    return httpRequest(`/matches/${enc(matchId)}/rounds${q}`);
  },

  getMatchScores(matchId: string): Promise<MatchScoreDto> {
    return httpRequest(`/matches/${enc(matchId)}/scores`);
  },

  getMyMatches(limit = 20, cursor?: string): Promise<Paged<MatchSummaryDto>> {
    const q = cursor ? `?limit=${limit}&cursor=${enc(cursor)}` : `?limit=${limit}`;
    return httpRequest(`/users/me/matches${q}`);
  },

  /* ---------- 媒体 ---------- */
  getBgmPresets(): Promise<{ items: BgmPresetDto[] }> {
    return httpRequest('/bgm/presets');
  },

  getAiProfiles(): Promise<{ items: AiProfileDto[] }> {
    return httpRequest('/ai/profiles');
  },
};

export { setAuthToken };
