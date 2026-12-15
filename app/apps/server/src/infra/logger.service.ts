import { Inject, Injectable } from '@nestjs/common';
import pino, { type Logger as PinoLogger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../common/config';

/** 结构化日志（pino JSON），按 roomId/matchId/traceId 串联，便于 Loki 检索。 */
@Injectable()
export class AppLogger {
  private readonly root: PinoLogger;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.root = pino({
      level: config.LOG_LEVEL,
      base: { service: '6chong-api', env: config.NODE_ENV },
      timestamp: pino.stdTimeFunctions.isoTime,
    });
  }

  child(bindings: Record<string, unknown>): PinoLogger {
    return this.root.child(bindings);
  }

  info(bindings: Record<string, unknown>, message: string): void {
    this.root.info(bindings, message);
  }

  warn(bindings: Record<string, unknown>, message: string): void {
    this.root.warn(bindings, message);
  }

  error(bindings: Record<string, unknown>, message: string): void {
    this.root.error(bindings, message);
  }
}
