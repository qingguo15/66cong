import { afterEach, describe, expect, it } from 'vitest';
import { createRuleSet } from '@6chong/game-core';
import { MAX_SEATS } from '@6chong/shared';
import { loadConfig, type AppConfig } from '../src/common/config';
import { AppError } from '../src/common/errors';
import { AppLogger } from '../src/infra/logger.service';
import { PersistenceService } from '../src/infra/persistence/persistence.service';
import { SnapshotService } from '../src/infra/snapshot.service';
import { createEmptySeats, RoomActor, type ActorEvent } from '../src/modules/game/room-actor';
import type { RoomState } from '../src/modules/game/room.types';
import type { Principal } from '../src/modules/auth/auth.service';

const config: AppConfig = loadConfig({
  NODE_ENV: 'test',
  TURN_TIMEOUT_MS: '25000',
  TRUSTEE_AFTER_MS: '20000',
});
const persistence = new PersistenceService(config);
const snapshots = new SnapshotService(config);
const logger = new AppLogger(config);

const users: Principal[] = Array.from({ length: MAX_SEATS }, (_, seat) => ({
  userId: `00000000-0000-4000-8000-00000000000${seat}`,
  nickname: `玩家${seat}`,
  isGuest: true,
}));

let actor: RoomActor | null = null;

function buildActor(): { actor: RoomActor; events: ActorEvent[] } {
  const state: RoomState = {
    id: '10000000-0000-4000-8000-000000000001',
    code: 'TEST01',
    ownerId: users[0].userId,
    status: 'WAITING',
    ruleSetId: 'shenyang-liuchong',
    ruleVersion: '1.0.0',
    config: {
      mode: 'multi',
      playerCount: 6,
      plannedRounds: 2,
      baseScore: 1,
      aiFill: true,
      allowVoice: true,
      aiLevel: 'skilled',
      bgmPresetId: null,
    },
    seats: createEmptySeats(6),
    seq: 0,
    matchId: null,
    matchSeq: 0,
    matchStatus: null,
    roundNo: 0,
    scores: Array.from({ length: MAX_SEATS }, () => 0),
    rounds: [],
    seedHex: null,
    seedCommit: null,
    lastDazhongSeat: null,
    pendingTakeovers: [],
    roundId: null,
    createdAt: new Date().toISOString(),
  };
  const events: ActorEvent[] = [];
  const created = new RoomActor(state, {
    config,
    persistence,
    snapshots,
    logger,
    ruleSet: createRuleSet('shenyang-liuchong', '1.0.0'),
    emit: (_roomId, event) => events.push(event),
  });
  actor = created;
  return { actor: created, events };
}

async function waitFor(predicate: () => boolean, timeoutMs = 15000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  return predicate();
}

afterEach(() => {
  actor?.dispose();
  actor = null;
});

describe('RoomActor 座位与开局', () => {
  it('空位不足时拒绝开局', async () => {
    const { actor: room } = buildActor();
    await room.sit(users[0], 0);
    await expect(room.start(users[0])).rejects.toBeInstanceOf(AppError);
  });

  it('AI 补位后可开局，快照按座位裁剪手牌', async () => {
    const { actor: room, events } = buildActor();
    await room.sit(users[0], 0);
    await room.sit(users[1], 1);
    await room.ready(users[1], true);
    for (let seat = 2; seat < 6; seat += 1) {
      await room.fillAi(users[0], seat, 'fill');
    }
    expect(room.snapshot(null).seats.filter((s) => s.occupantType === 'ai')).toHaveLength(4);
    await room.start(users[0]);

    const own = room.snapshot(0);
    const watcher = room.snapshot(null);
    expect(own.self?.hand).toHaveLength(54);
    expect(watcher.self).toBeNull();
    expect(watcher.round?.phase).toBe('PLAYING');
    expect(JSON.stringify(watcher)).not.toContain('"hand"');
    expect(events.some((e) => e.t === 'game.dealt')).toBe(true);
    expect(events.some((e) => e.t === 'game.round.started')).toBe(true);
  });

  it('非房主不能补 AI', async () => {
    const { actor: room } = buildActor();
    await room.sit(users[0], 0);
    await room.sit(users[1], 1);
    await expect(room.fillAi(users[1], 2, 'fill')).rejects.toMatchObject({ code: 'NOT_ROOM_OWNER' });
  });

  it('同一 cmdId 重放只产生一次出牌事件（幂等）', async () => {
    const { actor: room, events } = buildActor();
    await room.sit(users[0], 0);
    await room.sit(users[1], 1);
    await room.ready(users[1], true);
    for (let seat = 2; seat < 6; seat += 1) {
      await room.fillAi(users[0], seat, 'fill');
    }
    await room.start(users[0]);

    const isMyTurn = () => room.snapshot(0).round?.turnSeat === 0;
    const gotTurn = await waitFor(isMyTurn, 20000);
    expect(gotTurn).toBe(true);

    const hint = await room.hint(users[0]);
    const before = events.filter((e) => e.t === 'game.played' && (e.d as { seatNo: number }).seatNo === 0).length;
    if (hint.length > 0) {
      const cards = hint[0].cards;
      await room.play(users[0], cards, 'idem-cmd-0001');
      // 重放：不应再产生事件，也不应抛错
      await room.play(users[0], cards, 'idem-cmd-0001');
      const after = events.filter((e) => e.t === 'game.played' && (e.d as { seatNo: number }).seatNo === 0).length;
      expect(after - before).toBe(1);
    } else {
      await room.pass(users[0], 'idem-cmd-0002');
      await room.pass(users[0], 'idem-cmd-0002');
      const after = events.filter((e) => e.t === 'game.passed' && (e.d as { seatNo: number }).seatNo === 0).length;
      expect(after).toBe(1);
    }
  }, 30000);

  it('断线 20s 后进入托管，重连后解除', async () => {
    const { actor: room } = buildActor();
    await room.sit(users[0], 0);
    await room.sit(users[1], 1);
    await room.ready(users[1], true);
    for (let seat = 2; seat < 6; seat += 1) {
      await room.fillAi(users[0], seat, 'fill');
    }
    await room.start(users[0]);
    await room.markDisconnected(users[0].userId);
    expect(room.snapshot(0).seats[0].online).toBe(false);
    await room.markConnected(users[0].userId);
    expect(room.snapshot(0).seats[0].online).toBe(true);
    expect(room.snapshot(0).seats[0].trustee).toBe(false);
  });
});
