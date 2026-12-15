import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { voiceUtteranceSchema } from '@6chong/protocol';
import { CurrentUser } from '../../common/auth.decorators';
import { AppError } from '../../common/errors';
import type { Principal } from '../auth/auth.service';

/**
 * 语音接入（E6 可替换实现）。
 * 当前可用方案：客户端 Web Speech API 做 ASR，文本经 WS `voice.text` 进意图解析；
 * 服务端只提供票据与纯文本试跑接口，不接收音频。接入云 ASR 时替换 /voice/audio 即可。
 */
@Controller('voice')
export class VoiceController {
  @Post('ticket')
  @HttpCode(200)
  ticket(@CurrentUser() user: Principal): {
    provider: string;
    token: string;
    expiresIn: number;
    mode: 'client_asr';
  } {
    return {
      provider: 'client-web-speech',
      token: `local-${user.userId.slice(0, 8)}`,
      expiresIn: 300,
      mode: 'client_asr',
    };
  }

  @Post('audio')
  @HttpCode(503)
  audio(): never {
    throw new AppError('VOICE_UNAVAILABLE', '暂未接入云 ASR，请使用客户端语音识别或文字指令', {
      fallback: 'voice.text',
    });
  }

  @Post('utterance')
  @HttpCode(200)
  utterance(@Body() body: unknown): { accepted: true; text: string; confidence: number } {
    const input = voiceUtteranceSchema.parse(body);
    return { accepted: true, text: input.text, confidence: input.confidence };
  }
}
