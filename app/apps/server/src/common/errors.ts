import type { ErrorCode } from '@6chong/protocol';
import { ERROR_STATUS } from '@6chong/protocol';

/** 业务错误：统一携带错误码，由全局过滤器转成 02 文档的错误响应体。 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }

  get status(): number {
    return ERROR_STATUS[this.code] ?? 500;
  }
}

export function fail(code: ErrorCode, message: string, details?: Record<string, unknown>): never {
  throw new AppError(code, message, details);
}
