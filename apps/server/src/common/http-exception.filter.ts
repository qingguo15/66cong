import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ZodError } from 'zod';
import type { FastifyReply } from 'fastify';
import { createId } from '@6chong/shared';
import { AppError } from './errors';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const reply = ctx.getResponse<FastifyReply>();
    const traceId = createId();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL';
    let message = '服务异常，请稍后重试';
    let details: Record<string, unknown> | undefined;

    if (exception instanceof AppError) {
      status = exception.status;
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof ZodError) {
      status = HttpStatus.BAD_REQUEST;
      code = 'VALIDATION_FAILED';
      message = '参数校验失败';
      details = { issues: exception.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'string') message = response;
      else if (typeof response === 'object' && response !== null) {
        const body = response as { message?: string | string[] };
        message = Array.isArray(body.message) ? body.message.join('; ') : body.message ?? message;
      }
      code = status === 404 ? 'ROOM_NOT_FOUND' : status === 401 ? 'UNAUTHORIZED' : 'VALIDATION_FAILED';
    }

    if (status >= 500) {
      this.logger.error(
        `[${traceId}] ${exception instanceof Error ? exception.stack : String(exception)}`,
      );
    }

    if (reply.sent) return;
    void reply.status(status).send({ error: { code, message, traceId, details } });
  }
}
