/** 轻量 Result 类型：领域层用返回值表达失败，避免抛异常做流程控制。 */
export type Result<T, E = string> = {
    ok: true;
    value: T;
} | {
    ok: false;
    error: E;
};
export declare function ok<T>(value: T): Result<T, never>;
export declare function err<E>(error: E): Result<never, E>;
export declare function unwrap<T, E>(result: Result<T, E>): T;
//# sourceMappingURL=result.d.ts.map