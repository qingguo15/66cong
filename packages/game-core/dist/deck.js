"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createHmacDrbg = createHmacDrbg;
exports.randomInt = randomInt;
exports.fisherYates = fisherYates;
exports.seedCommitOf = seedCommitOf;
exports.dealRound = dealRound;
exports.seedFromHex = seedFromHex;
const sha256_1 = require("./crypto/sha256");
const cards_1 = require("./cards");
/**
 * 确定性随机源：HMAC-SHA256 计数器模式（HMAC-DRBG 的简化实现）。
 * 同一 (seed, personalization) 必然产生同一序列，用于「可复算洗牌」与事后审计。
 * seed 必须由服务端 CSPRNG（crypto.randomBytes(32)）生成。
 */
function createHmacDrbg(seed, personalization) {
    let counter = 0;
    let buffer = new Uint8Array(0);
    let offset = 0;
    const refill = () => {
        counter += 1;
        buffer = (0, sha256_1.hmacSha256)(seed, (0, sha256_1.utf8)(`${personalization}:${counter}`));
        offset = 0;
    };
    return () => {
        if (offset + 4 > buffer.length)
            refill();
        const value = ((buffer[offset] << 24) |
            (buffer[offset + 1] << 16) |
            (buffer[offset + 2] << 8) |
            buffer[offset + 3]) >>>
            0;
        offset += 4;
        return value / 0x100000000;
    };
}
/** 均匀整数 [0, max)，拒绝采样避免取模偏差。 */
function randomInt(rng, max) {
    if (max <= 0)
        return 0;
    const limit = Math.floor(0x100000000 / max) * max;
    for (let i = 0; i < 64; i += 1) {
        const x = Math.floor(rng() * 0x100000000);
        if (x < limit)
            return x % max;
    }
    return Math.floor(rng() * max);
}
function fisherYates(items, rng) {
    for (let i = items.length - 1; i > 0; i -= 1) {
        const j = randomInt(rng, i + 1);
        const tmp = items[i];
        items[i] = items[j];
        items[j] = tmp;
    }
    return items;
}
function seedCommitOf(seed) {
    return (0, sha256_1.sha256Hex)(seed);
}
/**
 * 发牌：同一 seed + matchId + roundNo 必然得到同一手牌，任何人可离线复算。
 * 6 人 6 副牌 → 每人 54 张（§4.2）。发牌顺序按配置 block / round_robin。
 */
function dealRound(seed, matchId, roundNo, playerCount, decks = 6, mode = 'round_robin', markedCard = true) {
    if (playerCount < 2 || playerCount > 6)
        throw new Error(`invalid playerCount: ${playerCount}`);
    const rng = createHmacDrbg(seed, `deal:${matchId}:${roundNo}`);
    const deck = fisherYates((0, cards_1.buildDeck)(decks), rng);
    // 首局亮牌（规则 §4.3）：洗牌 → 翻出一张 → 插回牌堆 → 按顺序发牌
    let markedCardId = null;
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
    const hands = Array.from({ length: playerCount }, () => []);
    if (mode === 'block') {
        for (let seat = 0; seat < playerCount; seat += 1) {
            hands[seat] = deck.slice(seat * handSize, (seat + 1) * handSize);
        }
    }
    else {
        for (let i = 0; i < deck.length; i += 1) {
            hands[i % playerCount].push(deck[i]);
        }
    }
    const sortedHands = hands.map((hand) => (0, cards_1.sortHand)(hand));
    const markedSeat = markedCardId === null
        ? null
        : sortedHands.findIndex((hand) => hand.includes(markedCardId));
    return {
        hands: sortedHands,
        handSize,
        seedCommit: seedCommitOf(seed),
        deck,
        markedCardId,
        markedSeat: markedSeat !== null && markedSeat >= 0 ? markedSeat : null,
    };
}
function seedFromHex(hex) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i += 1)
        bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return bytes;
}
//# sourceMappingURL=deck.js.map