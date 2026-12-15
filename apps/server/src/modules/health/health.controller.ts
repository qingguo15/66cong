import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/auth.decorators';
import { PersistenceService } from '../../infra/persistence/persistence.service';

const VERSION = process.env.APP_VERSION ?? '0.1.0';

@Controller()
export class HealthController {
  constructor(private readonly persistence: PersistenceService) {}

  @Public()
  @Get('healthz')
  health(): { status: 'ok'; uptimeSec: number } {
    return { status: 'ok', uptimeSec: Math.round(process.uptime()) };
  }

  /** 就绪探针如实反映降级：内存模式返回 degraded，K8s 只摘流量不重启。 */
  @Public()
  @Get('readyz')
  ready(): { status: 'ok' | 'degraded'; persistence: string; version: string } {
    const driver = this.persistence.driver;
    return {
      status: driver === 'postgres' ? 'ok' : 'degraded',
      persistence: driver,
      version: VERSION,
    };
  }

  @Public()
  @Get('version')
  version(): { version: string; commit: string } {
    return { version: VERSION, commit: process.env.GIT_COMMIT ?? 'dev' };
  }
}
