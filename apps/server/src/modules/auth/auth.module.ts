import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth.guard';
import { UserController } from '../user/user.controller';
import { UserService } from '../user/user.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  controllers: [AuthController, UserController],
  providers: [AuthService, UserService, AuthGuard],
  exports: [AuthService, UserService, AuthGuard],
})
export class AuthModule {}
