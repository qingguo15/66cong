import { useEffect, useState } from 'react';

export type Countdown = {
  seconds: number;
  ratio: number;
  urgent: boolean;
  running: boolean;
};

/**
 * 回合倒计时：以服务端 deadlineAt 为准，客户端只做展示。
 * totalMs 仅用于圆环比例（默认与服务端出牌超时一致）。
 */
export function useCountdown(deadlineAt: number | null, totalMs = 25_000): Countdown {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (deadlineAt === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [deadlineAt]);

  if (deadlineAt === null) {
    return { seconds: 0, ratio: 0, urgent: false, running: false };
  }

  const remaining = Math.max(0, deadlineAt - now);
  const seconds = Math.ceil(remaining / 1000);
  const ratio = Math.max(0, Math.min(1, remaining / totalMs));
  return { seconds, ratio, urgent: seconds <= 5, running: remaining > 0 };
}
