import { Body, Controller, Get, Patch } from '@nestjs/common';
import { updateUserSchema, type UserDto } from '@6chong/protocol';
import { CurrentUser } from '../../common/auth.decorators';
import { toUserDto } from '../auth/auth.controller';
import type { Principal } from '../auth/auth.service';
import { UserService } from './user.service';

@Controller('users')
export class UserController {
  constructor(private readonly users: UserService) {}

  @Get('me')
  async me(@CurrentUser() principal: Principal): Promise<UserDto> {
    return toUserDto(await this.users.requireById(principal.userId));
  }

  @Patch('me')
  async update(@CurrentUser() principal: Principal, @Body() body: unknown): Promise<UserDto> {
    const patch = updateUserSchema.parse(body);
    return toUserDto(await this.users.update(principal.userId, patch));
  }
}
