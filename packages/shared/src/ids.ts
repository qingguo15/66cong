import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from './constants';

type CryptoLike = { randomUUID?: () => string; getRandomValues?: (bytes: Uint8Array) => Uint8Array };

function cryptoRef(): CryptoLike | undefined {
  const g = globalThis as unknown as { crypto?: CryptoLike };
  return g.crypto;
}

/** UUID v4；浏览器与 Node 18+ 均内置 crypto.randomUUID。 */
export function createId(): string {
  const c = cryptoRef();
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** 6 位房间邀请码（排除易混字符）。熵不足以保证唯一，落库时需唯一约束重试。 */
export function createRoomCode(length = ROOM_CODE_LENGTH): string {
  const c = cryptoRef();
  const bytes = new Uint8Array(length);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function nowMs(): number {
  return Date.now();
}
