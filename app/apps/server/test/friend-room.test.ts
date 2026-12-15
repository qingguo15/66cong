import { afterEach, describe, expect, it } from 'vitest';
import type { CreateRoomInput } from '@6chong/protocol';
import { MAX_SEATS } from '@6chong/shared';
import { loadConfig } from '../src/common/config';
import { AppLogger } from '../src/infra/logger.service';
import { PersistenceService } from '../src/infra/persistence/persistence.service';
import { SnapshotService } from '../src/infra/snapshot.service';
import { RoomManager } from '../src/modules/game/room-manager';
import type { Principal } from '../src/modules/auth/auth.service';

const config = loadConfig({ NODE_ENV: 'test', OWNER_TRANSFER_MS: '40' });
const persistence = new PersistenceService(config);
const snapshots = new SnapshotService(config);
const logger = new AppLogger(config);

const users: Principal[] = Array.from({ length: MAX_SEATS }, (_, seat) => ({
  userId: `00000000-0000-4000-8000-00000000020${seat}`,
  nickname: `好友${seat}`,
  isGuest: true,
}));

let manager: RoomManager | null = null;

function buildManager(): RoomManager {
  manager = new RoomManager(config, persistence, snapshots, logger);
  return manager;
}

const roomInput: CreateRoomInput = {
  mode: 'multi',
  playerCount: MAX_SEATS,
  plannedRounds: 2,
  baseScore: 1,
  aiFill: true,
  allowVoice: true,
  aiLevel: 'skilled',
  ruleSetId: 'shenyang-liuchong',
  ruleVersion: '1.0.0',
};

async function createStartedRoom(): Promise<{
  mgr: RoomManager;
  code: string;
  roomId: string;
}> {
  const mgr = buildManager();
  const actor = await mgr.createRoom(users[0], roomInput);
  const code = actor.state.code;
  // 第二个真人通过房号加入并准备
  await mgr.join(code, users[1]);
  await actor.ready(users[1], true);
  // 其余 4 个空位由房主 AI 补位
  for (let seat = 2; seat < MAX_SEATS; seat += 1) {
    await mgr.fillAi(code, users[0], seat, 'fill');
  }
  await actor.start(users[0]);
  return { mgr, code, roomId: actor.state.id };
}

afterEach(() => {
  manager?.onModuleDestroy();
  manager = null;
});

describe('好友房（M2）', () => {
  it('房主建房生成房号，第二名真人用邀请码加入，AI 补位后开局', async () => {
    const mgr = buildManager();
    const actor = await mgr.createRoom(users[0], roomInput);
    expect(actor.state.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(actor.snapshot(null).room.minHumans).toBe(2);

    // 邀请码预览 + 加入
    const preview = mgr.getActor(actor.state.code);
    expect(preview.roomId).toBe(actor.roomId);
    await mgr.join(actor.state.code, users[1]);
    expect(actor.seatOfUser(users[1].userId)?.seatNo).toBe(1);
    expect(mgr.roomIdOfUser(users[1].userId)).toBe(actor.roomId);

    await actor.ready(users[1], true);
    for (let seat = 2; seat < MAX_SEATS; seat += 1) {
      await mgr.fillAi(actor.state.code, users[0], seat, 'fill');
    }
    await actor.start(users[0]);

    expect(actor.state.status).toBe('PLAYING');
    expect(actor.state.matchId).not.toBeNull();
    expect(actor.snapshot(null).seats.filter((s) => s.occupantType === 'human')).toHaveLength(2);
    expect(actor.snapshot(null).seats.filter((s) => s.occupantType === 'ai')).toHaveLength(4);
  });

  it('只有 1 名真人时即使 AI 补满也不能开局', async () => {
    const mgr = buildManager();
    const actor = await mgr.createRoom(users[0], roomInput);
    for (let seat = 1; seat < MAX_SEATS; seat += 1) {
      await mgr.fillAi(actor.state.code, users[0], seat, 'fill');
    }
    await expect(actor.start(users[0])).rejects.toMatchObject({ code: 'NOT_ENOUGH_PLAYERS' });
  });

  it('等待态换座：从空位换到另一个空位，原座位被清空', async () => {
    const mgr = buildManager();
    const actor = await mgr.createRoom(users[0], roomInput);
    await mgr.join(actor.state.code, users[1]);
    await mgr.sit(actor.state.code, users[1], 4);

    expect(actor.seatOfUser(users[1].userId)?.seatNo).toBe(4);
    expect(actor.snapshot(null).seats[1].occupantType).toBe('empty');
  });

  it('等待态可直接接管 AI 座位（立即生效，累计分保留）', async () => {
    const mgr = buildManager();
    const actor = await mgr.createRoom(users[0], roomInput);
    for (let seat = 1; seat < MAX_SEATS; seat += 1) {
      await mgr.fillAi(actor.state.code, users[0], seat, 'fill');
    }
    actor.state.scores[2] = 5;
    const result = await mgr.takeover(actor.state.code, users[1], 2);

    expect(result.mode).toBe('immediate');
    expect(actor.snapshot(null).seats[2].occupantType).toBe('human');
    expect(actor.snapshot(null).seats[2].userId).toBe(users[1].userId);
    expect(actor.snapshot(null).seats[2].totalPoints).toBe(5);
    expect(mgr.roomIdOfUser(users[1].userId)).toBe(actor.roomId);
  });

  it('对局中接管 AI 座位：下一轮生效，保留累计分，未生效前仍是 AI', async () => {
    const { mgr, code } = await createStartedRoom();
    const actor = mgr.getActor(code);

    // 中途进房观战（不占座）
    await mgr.join(code, users[2]);
    expect(actor.seatOfUser(users[2].userId)).toBeNull();

    actor.state.scores[3] = 7;
    const result = await mgr.takeover(code, users[2], 3);
    expect(result.mode).toBe('pending');
    const before = actor.snapshot(null).seats[3];
    expect(before.occupantType).toBe('ai');
    expect(before.pendingTakeover?.userId).toBe(users[2].userId);
    expect(before.pendingTakeover?.effectiveRound).toBe(actor.state.roundNo + 1);

    // 模拟下一轮开始前的接管落地
    (actor as unknown as { applyPendingTakeovers: () => void }).applyPendingTakeovers();
    const after = actor.snapshot(null).seats[3];
    expect(after.occupantType).toBe('human');
    expect(after.userId).toBe(users[2].userId);
    expect(after.totalPoints).toBe(7);
    expect(after.pendingTakeover).toBeNull();
    expect(actor.seatOfUser(users[2].userId)?.seatNo).toBe(3);
  });

  it('接管申请可撤销：申请后离房，座位恢复为纯 AI', async () => {
    const { mgr, code } = await createStartedRoom();
    const actor = mgr.getActor(code);
    await mgr.join(code, users[2]);
    await mgr.takeover(code, users[2], 4);
    expect(actor.snapshot(null).seats[4].pendingTakeover?.userId).toBe(users[2].userId);

    await mgr.leave(code, users[2]);
    expect(actor.snapshot(null).seats[4].pendingTakeover).toBeNull();
    expect(mgr.roomIdOfUser(users[2].userId)).toBeNull();
  });

  it('断线重连：座位状态可恢复，待生效接管不丢失', async () => {
    const { mgr, code } = await createStartedRoom();
    const actor = mgr.getActor(code);
    await mgr.join(code, users[2]);
    await mgr.takeover(code, users[2], 5);

    await actor.markDisconnected(users[1].userId);
    expect(actor.snapshot(null).seats[1].online).toBe(false);
    expect(actor.snapshot(null).seats[5].pendingTakeover?.userId).toBe(users[2].userId);

    await actor.markConnected(users[1].userId);
    expect(actor.snapshot(null).seats[1].online).toBe(true);
    expect(actor.snapshot(null).seats[5].pendingTakeover?.userId).toBe(users[2].userId);
  });

  it('房主踢人：等待态清座并解除房间绑定', async () => {
    const mgr = buildManager();
    const actor = await mgr.createRoom(users[0], roomInput);
    await mgr.join(actor.state.code, users[1]);
    await mgr.kick(actor.state.code, users[0], 1);

    expect(actor.snapshot(null).seats[1].occupantType).toBe('empty');
    expect(mgr.roomIdOfUser(users[1].userId)).toBeNull();
    await expect(mgr.kick(actor.state.code, users[1], 0)).rejects.toMatchObject({
      code: 'NOT_ROOM_OWNER',
    });
  });

  it('对局中踢人：该座位立即转 AI 托管并解除房间绑定，分数保留', async () => {
    const { mgr, code } = await createStartedRoom();
    const actor = mgr.getActor(code);
    actor.state.scores[1] = 4;
    await mgr.kick(code, users[0], 1);

    const seat = actor.snapshot(null).seats[1];
    expect(seat.occupantType).toBe('ai');
    expect(seat.userId).toBeNull();
    expect(seat.totalPoints).toBe(4);
    expect(mgr.roomIdOfUser(users[1].userId)).toBeNull();
  });

  it('房主移交：ownerId 与 isOwner 同步切换', async () => {
    const mgr = buildManager();
    const actor = await mgr.createRoom(users[0], roomInput);
    await mgr.join(actor.state.code, users[1]);
    await mgr.transferOwner(actor.state.code, users[0], 1);

    expect(actor.state.ownerId).toBe(users[1].userId);
    expect(actor.snapshot(null).seats[1].isOwner).toBe(true);
    expect(actor.snapshot(null).seats[0].isOwner).toBe(false);
  });

  it('房主离线超过阈值自动移交给最早入座的在线真人', async () => {
    const { mgr, code } = await createStartedRoom();
    const actor = mgr.getActor(code);
    expect(actor.state.ownerId).toBe(users[0].userId);

    await actor.markDisconnected(users[0].userId);
    await new Promise((resolve) => setTimeout(resolve, 120));

    expect(actor.state.ownerId).toBe(users[1].userId);
    expect(actor.snapshot(null).seats[1].isOwner).toBe(true);
  });
});
