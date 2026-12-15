import { Inject, Injectable, Logger } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { createId } from '@6chong/shared';
import { APP_CONFIG, type AppConfig } from '../../common/config';
import { fail } from '../../common/errors';
import type { UserRecord } from '../../infra/persistence/types';
import { UserService } from '../user/user.service';

export type Principal = {
  userId: string;
  nickname: string;
  isGuest: boolean;
};

export type TokenPair = {
  accessToken: string;
  refreshToken: string;
};

type AccessPayload = { sub: string; nick: string; guest: boolean; typ: 'access' };
type RefreshPayload = { sub: string; typ: 'refresh'; jti: string };

/** 短时缓存：验证码 / WS 票据 / 刷新令牌旋转黑名单。单实例内存，多实例需换 Redis。 */
type CacheEntry = { value: string; expiresAt: number; consumed: boolean };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly users: UserService,
  ) {}

  private setCache(key: string, value: string, ttlSec: number): void {
    this.cache.set(key, { value, expiresAt: Date.now() + ttlSec * 1000, consumed: false });
  }

  private takeCache(key: string): string | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt < Date.now() || entry.consumed) {
      this.cache.delete(key);
      return null;
    }
    entry.consumed = true;
    return entry.value;
  }

  private peekCache(key: string): string | null {
    const entry = this.cache.get(key);
    if (!entry || entry.expiresAt < Date.now()) return null;
    return entry.value;
  }

  issueTokens(user: UserRecord): TokenPair {
    const access = jwt.sign(
      { sub: user.id, nick: user.nickname, guest: user.isGuest, typ: 'access' } satisfies AccessPayload,
      this.config.accessSecret,
      { expiresIn: this.config.JWT_ACCESS_TTL_SEC },
    );
    const refresh = jwt.sign(
      { sub: user.id, typ: 'refresh', jti: createId() } satisfies RefreshPayload,
      this.config.refreshSecret,
      { expiresIn: this.config.JWT_REFRESH_TTL_SEC },
    );
    return { accessToken: access, refreshToken: refresh };
  }

  verifyAccess(token: string): Principal {
    try {
      const payload = jwt.verify(token, this.config.accessSecret) as AccessPayload;
      if (payload.typ !== 'access') throw new Error('wrong token type');
      return { userId: payload.sub, nickname: payload.nick, isGuest: payload.guest };
    } catch {
      fail('UNAUTHORIZED', '登录状态失效，请重新登录');
    }
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    let payload: RefreshPayload;
    try {
      payload = jwt.verify(refreshToken, this.config.refreshSecret) as RefreshPayload;
      if (payload.typ !== 'refresh') throw new Error('wrong token type');
    } catch {
      fail('UNAUTHORIZED', '刷新令牌无效');
    }
    const user = await this.users.findById(payload.sub);
    if (!user) fail('UNAUTHORIZED', '用户不存在');
    return this.issueTokens(user);
  }

  async guestLogin(deviceId: string, nickname?: string): Promise<{ tokens: TokenPair; user: UserRecord }> {
    const user = await this.users.ensureGuest(deviceId, nickname);
    return { tokens: this.issueTokens(user), user };
  }

  sendSmsCode(phone: string): { devCode?: string } {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    this.setCache(`sms:${phone}`, code, 300);
    this.logger.log(`短信验证码（mock provider）phone=${maskPhone(phone)} code=${code}`);
    return this.config.isProduction ? {} : { devCode: code };
  }

  async smsLogin(
    phone: string,
    code: string,
    nickname?: string,
  ): Promise<{ tokens: TokenPair; user: UserRecord }> {
    const expected = this.peekCache(`sms:${phone}`);
    if (!expected || expected !== code) {
      fail('UNAUTHORIZED', '验证码错误或已过期');
    }
    this.cache.delete(`sms:${phone}`);
    const user = await this.users.ensurePhoneUser(phone, nickname);
    return { tokens: this.issueTokens(user), user };
  }

  issueWsTicket(userId: string): string {
    const ticket = createId();
    this.setCache(`ws:${ticket}`, userId, 30);
    return ticket;
  }

  consumeWsTicket(ticket: string): string {
    const userId = this.takeCache(`ws:${ticket}`);
    if (!userId) fail('WS_TICKET_INVALID', 'WS 票据无效或已过期');
    return userId;
  }

  /** 单测/冒烟专用：生成固定验证码，避免读取日志。 */
  peekSmsCode(phone: string): string | null {
    return this.peekCache(`sms:${phone}`);
  }
}

function maskPhone(phone: string): string {
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}
