import { Injectable } from '@nestjs/common';
import { createId } from '@6chong/shared';
import { PersistenceService } from '../../infra/persistence/persistence.service';
import type { UserRecord } from '../../infra/persistence/types';
import { AppError, fail } from '../../common/errors';

@Injectable()
export class UserService {
  constructor(private readonly persistence: PersistenceService) {}

  async findById(id: string): Promise<UserRecord | null> {
    return this.persistence.port.findUserById(id);
  }

  async requireById(id: string): Promise<UserRecord> {
    const user = await this.findById(id);
    if (!user) fail('UNAUTHORIZED', '用户不存在');
    return user;
  }

  async findByDevice(deviceId: string): Promise<UserRecord | null> {
    return this.persistence.port.findUserByDeviceId(deviceId);
  }

  async findByPhone(phone: string): Promise<UserRecord | null> {
    return this.persistence.port.findUserByPhone(phone);
  }

  async ensureGuest(deviceId: string, nickname?: string): Promise<UserRecord> {
    const existing = await this.findByDevice(deviceId);
    if (existing) return existing;
    return this.persistence.port.createUser({
      deviceId,
      nickname: nickname ?? `玩家${deviceId.slice(-4)}`,
      isGuest: true,
    });
  }

  async ensurePhoneUser(phone: string, nickname?: string): Promise<UserRecord> {
    const existing = await this.findByPhone(phone);
    if (existing) return existing;
    return this.persistence.port.createUser({
      phone,
      nickname: nickname ?? `玩家${phone.slice(-4)}`,
      isGuest: false,
    });
  }

  async update(
    id: string,
    patch: { nickname?: string; avatarUrl?: string },
  ): Promise<UserRecord> {
    const updated = await this.persistence.port.updateUser(id, patch);
    if (!updated) throw new AppError('UNAUTHORIZED', '用户不存在');
    return updated;
  }

  newId(): string {
    return createId();
  }
}
