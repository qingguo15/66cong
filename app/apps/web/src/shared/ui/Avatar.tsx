import type { CSSProperties, ReactNode } from 'react';
import { avatarColors, avatarGlyph } from './format';

type AvatarProps = {
  name: string;
  ai?: boolean;
  me?: boolean;
  size?: number;
  badge?: ReactNode;
  className?: string;
};

type Vars = CSSProperties & Record<string, string | number>;

export default function Avatar({ name, ai = false, me = false, size = 48, badge, className }: AvatarProps) {
  const colors = ai
    ? { c1: 'var(--avatar-ai-a)', c2: 'var(--avatar-ai-b)' }
    : me
      ? { c1: 'var(--avatar-me-a)', c2: 'var(--avatar-me-b)' }
      : avatarColors(name);

  const style: Vars = {
    width: size,
    height: size,
    fontSize: Math.round(size * 0.36),
    '--c1': colors.c1,
    '--c2': colors.c2,
  };

  return (
    <span className={`avatar${ai ? ' ai' : ''}${me ? ' me' : ''}${className ? ` ${className}` : ''}`} style={style}>
      {avatarGlyph(name)}
      {badge}
    </span>
  );
}
