import { Controller, Get } from '@nestjs/common';
import type { AiProfileDto, BgmPresetDto } from '@6chong/protocol';
import { Public } from '../../common/auth.decorators';
import { AI_PROFILES, toAiProfileDto } from '../game/ai-profiles';

/**
 * 曲库与 AI 人设。BGM 目前由客户端 WebAudio 程序化生成（无版权风险、离线可用），
 * 这里只下发元数据；接入正式曲库时把 url 换成 CDN 地址即可（license 字段必填）。
 */
const BGM_PRESETS: BgmPresetDto[] = [
  {
    id: 'preset-night',
    name: '夜航',
    defaultVolume: 62,
    tracks: [
      {
        id: 'track-night-lounge',
        title: '夜航 · 轻松',
        url: '',
        durationMs: 96_000,
        scene: 'lobby',
        tags: ['lofi', 'warm'],
        license: 'placeholder: 程序化生成，无第三方版权',
      },
      {
        id: 'track-night-focus',
        title: '夜航 · 专注',
        url: '',
        durationMs: 96_000,
        scene: 'playing',
        tags: ['lofi', 'focus'],
        license: 'placeholder: 程序化生成，无第三方版权',
      },
    ],
  },
  {
    id: 'preset-bamboo',
    name: '竹影',
    defaultVolume: 55,
    tracks: [
      {
        id: 'track-bamboo-guzheng',
        title: '竹影 · 国风',
        url: '',
        durationMs: 108_000,
        scene: 'playing',
        tags: ['guofeng', 'calm'],
        license: 'placeholder: 程序化生成，无第三方版权',
      },
    ],
  },
  {
    id: 'preset-tension',
    name: '局里',
    defaultVolume: 48,
    tracks: [
      {
        id: 'track-tension-pulse',
        title: '局里 · 紧张',
        url: '',
        durationMs: 84_000,
        scene: 'playing',
        tags: ['tense', 'pulse'],
        license: 'placeholder: 程序化生成，无第三方版权',
      },
    ],
  },
];

@Controller()
export class MediaController {
  @Public()
  @Get('bgm/presets')
  presets(): { items: BgmPresetDto[] } {
    return { items: BGM_PRESETS };
  }

  @Public()
  @Get('ai/profiles')
  aiProfiles(): { items: AiProfileDto[] } {
    return { items: AI_PROFILES.map(toAiProfileDto) };
  }
}
