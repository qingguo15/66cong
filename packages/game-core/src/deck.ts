import { hmacSha256, sha256Hex, utf8 } from './crypto/sha256';
import { buildDeck, sortHand, type CardId } from './cards';

export type Rng = () => number;

/**
 * 确定性随机源：HMAC-SHA256 计数器模式（HMAC-DRBG 的简化实现）。
 * 同一 (seed, personalization) 必然产生同一序列，用于「可复算洗牌」与事后审计。
 * seed 必须由服务端 CSPRNG（crypto.randomBytes(32)）生成。
 */
export function createHmacDrbg(seed: Uint8Array, personalization: string): Rng {
  let counter = 0;
  let buffer: Uint8Array = new Uint8Array(0);
  let offset = 0;
  const refill = (): void => {
    counter += 1;
    buffer = hmacSha256(seed, utf8(`${personalization}:${counter}`));
    offset = 0;
  };
  return () => {
    if (offset + 4 > buffer.length) refill();
    const value =
      ((buffer[offset] << 24) |
        (buffer[offset + 1] << 16) |
        (buffer[offset + 2] << 8) |
        buffer[offset + 3]) >>>
      0;
    offset += 4;
    return value / 0x100000000;
  };
}

/** 均匀整数 [0, max)，拒绝采样避免取模偏差。 */
export function randomInt(rng: Rng, max: number): number {
  if (max <= 0) return 0;
  const limit = Math.floor(0x100000000 / max) * max;
  for (let i = 0; i < 64; i += 1) {
    const x = Math.floor(rng() * 0x100000000);
    if (x < limit) return x % max;
  }
  return Math.floor(rng() * max);
}

export function fisherYates<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = randomInt(rng, i + 1);
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

export type DealMode = 'round_robin' | 'block';

export type DealResult = {
  hands: CardId[][];
  handSize: number;
  seedCommit: string;
  /** 洗牌后的完整牌堆顺序（用于事后复算；不对外发送） */
  deck: CardId[];
  /** 首局亮牌：洗牌后翻出的那张牌（唯一标识，不是点数） */
  markedCardId: CardId | null;
  /** 持有亮牌的座位（按牌 id 判定，不会多人同时持有） */
  markedSeat: number | null;
};

export function seedCommitOf(seed: Uint8Array): string {
  return sha256Hex(seed);
}

/**
 * 发牌：同一 seed + matchId + roundNo 必然得到同一手牌，任何人可离线复算。
 * 6 人 6 副牌 → 每人 54 张（§4.2）。发牌顺序按配置 block / round_robin。
 */
export function dealRound(
  seed: Uint8Array,
  matchId: string,
  roundNo: number,
  playerCount: number,
  decks = 6,
  mode: DealMode = 'round_robin',
  markedCard = true,
): DealResult {
  if (playerCount < 2 || playerCount > 6) throw new Error(`invalid playerCount: ${playerCount}`);
  const rng = createHmacDrbg(seed, `deal:${matchId}:${roundNo}`);
  const deck = fisherYates(buildDeck(decks), rng);

  // 首局亮牌（规则 §4.3）：洗牌 → 翻出一张 → 插回牌堆 → 按顺序发牌
  let markedCardId: CardId | null = null;
  if (markedCard && deck.length > 0) {
    const flipIndex = randomInt(rng, deck.length);
    const flipped = deck.splice(flipIndex, 1)[0];
    const insertAt = randomInt(rng, deck.length + 1);
    deck.splice(insertAt, 0, flipped);
    markedCardId = flipped;
  }

  if (deck.length % playerCount !== 0) {
    throw new Error(`deck size ${deck.length} not divisible by ${playerCount}`);
  }
  const handSize = deck.length / playerCount;
  const hands: CardId[][] = Array.from({ length: playerCount }, () => []);

  if (mode === 'block') {
    for (let seat = 0; seat < playerCount; seat += 1) {
      hands[seat] = deck.slice(seat * handSize, (seat + 1) * handSize);
    }
  } else {
    for (let i = 0; i < deck.length; i += 1) {
      hands[i % playerCount].push(deck[i]);
    }
  }

  const sortedHands = hands.map((hand) => sortHand(hand));
  const markedSeat: number | null =
    markedCardId === null
      ? null
      : sortedHands.findIndex((hand) => hand.includes(markedCardId as number));

  return {
    hands: sortedHands,
    handSize,
    seedCommit: seedCommitOf(seed),
    deck,
    markedCardId,
    markedSeat: markedSeat !== null && markedSeat >= 0 ? markedSeat : null,
  };
}

export function seedFromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}
