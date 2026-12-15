import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { VoiceController } from './voice.controller';

@Module({
  imports: [AuthModule],
  controllers: [VoiceController],
})
export class VoiceModule {}
