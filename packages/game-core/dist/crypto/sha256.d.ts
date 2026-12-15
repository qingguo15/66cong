/**
 * 纯 TS SHA-256 / HMAC：game-core 需要保持同构（浏览器可复用做校验），
 * 因此不依赖 node:crypto 与 WebCrypto 的异步接口。
 */
export declare function sha256(bytes: Uint8Array): Uint8Array;
export declare function hmacSha256(key: Uint8Array, data: Uint8Array): Uint8Array;
export declare function toHex(bytes: Uint8Array): string;
export declare function fromHex(hex: string): Uint8Array;
/** 纯 TS UTF-8 编码（不依赖 TextEncoder，保证 isomorphic）。 */
export declare function utf8(text: string): Uint8Array;
export declare function sha256Hex(bytes: Uint8Array): string;
//# sourceMappingURL=sha256.d.ts.map