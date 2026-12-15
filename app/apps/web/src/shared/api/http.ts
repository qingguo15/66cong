/** HTTP 底座：统一 Bearer、错误体转换、令牌存取。 */

const API_PREFIX = '/api/v1';
const rawBase = import.meta.env.VITE_API_BASE ?? '';
const API_BASE = rawBase.replace(/\/+$/, '');

const ACCESS_KEY = '6chong.accessToken';
const REFRESH_KEY = '6chong.refreshToken';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly traceId: string | null;

  constructor(code: string, status: number, message: string, traceId: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.traceId = traceId;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(ACCESS_KEY, token);
    else window.localStorage.removeItem(ACCESS_KEY);
  } catch {
    /* 隐私模式下 localStorage 可能不可用，忽略 */
  }
}

export function getAuthToken(): string | null {
  try {
    return window.localStorage.getItem(ACCESS_KEY);
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  try {
    return window.localStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

export function setRefreshToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(REFRESH_KEY, token);
    else window.localStorage.removeItem(REFRESH_KEY);
  } catch {
    /* ignore */
  }
}

type QueryValue = string | number | boolean | undefined | null;

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
  auth?: boolean;
  signal?: AbortSignal;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) return '';
  const parts: string[] = [];
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

function parseBody(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function toApiError(status: number, payload: unknown): ApiError {
  if (isRecord(payload) && isRecord(payload.error)) {
    const code = typeof payload.error.code === 'string' ? payload.error.code : 'INTERNAL';
    const message = typeof payload.error.message === 'string' ? payload.error.message : '请求失败';
    const traceId = typeof payload.error.traceId === 'string' ? payload.error.traceId : null;
    return new ApiError(code, status, message, traceId);
  }
  return new ApiError(status >= 500 ? 'INTERNAL' : 'VALIDATION_FAILED', status, '请求失败');
}

export async function httpRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, auth = true, signal } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  if (auth) {
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${API_PREFIX}${path}${buildQuery(query)}`, {
      method,
      headers,
      signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('NETWORK', 0, '网络异常，请确认后端已启动');
  }

  if (response.status === 204) {
    return undefined as T;
  }

  // 代理未生效/后端未启动时，SPA fallback 会返回 index.html；直接按网络错误处理
  const contentType = response.headers.get('content-type') ?? '';
  if (response.ok && contentType.includes('text/html')) {
    throw new ApiError('NETWORK', 0, '后端未启动或代理未生效');
  }

  const text = await response.text();
  const payload = parseBody(text);

  if (!response.ok) {
    throw toApiError(response.status, payload);
  }

  return payload as T;
}
