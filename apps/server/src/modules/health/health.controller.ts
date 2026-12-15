import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/auth.decorators';
import { PersistenceService } from '../../infra/persistence/persistence.service';
import { SnapshotService } from '../../infra/snapshot.service';

const VERSION = process.env.APP_VERSION ?? '0.1.0';

@Controller()
export class HealthController {
  constructor(
    private readonly persistence: PersistenceService,
    private readonly snapshots: SnapshotService,
  ) {}

  @Public()
  @Get('healthz')
  health(): { status: 'ok'; uptimeSec: number } {
    return { status: 'ok', uptimeSec: Math.round(process.uptime()) };
  }

  /** 就绪探针如实反映降级：内存实现返回 degraded，K8s 只摘流量不重启。 */
  @Public()
  @Get('readyz')
  ready(): {
    status: 'ok' | 'degraded';
    persistence: string;
    snapshots: string;
    version: string;
  } {
    const driver = this.persistence.driver;
    const snapshots = this.snapshots.driver;
    return {
      status: driver === 'postgres' && snapshots === 'redis' ? 'ok' : 'degraded',
      persistence: driver,
      snapshots,
      version: VERSION,
    };
  }

  @Public()
  @Get('version')
  version(): { version: string; commit: string } {
    return { version: VERSION, commit: process.env.GIT_COMMIT ?? 'dev' };
  }
}
