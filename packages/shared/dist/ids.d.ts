/** UUID v4；浏览器与 Node 18+ 均内置 crypto.randomUUID。 */
export declare function createId(): string;
/** 6 位房间邀请码（排除易混字符）。熵不足以保证唯一，落库时需唯一约束重试。 */
export declare function createRoomCode(length?: number): string;
export declare function nowMs(): number;
//# sourceMappingURL=ids.d.ts.map