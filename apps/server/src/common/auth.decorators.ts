import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { Principal } from '../modules/auth/auth.service';

export const IS_PUBLIC_KEY = 'isPublic';

/** 标记无需登录的接口（登录、健康检查、曲库等）。 */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);

export type AuthedRequest = FastifyRequest & { user?: Principal };

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): Principal => {
  const request = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!request.user) throw new Error('CurrentUser 只能在鉴权接口使用');
  return request.user;
});
