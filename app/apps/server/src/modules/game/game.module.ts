import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RoomController } from '../room/room.controller';
import { GameGateway } from './game.gateway';
import { RoomManager } from './room-manager';

@Module({
  imports: [AuthModule],
  controllers: [RoomController],
  providers: [RoomManager, GameGateway],
  exports: [RoomManager],
})
export class GameModule {}
