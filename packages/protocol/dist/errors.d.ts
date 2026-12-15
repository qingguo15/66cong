import { z } from 'zod';
/**
 * 统一错误码（02 文档 §5.6）。WS 与 REST 共用。
 * 客户端按 code 做降级处理，禁止依赖 message 文本。
 */
export declare const ERROR_CODES: readonly ["UNAUTHORIZED", "WS_TICKET_INVALID", "PROTOCOL_VERSION_UNSUPPORTED", "ROOM_NOT_FOUND", "ROOM_FULL", "ROOM_STARTED", "ROOM_CLOSED", "SEAT_OCCUPIED", "SEAT_EMPTY", "SEAT_NOT_OWNED", "ALREADY_IN_ROOM", "NOT_ROOM_OWNER", "NOT_ENOUGH_PLAYERS", "NOT_ALL_READY", "NOT_YOUR_TURN", "ILLEGAL_MOVE", "CARDS_NOT_OWNED", "CANNOT_PASS", "ROUND_NOT_PLAYING", "STALE_SEQ", "RULE_VERSION_MISMATCH", "RATE_LIMITED", "VOICE_QUOTA_EXCEEDED", "VOICE_UNAVAILABLE", "VALIDATION_FAILED", "IDEMPOTENT_REPLAY", "INTERNAL"];
export type ErrorCode = (typeof ERROR_CODES)[number];
export declare const ERROR_STATUS: Record<ErrorCode, number>;
export declare const errorResponseSchema: z.ZodObject<{
    error: z.ZodObject<{
        code: z.ZodString;
        message: z.ZodString;
        traceId: z.ZodString;
        details: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, "strip", z.ZodTypeAny, {
        code: string;
        message: string;
        traceId: string;
        details?: Record<string, unknown> | undefined;
    }, {
        code: string;
        message: string;
        traceId: string;
        details?: Record<string, unknown> | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    error: {
        code: string;
        message: string;
        traceId: string;
        details?: Record<string, unknown> | undefined;
    };
}, {
    error: {
        code: string;
        message: string;
        traceId: string;
        details?: Record<string, unknown> | undefined;
    };
}>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
//# sourceMappingURL=errors.d.ts.map