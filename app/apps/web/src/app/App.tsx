import { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';import Providers from './providers';
import ErrorBoundary from './error-boundary';
import PhoneFrame from '../shared/ui/PhoneFrame';
import TabBar from '../shared/ui/TabBar';
import Toast from '../shared/ui/Toast';
import { useAuthStore } from '../shared/store/auth-store';
import { useGameStore } from '../shared/store/game-store';
import { useRoomStore } from '../shared/store/room-store';
import { useUiStore } from '../shared/store/ui-store';

function BackendBanner() {
  return (
    <div className="system-banner warn" role="status">
      <span>后端未启动：页面为只读演示，启动服务后自动恢复</span>
      <button type="button" onClick={() => void useAuthStore.getState().initialize()}>
        重试
      </button>
    </div>
  );
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const backendDown = useUiStore((state) => state.backendDown);
  const sessionClosed = useUiStore((state) => state.sessionClosed);
  const connection = useRoomStore((state) => state.connection);
  const onRoomRoute =
    location.pathname.startsWith('/room') || location.pathname.startsWith('/game');
  const reconnecting = onRoomRoute && (connection === 'reconnecting' || connection === 'connecting');

  useEffect(() => {
    if (!sessionClosed) return;
    useUiStore.getState().setSessionClosed(null);
    useRoomStore.getState().reset();
    useGameStore.getState().reset();
    navigate('/', { replace: true });
  }, [sessionClosed, navigate]);

  // 邀请链接 `/?room=K7M2QX` 直达房间页（PRD F2-2）
  useEffect(() => {
    const code = new URLSearchParams(location.search).get('room')?.trim().toUpperCase();
    if (!code || !/^[A-Z0-9]{6}$/.test(code)) return;
    if (location.pathname === `/room/${code}`) return;
    navigate(`/room/${code}`, { replace: true });
  }, [location.pathname, location.search, navigate]);

  return (
    <ErrorBoundary>
      <Providers>
        <PhoneFrame>
          <div className="app-shell">
            {backendDown ? <BackendBanner /> : null}
            {reconnecting ? (
              <div className="reconnect-bar" role="status">
                <i />
                重连中…
              </div>
            ) : null}
            <div className="route-view" key={location.pathname}>
              <Outlet />
            </div>
            <TabBar />
          </div>
          <Toast />
        </PhoneFrame>
      </Providers>
    </ErrorBoundary>
  );
}
