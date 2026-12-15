import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  authGuestSchema,
  authSmsCodeSchema,
  authSmsLoginSchema,
  refreshTokenSchema,
  type UserDto,
} from '@6chong/protocol';
import type { UserRecord } from '../../infra/persistence/types';
import { CurrentUser, Public } from '../../common/auth.decorators';
import type { Principal } from './auth.service';
import { AuthService } from './auth.service';

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('auth/guest')
  @HttpCode(200)
  async guest(@Body() body: unknown): Promise<{ accessToken: string; refreshToken: string; user: UserDto }> {
    const input = authGuestSchema.parse(body);
    const { tokens, user } = await this.auth.guestLogin(input.deviceId, input.nickname);
    return { ...tokens, user: toUserDto(user) };
  }

  @Public()
  @Post('auth/sms/code')
  @HttpCode(204)
  smsCode(@Body() body: unknown): void {
    const input = authSmsCodeSchema.parse(body);
    this.auth.sendSmsCode(input.phone);
  }

  @Public()
  @Post('auth/sms/login')
  @HttpCode(200)
  async smsLogin(@Body() body: unknown): Promise<{ accessToken: string; refreshToken: string; user: UserDto }> {
    const input = authSmsLoginSchema.parse(body);
    const { tokens, user } = await this.auth.smsLogin(input.phone, input.code, input.nickname);
    return { ...tokens, user: toUserDto(user) };
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(@Body() body: unknown): Promise<{ accessToken: string; refreshToken: string }> {
    const input = refreshTokenSchema.parse(body);
    return this.auth.refresh(input.refreshToken);
  }

  @Post('auth/logout')
  @HttpCode(204)
  logout(@CurrentUser() _user: Principal): void {
    // 无状态 JWT：access 到期自然失效；refresh 旋转（多端踢出在 E1 后续接入 Redis 黑名单）
  }

  @Post('ws/ticket')
  @HttpCode(200)
  wsTicket(@CurrentUser() user: Principal): { ticket: string; expiresIn: number } {
    return { ticket: this.auth.issueWsTicket(user.userId), expiresIn: 30 };
  }
}

export function toUserDto(user: UserRecord): UserDto {
  return {
    id: user.id,
    nickname: user.nickname,
    avatarUrl: user.avatarUrl,
    realnameStatus: user.realnameStatus,
    isGuest: user.isGuest,
  };
}
