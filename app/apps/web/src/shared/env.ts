/** 离线/单机环境开关：Capacitor APK 与 PWA 构建时注入 VITE_OFFLINE=1 */
export const OFFLINE_MODE = import.meta.env.VITE_OFFLINE === '1';

/** 本地单机房间的固定路由码（不经过后端） */
export const LOCAL_ROOM_CODE = 'LOCAL';

/** 当前是否处于单机对局路由 */
export function isLocalRoute(): boolean {
  return typeof window !== 'undefined' && window.location.pathname.startsWith(`/game/${LOCAL_ROOM_CODE}`);
}
