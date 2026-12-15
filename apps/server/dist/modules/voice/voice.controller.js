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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.VoiceController = void 0;
const common_1 = require("@nestjs/common");
const protocol_1 = require("@6chong/protocol");
const auth_decorators_1 = require("../../common/auth.decorators");
const errors_1 = require("../../common/errors");
/**
 * 语音接入（E6 可替换实现）。
 * 当前可用方案：客户端 Web Speech API 做 ASR，文本经 WS `voice.text` 进意图解析；
 * 服务端只提供票据与纯文本试跑接口，不接收音频。接入云 ASR 时替换 /voice/audio 即可。
 */
let VoiceController = class VoiceController {
    ticket(user) {
        return {
            provider: 'client-web-speech',
            token: `local-${user.userId.slice(0, 8)}`,
            expiresIn: 300,
            mode: 'client_asr',
        };
    }
    audio() {
        throw new errors_1.AppError('VOICE_UNAVAILABLE', '暂未接入云 ASR，请使用客户端语音识别或文字指令', {
            fallback: 'voice.text',
        });
    }
    utterance(body) {
        const input = protocol_1.voiceUtteranceSchema.parse(body);
        return { accepted: true, text: input.text, confidence: input.confidence };
    }
};
exports.VoiceController = VoiceController;
__decorate([
    (0, common_1.Post)('ticket'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Object)
], VoiceController.prototype, "ticket", null);
__decorate([
    (0, common_1.Post)('audio'),
    (0, common_1.HttpCode)(503),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], VoiceController.prototype, "audio", null);
__decorate([
    (0, common_1.Post)('utterance'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Object)
], VoiceController.prototype, "utterance", null);
exports.VoiceController = VoiceController = __decorate([
    (0, common_1.Controller)('voice')
], VoiceController);
//# sourceMappingURL=voice.controller.js.map