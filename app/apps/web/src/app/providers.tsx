import { useEffect, type ReactNode } from 'react';
import { useAuthStore } from '../shared/store/auth-store';
import { useUiStore } from '../shared/store/ui-store';
import { useBgm } from '../features/bgm/use-bgm';
import { useAudioUnlock } from './use-audio-unlock';

export default function Providers({ children }: { children: ReactNode }) {
  const initialize = useAuthStore((state) => state.initialize);
  const status = useAuthStore((state) => state.status);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    useUiStore.getState().setBackendDown(status === 'error');
  }, [status]);

  useAudioUnlock();
  useBgm();

  return <>{children}</>;
}
