import { Global, Module } from '@nestjs/common';
import { AppLogger } from './logger.service';
import { PersistenceService } from './persistence/persistence.service';
import { SnapshotService } from './snapshot.service';

@Global()
@Module({
  providers: [PersistenceService, SnapshotService, AppLogger],
  exports: [PersistenceService, SnapshotService, AppLogger],
})
export class InfraModule {}
