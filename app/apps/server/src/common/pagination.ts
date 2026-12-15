/** 复合游标：base64(JSON {t: ISO 时间, i: id})，排序键必须稳定。 */
export type Cursor = { t: string; i: string };

export function encodeCursor(t: string, i: string): string {
  return Buffer.from(JSON.stringify({ t, i }), 'utf8').toString('base64');
}

export function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as Cursor;
    if (typeof parsed.t === 'string' && typeof parsed.i === 'string') return parsed;
    return null;
  } catch {
    return null;
  }
}

export function compareDesc(a: { t: string; i: string }, b: { t: string; i: string }): number {
  if (a.t === b.t) return a.i < b.i ? 1 : a.i > b.i ? -1 : 0;
  return a.t < b.t ? 1 : -1;
}

export function isAfterCursor(
  item: { t: string; i: string },
  cursor: Cursor | null,
): boolean {
  if (!cursor) return true;
  return compareDesc(item, cursor) > 0;
}
