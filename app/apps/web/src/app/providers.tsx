import { useEffect, type ReactNode } from 'react';
import { useAuthStore } from '../shared/store/auth-store';
import { useUiStore } from '../shared/store/ui-store';
import { OFFLINE_MODE, isLocalRoute } from '../shared/env';
import { LOCAL_USER } from '../features/local/local-session';
import { useBgm } from '../features/bgm/use-bgm';
import { useAudioUnlock } from './use-audio-unlock';

export default function Providers({ children }: { children: ReactNode }) {
  const initialize = useAuthStore((state) => state.initialize);
  const status = useAuthStore((state) => state.status);

  useEffect(() => {
    // 离线包 / 单机路由不请求后端鉴权
    if (OFFLINE_MODE || isLocalRoute()) {
      useAuthStore.setState({ user: LOCAL_USER, status: 'ready', error: null });
      useUiStore.getState().setBackendDown(false);
      return;
    }
    void initialize();
  }, [initialize]);

  useEffect(() => {
    useUiStore.getState().setBackendDown(status === 'error' && !OFFLINE_MODE && !isLocalRoute());
  }, [status]);

  useAudioUnlock();
  useBgm();

  return <>{children}</>;
}
