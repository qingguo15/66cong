import { type CardId } from './cards';
export type Rng = () => number;
/**
 * 确定性随机源：HMAC-SHA256 计数器模式（HMAC-DRBG 的简化实现）。
 * 同一 (seed, personalization) 必然产生同一序列，用于「可复算洗牌」与事后审计。
 * seed 必须由服务端 CSPRNG（crypto.randomBytes(32)）生成。
 */
export declare function createHmacDrbg(seed: Uint8Array, personalization: string): Rng;
/** 均匀整数 [0, max)，拒绝采样避免取模偏差。 */
export declare function randomInt(rng: Rng, max: number): number;
export declare function fisherYates<T>(items: T[], rng: Rng): T[];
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
export declare function seedCommitOf(seed: Uint8Array): string;
/**
 * 发牌：同一 seed + matchId + roundNo 必然得到同一手牌，任何人可离线复算。
 * 6 人 6 副牌 → 每人 54 张（§4.2）。发牌顺序按配置 block / round_robin。
 */
export declare function dealRound(seed: Uint8Array, matchId: string, roundNo: number, playerCount: number, decks?: number, mode?: DealMode, markedCard?: boolean): DealResult;
export declare function seedFromHex(hex: string): Uint8Array;
//# sourceMappingURL=deck.d.ts.map