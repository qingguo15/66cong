"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createId = createId;
exports.createRoomCode = createRoomCode;
exports.nowMs = nowMs;
const constants_1 = require("./constants");
function cryptoRef() {
    const g = globalThis;
    return g.crypto;
}
/** UUID v4；浏览器与 Node 18+ 均内置 crypto.randomUUID。 */
function createId() {
    const c = cryptoRef();
    if (c?.randomUUID)
        return c.randomUUID();
    const bytes = new Uint8Array(16);
    if (c?.getRandomValues)
        c.getRandomValues(bytes);
    else
        for (let i = 0; i < 16; i += 1)
            bytes[i] = Math.floor(Math.random() * 256);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
/** 6 位房间邀请码（排除易混字符）。熵不足以保证唯一，落库时需唯一约束重试。 */
function createRoomCode(length = constants_1.ROOM_CODE_LENGTH) {
    const c = cryptoRef();
    const bytes = new Uint8Array(length);
    if (c?.getRandomValues)
        c.getRandomValues(bytes);
    else
        for (let i = 0; i < length; i += 1)
            bytes[i] = Math.floor(Math.random() * 256);
    let code = '';
    for (let i = 0; i < length; i += 1) {
        code += constants_1.ROOM_CODE_ALPHABET[bytes[i] % constants_1.ROOM_CODE_ALPHABET.length];
    }
    return code;
}
function nowMs() {
    return Date.now();
}
//# sourceMappingURL=ids.js.map