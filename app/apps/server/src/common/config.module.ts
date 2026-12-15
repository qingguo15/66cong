import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, loadConfig } from './config';

/** 全局配置：启动时校验环境变量，缺项直接退出（fail fast）。 */
@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }],
  exports: [APP_CONFIG],
})
export class AppConfigModule {}
