import { useEffect } from 'react';
import { bgmEngine } from '../features/bgm/audio-engine';

/**
 * 浏览器要求用户手势后才能播放音频：首次点击/按键时 resume AudioContext，
 * 之后回到前台再尝试恢复（后台播放可能被系统挂起）。
 */
export function useAudioUnlock(): void {
  useEffect(() => {
    const unlock = (): void => {
      void bgmEngine.unlock();
    };
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') unlock();
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}
