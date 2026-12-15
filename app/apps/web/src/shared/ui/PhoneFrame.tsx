import { useEffect, useState, type ReactNode } from 'react';

function currentClock(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function StatusBar() {
  const [clock, setClock] = useState(currentClock);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(currentClock()), 20_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="statusbar" aria-hidden="true">
      <span className="sb-time">{clock}</span>
      <span className="sb-right">
        <i className="sb-signal">
          <b />
          <b />
          <b />
          <b />
        </i>
        <span className="sb-net">5G</span>
        <span className="sb-batt" />
      </span>
    </div>
  );
}

type PhoneFrameProps = { children: ReactNode };

/** 桌面端居中 390×844 手机框；移动端全屏（样式见 app.css 媒体查询） */
export default function PhoneFrame({ children }: PhoneFrameProps) {
  return (
    <div className="app-stage">
      <div className="phone">
        <div className="notch" />
        <StatusBar />
        <div className="viewport">{children}</div>
      </div>
    </div>
  );
}
