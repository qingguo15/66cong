import { useCountdown } from '../../shared/hooks/use-countdown';

type TurnTimerProps = {
  deadlineAt: number | null;
  totalMs?: number;
  muted?: boolean;
  label?: string;
  tone?: 'a' | 'b';
};

const RADIUS = 26;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export default function TurnTimer({
  deadlineAt,
  totalMs = 25_000,
  muted = false,
  label,
  tone,
}: TurnTimerProps) {
  const { seconds, ratio, urgent, running } = useCountdown(deadlineAt, totalMs);

  return (
    <div
      className={`g-timer ring${urgent && running ? ' hurry' : ''}${muted ? ' muted' : ''}${
        tone ? ` tone-${tone}` : ''
      }`}
      aria-label={`回合倒计时 ${running ? seconds : 0} 秒`}
    >
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle className="ring-bg" cx="30" cy="30" r={RADIUS} />
        <circle
          className="ring-fg"
          cx="30"
          cy="30"
          r={RADIUS}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - ratio)}
        />
      </svg>
      {label ? <em className="g-timer-who">{label}</em> : null}
      <span>
        {running ? seconds : '—'}
        <small>s</small>
      </span>
    </div>
  );
}
