import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../common/config';
import { MemoryPersistence } from './memory';
import { PostgresPersistence } from './postgres';
import type { PersistencePort } from './types';

@Injectable()
export class PersistenceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PersistenceService.name);
  port: PersistencePort;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.port =
      config.persistence === 'postgres' && config.DATABASE_URL
        ? new PostgresPersistence(config.DATABASE_URL)
        : new MemoryPersistence();
  }

  get driver(): 'memory' | 'postgres' {
    return this.port.driver;
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.port.init();
      this.logger.log(`persistence driver=${this.port.driver}`);
    } catch (error) {
      if (this.config.isProduction) throw error;
      // 本地没有 PG 时降级为内存，保证 `pnpm dev` 一键可跑；/readyz 会如实反映。
      this.logger.warn(`PostgreSQL 不可用，降级内存存储: ${String(error)}`);
      this.port = new MemoryPersistence();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.port.close();
  }
}
