import { afterEach, describe, expect, it } from 'vitest';
import { createRuleSet } from '@6chong/game-core';
import { MAX_SEATS } from '@6chong/shared';
import { loadConfig, type AppConfig } from '../src/common/config';
import { AppLogger } from '../src/infra/logger.service';
import { PersistenceService } from '../src/infra/persistence/persistence.service';
import { SnapshotService } from '../src/infra/snapshot.service';
import { createEmptySeats, RoomActor, type ActorEvent, type RestorePayload } from '../src/modules/game/room-actor';
import type { RoomState } from '../src/modules/game/room.types';
import type { Principal } from '../src/modules/auth/auth.service';

const config: AppConfig = loadConfig({ NODE_ENV: 'test' });
const persistence = new PersistenceService(config);
const logger = new AppLogger(config);

const users: Principal[] = Array.from({ length: MAX_SEATS }, (_, seat) => ({
  userId: `00000000-0000-4000-8000-00000000010${seat}`,
  nickname: `玩家${seat}`,
  isGuest: true,
}));

const ROOM_ID = '10000000-0000-4000-8000-0000000000aa';

let actors: RoomActor[] = [];

function buildState(): RoomState {
  return {
    id: ROOM_ID,
    code: 'SNAP01',
    ownerId: users[0].userId,
    status: 'WAITING',
    ruleSetId: 'shenyang-liuchong',
    ruleVersion: '1.0.0',
    config: {
      mode: 'solo',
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
}

function buildActor(
  snapshots: SnapshotService,
  state: RoomState,
  restored?: RestorePayload,
): { actor: RoomActor; events: ActorEvent[] } {
  const events: ActorEvent[] = [];
  const actor = new RoomActor(
    state,
    {
      config,
      persistence,
      snapshots,
      logger,
      ruleSet: createRuleSet('shenyang-liuchong', '1.0.0'),
      emit: (_roomId, event) => events.push(event),
    },
    restored,
  );
  actors.push(actor);
  return { actor, events };
}

async function waitFor(predicate: () => boolean, timeoutMs = 20000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return predicate();
}

afterEach(() => {
  for (const actor of actors) actor.dispose();
  actors = [];
});

describe('Redis 快照恢复（进行中房间）', () => {
  it('快照含手牌与 seq，重启后可还原同一局', async () => {
    const snapshots = new SnapshotService(config);
    const { actor } = buildActor(snapshots, buildState());
    await actor.sit(users[0], 0);
    for (let seat = 1; seat < 6; seat += 1) await actor.fillAi(users[0], seat, 'fill');
    await actor.start(users[0]);

    expect(await waitFor(() => actor.snapshot(0).round?.turnSeat === 0)).toBe(true);
    const hand = actor.handOf(0);
    const seqBefore = actor.seq;
    const matchId = actor.state.matchId;

    // 模拟进程重启：只保留快照（Redis）里的运行时状态
    const snapshot = await snapshots.loadRoom(ROOM_ID);
    expect(snapshot).not.toBeNull();
    expect(snapshot?.seq).toBe(seqBefore);
    expect(snapshot?.round?.hands[0]).toEqual(hand);
    expect(snapshot?.room.matchId).toBe(matchId);

    const events = await snapshots.listEvents(ROOM_ID);
    const { actor: restored } = buildActor(snapshots, snapshot!.room, {
      round: snapshot!.round,
      idempotency: snapshot!.idempotency,
      events,
    } as never);

    expect(restored.seq).toBe(seqBefore);
    expect(restored.handOf(0)).toEqual(hand);
    expect(restored.state.matchId).toBe(matchId);
    expect(restored.snapshot(0).round?.turnSeat).toBe(0);
    // 只有本人快照带 hand，观战/他人裁剪不受影响
    expect(restored.snapshot(null).self).toBeNull();
    // 事件流可补差：重连 lastSeq 之后仍有事件
    expect(restored.eventsSince(seqBefore - 1).length).toBeGreaterThan(0);
  }, 40000);

  it('重启后重复 cmdId 不产生第二次动作（幂等跨进程）', async () => {
    const snapshots = new SnapshotService(config);
    const { actor, events } = buildActor(snapshots, buildState());
    await actor.sit(users[0], 0);
    for (let seat = 1; seat < 6; seat += 1) await actor.fillAi(users[0], seat, 'fill');
    await actor.start(users[0]);
    expect(await waitFor(() => actor.snapshot(0).round?.turnSeat === 0)).toBe(true);

    const hint = await actor.hint(users[0]);
    const cmdId = 'restore-idem-0001';
    const cardCountBefore = actor.handOf(0).length;
    if (hint.length > 0) {
      await actor.play(users[0], hint[0].cards, cmdId);
    } else {
      await actor.pass(users[0], cmdId);
    }
    const playedCount = events.filter((e) => e.t === 'game.played' || e.t === 'game.passed').length;

    const snapshot = await snapshots.loadRoom(ROOM_ID);
    const restoredStream = await snapshots.listEvents(ROOM_ID);
    const { actor: restored, events: restoredEvents } = buildActor(snapshots, snapshot!.room, {
      round: snapshot!.round,
      idempotency: snapshot!.idempotency,
      events: restoredStream,
    });

    // 客户端重连后重发同一条命令：应被幂等表拦下，不再改变牌局
    if (hint.length > 0) {
      await restored.play(users[0], hint[0].cards, cmdId);
    } else {
      await restored.pass(users[0], cmdId);
    }
    expect(restored.handOf(0).length).toBe(cardCountBefore - (hint.length > 0 ? hint[0].cards.length : 0));
    expect(restoredEvents).toHaveLength(0);
    expect(playedCount).toBeGreaterThan(0);
  }, 40000);
});
