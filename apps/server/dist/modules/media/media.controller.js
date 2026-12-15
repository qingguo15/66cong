"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MediaController = void 0;
const common_1 = require("@nestjs/common");
const auth_decorators_1 = require("../../common/auth.decorators");
const ai_profiles_1 = require("../game/ai-profiles");
/**
 * 曲库与 AI 人设。BGM 目前由客户端 WebAudio 程序化生成（无版权风险、离线可用），
 * 这里只下发元数据；接入正式曲库时把 url 换成 CDN 地址即可（license 字段必填）。
 */
const BGM_PRESETS = [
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
let MediaController = class MediaController {
    presets() {
        return { items: BGM_PRESETS };
    }
    aiProfiles() {
        return { items: ai_profiles_1.AI_PROFILES.map(ai_profiles_1.toAiProfileDto) };
    }
};
exports.MediaController = MediaController;
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Get)('bgm/presets'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Object)
], MediaController.prototype, "presets", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Get)('ai/profiles'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Object)
], MediaController.prototype, "aiProfiles", null);
exports.MediaController = MediaController = __decorate([
    (0, common_1.Controller)()
], MediaController);
//# sourceMappingURL=media.controller.js.map