import { useEffect } from 'react';
import type { UserDto } from '@6chong/protocol';
import type { AiLevel } from '@6chong/game-core';
import { LOCAL_ROOM_CODE } from '../../shared/env';
import { useAuthStore } from '../../shared/store/auth-store';
import { useRoomStore } from '../../shared/store/room-store';
import { useUiStore } from '../../shared/store/ui-store';
import { setLocalCommandHandler } from '../../shared/ws/realtime-client';
import { LocalEngine, LOCAL_USER_ID, LOCAL_USER_NAME } from './local-engine';

declare global {
  interface Window {
    __localGame?: LocalEngine;
  }
}

export const LOCAL_USER: UserDto = {
  id: LOCAL_USER_ID,
  nickname: LOCAL_USER_NAME,
  avatarUrl: null,
  realnameStatus: 0,
  isGuest: true,
};

type ApplyEvent = (t: string, d: unknown) => void;

/** 解析 `/game/LOCAL?rounds=1&fast=1&debug=1&level=master` 的单机参数 */
function readOptions(): { plannedRounds: number; fast: boolean; debug: boolean; level: AiLevel } {
  const params = new URLSearchParams(window.location.search);
  const rounds = Number(params.get('rounds'));
  const rawLevel = params.get('level');
  const level: AiLevel =
    rawLevel === 'novice' || rawLevel === 'master' ? rawLevel : 'skilled';
  return {
    plannedRounds: Number.isFinite(rounds) && rounds > 0 ? Math.floor(rounds) : 4,
    fast: params.get('fast') === '1',
    debug: params.get('debug') === '1',
    level,
  };
}

/**
 * 本地单机会话：挂载时创建 LocalEngine，卸载时释放计时器。
 * 命令通过 realtime-client 的本地通道转发，事件复用线上的事件映射。
 */
export function useLocalSession(enabled: boolean, applyEvent: ApplyEvent): void {
  useEffect(() => {
    if (!enabled) return;
    const options = readOptions();
    const engine = new LocalEngine(applyEvent, options);
    setLocalCommandHandler((t, d) => {
      switch (t) {
        case 'game.play': {
          const payload = d as { cards: number[] };
          return engine.play(payload.cards);
        }
        case 'game.pass':
          return engine.pass();
        case 'game.hint':
          engine.hint();
          return true;
        case 'chat.text':
        case 'room.leave':
        case 'room.join':
          return true;
        default:
          return true;
      }
    });
    useAuthStore.setState({ user: LOCAL_USER, status: 'ready', error: null });
    useUiStore.getState().setBackendDown(false);
    useRoomStore.getState().setConnection('open');
    if (options.debug) window.__localGame = engine;
    engine.start();

    return () => {
      // 保留 __localGame 供结算页/自动化核验读取最终比分，只释放计时器
      setLocalCommandHandler(null);
      engine.dispose();
      // 保留 room/game store 数据，保证从对局页跳到本地结算页时仍能渲染
      useRoomStore.getState().setConnection('idle');
    };
  }, [enabled, applyEvent]);
}

/** 单机房间不走网络：进入 /game/LOCAL 时初始化本地身份 */
export function ensureLocalUser(): void {
  if (window.location.pathname.startsWith(`/game/${LOCAL_ROOM_CODE}`)) {
    useAuthStore.setState({ user: LOCAL_USER, status: 'ready', error: null });
  }
}
