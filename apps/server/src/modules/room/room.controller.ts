import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  aiSeatSchema,
  createRoomSchema,
  joinRoomSchema,
  readySchema,
  sitSchema,
  updateRoomSettingsSchema,
  type RoomDto,
} from '@6chong/protocol';
import { CurrentUser } from '../../common/auth.decorators';
import type { Principal } from '../auth/auth.service';
import { RoomManager } from '../game/room-manager';

@Controller('rooms')
export class RoomController {
  constructor(private readonly manager: RoomManager) {}

  @Post()
  @HttpCode(201)
  async create(@CurrentUser() user: Principal, @Body() body: unknown): Promise<RoomDto> {
    const input = createRoomSchema.parse(body ?? {});
    const actor = await this.manager.createRoom(user, input);
    return actor.toRoomDto();
  }

  @Get('by-code/:code')
  byCode(@Param('code') code: string): RoomDto {
    return this.manager.getActor(code).toRoomDto();
  }

  @Get(':idOrCode')
  detail(@Param('idOrCode') idOrCode: string): RoomDto {
    return this.manager.getActor(idOrCode).toRoomDto();
  }

  @Post(':idOrCode/join')
  @HttpCode(200)
  async join(
    @CurrentUser() user: Principal,
    @Param('idOrCode') idOrCode: string,
    @Body() body: unknown,
  ): Promise<RoomDto> {
    const input = joinRoomSchema.parse(body ?? {});
    const actor = await this.manager.join(idOrCode, user, input.seatNo);
    return actor.toRoomDto();
  }

  @Post(':idOrCode/leave')
  @HttpCode(204)
  async leave(@CurrentUser() user: Principal, @Param('idOrCode') idOrCode: string): Promise<void> {
    await this.manager.leave(idOrCode, user);
  }

  @Post(':idOrCode/seats/:seatNo/sit')
  @HttpCode(200)
  async sit(
    @CurrentUser() user: Principal,
    @Param('idOrCode') idOrCode: string,
    @Param('seatNo') seatNo: string,
  ): Promise<RoomDto> {
    const { seatNo: parsed } = sitSchema.parse({ seatNo: Number(seatNo) });
    const actor = await this.manager.sit(idOrCode, user, parsed);
    return actor.toRoomDto();
  }

  @Post(':idOrCode/seats/:seatNo/stand')
  @HttpCode(204)
  async stand(
    @CurrentUser() user: Principal,
    @Param('idOrCode') idOrCode: string,
    @Param('seatNo') _seatNo: string,
  ): Promise<void> {
    await this.manager.stand(idOrCode, user);
  }

  @Post(':idOrCode/seats/:seatNo/ai')
  @HttpCode(200)
  async aiSeat(
    @CurrentUser() user: Principal,
    @Param('idOrCode') idOrCode: string,
    @Param('seatNo') seatNo: string,
    @Body() body: unknown,
  ): Promise<RoomDto> {
    const input = aiSeatSchema.parse(body ?? {});
    const actor = await this.manager.fillAi(idOrCode, user, Number(seatNo), input.action, input.aiProfileId);
    return actor.toRoomDto();
  }

  @Post(':idOrCode/seats/:seatNo/takeover')
  @HttpCode(200)
  async takeover(
    @CurrentUser() user: Principal,
    @Param('idOrCode') idOrCode: string,
    @Param('seatNo') seatNo: string,
  ): Promise<RoomDto> {
    const { seatNo: parsed } = sitSchema.parse({ seatNo: Number(seatNo) });
    const { actor } = await this.manager.takeover(idOrCode, user, parsed);
    return actor.toRoomDto();
  }

  @Post(':idOrCode/seats/:seatNo/kick')
  @HttpCode(204)
  async kick(
    @CurrentUser() user: Principal,
    @Param('idOrCode') idOrCode: string,
    @Param('seatNo') seatNo: string,
  ): Promise<void> {
    const { seatNo: parsed } = sitSchema.parse({ seatNo: Number(seatNo) });
    await this.manager.kick(idOrCode, user, parsed);
  }

  @Post(':idOrCode/owner')
  @HttpCode(200)
  async transferOwner(
    @CurrentUser() user: Principal,
    @Param('idOrCode') idOrCode: string,
    @Body() body: unknown,
  ): Promise<RoomDto> {
    const input = sitSchema.parse({ seatNo: Number((body as { seatNo?: unknown })?.seatNo) });
    const actor = await this.manager.transferOwner(idOrCode, user, input.seatNo);
    return actor.toRoomDto();
  }

  @Post(':idOrCode/ready')
  @HttpCode(204)
  async ready(
    @CurrentUser() user: Principal,
    @Param('idOrCode') idOrCode: string,
    @Body() body: unknown,
  ): Promise<void> {
    const input = readySchema.parse(body ?? {});
    await this.manager.getActor(idOrCode).ready(user, input.ready);
  }

  @Post(':idOrCode/start')
  @HttpCode(200)
  async start(@CurrentUser() user: Principal, @Param('idOrCode') idOrCode: string): Promise<RoomDto> {
    const actor = this.manager.getActor(idOrCode);
    await actor.start(user);
    return actor.toRoomDto();
  }

  @Patch(':idOrCode/settings')
  async settings(
    @CurrentUser() user: Principal,
    @Param('idOrCode') idOrCode: string,
    @Body() body: unknown,
  ): Promise<RoomDto> {
    const input = updateRoomSettingsSchema.parse(body ?? {});
    const actor = this.manager.getActor(idOrCode);
    await actor.updateSettings(user, input);
    return actor.toRoomDto();
  }

  @Post(':idOrCode/dissolve')
  @HttpCode(204)
  async dissolve(
    @CurrentUser() user: Principal,
    @Param('idOrCode') idOrCode: string,
  ): Promise<void> {
    await this.manager.getActor(idOrCode).dissolve(user);
  }
}
