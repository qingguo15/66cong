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
exports.AuthController = void 0;
exports.toUserDto = toUserDto;
const common_1 = require("@nestjs/common");
const protocol_1 = require("@6chong/protocol");
const auth_decorators_1 = require("../../common/auth.decorators");
const auth_service_1 = require("./auth.service");
let AuthController = class AuthController {
    constructor(auth) {
        this.auth = auth;
    }
    async guest(body) {
        const input = protocol_1.authGuestSchema.parse(body);
        const { tokens, user } = await this.auth.guestLogin(input.deviceId, input.nickname);
        return { ...tokens, user: toUserDto(user) };
    }
    smsCode(body) {
        const input = protocol_1.authSmsCodeSchema.parse(body);
        this.auth.sendSmsCode(input.phone);
    }
    async smsLogin(body) {
        const input = protocol_1.authSmsLoginSchema.parse(body);
        const { tokens, user } = await this.auth.smsLogin(input.phone, input.code, input.nickname);
        return { ...tokens, user: toUserDto(user) };
    }
    async refresh(body) {
        const input = protocol_1.refreshTokenSchema.parse(body);
        return this.auth.refresh(input.refreshToken);
    }
    logout(_user) {
        // 无状态 JWT：access 到期自然失效；refresh 旋转（多端踢出在 E1 后续接入 Redis 黑名单）
    }
    wsTicket(user) {
        return { ticket: this.auth.issueWsTicket(user.userId), expiresIn: 30 };
    }
};
exports.AuthController = AuthController;
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('auth/guest'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "guest", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('auth/sms/code'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "smsCode", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('auth/sms/login'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "smsLogin", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('auth/refresh'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "refresh", null);
__decorate([
    (0, common_1.Post)('auth/logout'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "logout", null);
__decorate([
    (0, common_1.Post)('ws/ticket'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Object)
], AuthController.prototype, "wsTicket", null);
exports.AuthController = AuthController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [auth_service_1.AuthService])
], AuthController);
function toUserDto(user) {
    return {
        id: user.id,
        nickname: user.nickname,
        avatarUrl: user.avatarUrl,
        realnameStatus: user.realnameStatus,
        isGuest: user.isGuest,
    };
}
//# sourceMappingURL=auth.controller.js.map