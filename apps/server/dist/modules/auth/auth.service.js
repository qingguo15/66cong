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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var AuthService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const shared_1 = require("@6chong/shared");
const config_1 = require("../../common/config");
const errors_1 = require("../../common/errors");
const user_service_1 = require("../user/user.service");
let AuthService = AuthService_1 = class AuthService {
    constructor(config, users) {
        this.config = config;
        this.users = users;
        this.logger = new common_1.Logger(AuthService_1.name);
        this.cache = new Map();
    }
    setCache(key, value, ttlSec) {
        this.cache.set(key, { value, expiresAt: Date.now() + ttlSec * 1000, consumed: false });
    }
    takeCache(key) {
        const entry = this.cache.get(key);
        if (!entry)
            return null;
        if (entry.expiresAt < Date.now() || entry.consumed) {
            this.cache.delete(key);
            return null;
        }
        entry.consumed = true;
        return entry.value;
    }
    peekCache(key) {
        const entry = this.cache.get(key);
        if (!entry || entry.expiresAt < Date.now())
            return null;
        return entry.value;
    }
    issueTokens(user) {
        const access = jsonwebtoken_1.default.sign({ sub: user.id, nick: user.nickname, guest: user.isGuest, typ: 'access' }, this.config.accessSecret, { expiresIn: this.config.JWT_ACCESS_TTL_SEC });
        const refresh = jsonwebtoken_1.default.sign({ sub: user.id, typ: 'refresh', jti: (0, shared_1.createId)() }, this.config.refreshSecret, { expiresIn: this.config.JWT_REFRESH_TTL_SEC });
        return { accessToken: access, refreshToken: refresh };
    }
    verifyAccess(token) {
        try {
            const payload = jsonwebtoken_1.default.verify(token, this.config.accessSecret);
            if (payload.typ !== 'access')
                throw new Error('wrong token type');
            return { userId: payload.sub, nickname: payload.nick, isGuest: payload.guest };
        }
        catch {
            (0, errors_1.fail)('UNAUTHORIZED', '登录状态失效，请重新登录');
        }
    }
    async refresh(refreshToken) {
        let payload;
        try {
            payload = jsonwebtoken_1.default.verify(refreshToken, this.config.refreshSecret);
            if (payload.typ !== 'refresh')
                throw new Error('wrong token type');
        }
        catch {
            (0, errors_1.fail)('UNAUTHORIZED', '刷新令牌无效');
        }
        const user = await this.users.findById(payload.sub);
        if (!user)
            (0, errors_1.fail)('UNAUTHORIZED', '用户不存在');
        return this.issueTokens(user);
    }
    async guestLogin(deviceId, nickname) {
        const user = await this.users.ensureGuest(deviceId, nickname);
        return { tokens: this.issueTokens(user), user };
    }
    sendSmsCode(phone) {
        const code = String(Math.floor(100000 + Math.random() * 900000));
        this.setCache(`sms:${phone}`, code, 300);
        this.logger.log(`短信验证码（mock provider）phone=${maskPhone(phone)} code=${code}`);
        return this.config.isProduction ? {} : { devCode: code };
    }
    async smsLogin(phone, code, nickname) {
        const expected = this.peekCache(`sms:${phone}`);
        if (!expected || expected !== code) {
            (0, errors_1.fail)('UNAUTHORIZED', '验证码错误或已过期');
        }
        this.cache.delete(`sms:${phone}`);
        const user = await this.users.ensurePhoneUser(phone, nickname);
        return { tokens: this.issueTokens(user), user };
    }
    issueWsTicket(userId) {
        const ticket = (0, shared_1.createId)();
        this.setCache(`ws:${ticket}`, userId, 30);
        return ticket;
    }
    consumeWsTicket(ticket) {
        const userId = this.takeCache(`ws:${ticket}`);
        if (!userId)
            (0, errors_1.fail)('WS_TICKET_INVALID', 'WS 票据无效或已过期');
        return userId;
    }
    /** 单测/冒烟专用：生成固定验证码，避免读取日志。 */
    peekSmsCode(phone) {
        return this.peekCache(`sms:${phone}`);
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = AuthService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(config_1.APP_CONFIG)),
    __metadata("design:paramtypes", [Object, user_service_1.UserService])
], AuthService);
function maskPhone(phone) {
    return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}
//# sourceMappingURL=auth.service.js.map