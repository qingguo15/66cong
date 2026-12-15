import type { ReactNode } from 'react';

export type IconName =
  | 'mic'
  | 'music'
  | 'chart'
  | 'gear'
  | 'back'
  | 'share'
  | 'copy'
  | 'plus'
  | 'users'
  | 'clock'
  | 'close'
  | 'check'
  | 'speaker'
  | 'info';

const PATHS: Record<IconName, ReactNode> = {
  mic: (
    <>
      <path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V6l10-2v12" />
      <circle cx="6.5" cy="18.5" r="2.6" />
      <circle cx="16.5" cy="16.5" r="2.6" />
    </>
  ),
  chart: <path d="M4 20V11M10 20V5M16 20v-6M21 20H3" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3.4" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5 5l2.1 2.1M16.9 16.9L19 19M19 5l-2.1 2.1M7.1 16.9L5 19" />
    </>
  ),
  back: <path d="M15 5l-7 7 7 7" />,
  share: (
    <>
      <circle cx="17.5" cy="5.5" r="2.8" />
      <circle cx="6" cy="12" r="2.8" />
      <circle cx="17.5" cy="18.5" r="2.8" />
      <path d="M8.5 10.7l6.5-3.9M8.5 13.3l6.5 3.9" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2.2" />
      <path d="M5.5 15V6.5A1.5 1.5 0 0 1 7 5h8.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3.3" />
      <path d="M3 20c0-3.4 2.7-6 6-6s6 2.6 6 6" />
      <path d="M16.2 5.6a3 3 0 0 1 0 5.6M18.4 20c0-2.5-1-4.5-2.6-5.6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M4.5 12.5l5 5L20 6.5" />,
  speaker: (
    <>
      <path d="M4 9.5v5h3.5l4.5 3.8V5.7L7.5 9.5H4z" />
      <path d="M16.5 9a4.2 4.2 0 0 1 0 6" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.8v.4" />
    </>
  ),
};

type IconProps = { name: IconName; className?: string };

export default function Icon({ name, className }: IconProps) {
  return (
    <svg className={className} aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
