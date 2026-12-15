import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GameModule } from '../game/game.module';
import { MatchController } from './match.controller';
import { MatchService } from './match.service';

@Module({
  imports: [AuthModule, GameModule],
  controllers: [MatchController],
  providers: [MatchService],
})
export class MatchModule {}
