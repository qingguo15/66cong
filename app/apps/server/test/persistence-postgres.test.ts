import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { PostgresPersistence } from '../src/infra/persistence/postgres';
import type { MatchRecord, RoomRecord, RoundRecord } from '../src/infra/persistence/types';

/**
 * PostgreSQL 集成测试：默认跳过（无 DATABASE_URL 时），
 * 跑法：DATABASE_URL=postgres://postgres:postgres@localhost:5432/liuchong pnpm --filter @6chong/server test
 */
const databaseUrl = process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;

const ROOM_ID = '20000000-0000-4000-8000-0000000000b1';
const MATCH_ID = '20000000-0000-4000-8000-0000000000b2';
const ROUND_ID = '20000000-0000-4000-8000-0000000000b3';
const USER_ID = '20000000-0000-4000-8000-0000000000b4';

suite('PostgreSQL 持久化', () => {
  let port: PostgresPersistence;

  beforeAll(async () => {
    port = new PostgresPersistence(databaseUrl as string);
    await port.init();
  });

  afterAll(async () => {
    if (!databaseUrl) return;
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query('delete from game_events where room_id = $1', [ROOM_ID]);
    // matches 对 rooms 无级联，先删对局（rounds/round_results/match_scores 级联）
    await client.query('delete from matches where room_id = $1', [ROOM_ID]);
    await client.query('delete from rooms where id = $1', [ROOM_ID]);
    await client.query('delete from users where id = $1', [USER_ID]);
    await client.end();
    await port.close();
  });

  it('房间、对局、每轮结算与历史查询走数据库', async () => {
    const now = new Date().toISOString();
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query('delete from game_events where room_id = $1', [ROOM_ID]);
    await client.query('delete from rooms where id = $1', [ROOM_ID]);
    await client.query(
      `insert into users (id, nickname, is_guest) values ($1, '库测玩家', true)
       on conflict (id) do update set nickname = excluded.nickname`,
      [USER_ID],
    );
    // AI 座位外键（room_seats 要求 ai 座位必须有 ai_profile_id）
    await client.query(
      `insert into ai_profiles (id, code, name, difficulty) values
        ('11111111-1111-4111-8111-111111111101', 'xiaoliu', 'AI·小六', 'normal')
       on conflict (id) do nothing`,
    );
    await client.end();

    const room: RoomRecord = {
      id: ROOM_ID,
      code: 'PGT001',
      ownerId: USER_ID,
      status: 'PLAYING',
      mode: 'solo',
      ruleSetId: 'shenyang-liuchong',
      ruleVersion: '1.0.0',
      playerCount: 6,
      plannedRounds: 2,
      baseScore: 1,
      bgmPresetId: null,
      allowVoice: true,
      aiFill: true,
      aiLevel: 'skilled',
      currentMatchId: MATCH_ID,
      roundNo: 1,
      seats: Array.from({ length: 6 }, (_, seatNo) => ({
        seatNo,
        team: seatNo % 2,
        occupantType: seatNo === 0 ? 'human' : 'ai',
        userId: seatNo === 0 ? USER_ID : null,
        aiProfileId: seatNo === 0 ? null : '11111111-1111-4111-8111-111111111101',
        nickname: seatNo === 0 ? '库测玩家' : `AI${seatNo}`,
        avatarUrl: null,
        ready: true,
        online: true,
        trustee: false,
        isOwner: seatNo === 0,
      })),
      createdAt: now,
    };
    await port.saveRoom(room);
    const loadedRoom = await port.getRoomById(ROOM_ID);
    expect(loadedRoom?.code).toBe('PGT001');
    expect(loadedRoom?.seats).toHaveLength(6);

    const match: MatchRecord = {
      id: MATCH_ID,
      roomId: ROOM_ID,
      roomCode: 'PGT001',
      mode: 'solo',
      seqNo: 1,
      ruleSetId: 'shenyang-liuchong',
      ruleVersion: '1.0.0',
      plannedRounds: 2,
      status: 'PLAYING',
      seedCommit: 'a'.repeat(64),
      seedReveal: null,
      winnerTeam: null,
      startedAt: now,
      endedAt: null,
    };
    await port.createMatch(match);

    const round: RoundRecord = {
      id: ROUND_ID,
      matchId: MATCH_ID,
      roundNo: 1,
      dealerSeat: 0,
      status: 'PLAYING',
      seedCommit: 'b'.repeat(64),
      seedReveal: null,
      finishOrder: [],
      startedAt: now,
      endedAt: null,
      results: [],
    };
    await port.createRound(round);

    const results = Array.from({ length: 6 }, (_, seatNo) => ({
      seatNo,
      team: seatNo % 2,
      userId: seatNo === 0 ? USER_ID : null,
      isAi: seatNo !== 0,
      finishRank: seatNo === 1 ? 1 : null,
      isDazhong: seatNo === 1,
      isCaught: seatNo === 0,
      deltaPoints: seatNo % 2,
      reasons: ['test'],
    }));
    const scores = Array.from({ length: 6 }, (_, seatNo) => ({
      matchId: MATCH_ID,
      seatNo,
      team: seatNo % 2,
      userId: seatNo === 0 ? USER_ID : null,
      totalPoints: seatNo % 2,
      roundsPlayed: 1,
    }));

    await port.settleRound(
      ROUND_ID,
      { status: 'SETTLED', finishOrder: [1, 3, 5, 0, 2, 4], seedReveal: 'c'.repeat(64), endedAt: now },
      results,
      scores,
    );
    // 重复结算：唯一约束 + upsert 保证不重复累加
    await port.settleRound(
      ROUND_ID,
      { status: 'SETTLED', finishOrder: [1, 3, 5, 0, 2, 4], seedReveal: 'c'.repeat(64), endedAt: now },
      results,
      scores,
    );

    const rounds = await port.listRounds(MATCH_ID, 10, null);
    expect(rounds.items).toHaveLength(1);
    expect(rounds.items[0].results).toHaveLength(6);
    expect(rounds.items[0].finishOrder).toEqual([1, 3, 5, 0, 2, 4]);

    const dbScores = await port.getMatchScores(MATCH_ID);
    expect(dbScores).toHaveLength(6);
    expect(dbScores.find((s) => s.seatNo === 1)?.totalPoints).toBe(1);

    await port.appendEvent({
      roomId: ROOM_ID,
      matchId: MATCH_ID,
      roundId: ROUND_ID,
      seq: 1,
      type: 'game.round.ended',
      actorSeat: null,
      payload: { roundNo: 1 },
      ruleVersion: '1.0.0',
      createdAt: now,
    });
    await port.appendEvent({
      roomId: ROOM_ID,
      matchId: MATCH_ID,
      roundId: ROUND_ID,
      seq: 1,
      type: 'game.round.ended',
      actorSeat: null,
      payload: { roundNo: 1 },
      ruleVersion: '1.0.0',
      createdAt: now,
    });
    const events = await port.listEvents(MATCH_ID);
    expect(events).toHaveLength(1);

    await port.updateMatch(MATCH_ID, { status: 'FINISHED', winnerTeam: 0, endedAt: now, seedReveal: 'd'.repeat(64) });
    const finished = await port.getMatch(MATCH_ID);
    expect(finished?.status).toBe('FINISHED');
    expect(finished?.winnerTeam).toBe(0);

    const history = await port.listMatchesByUser(USER_ID, 10, null);
    expect(history.items.some((item) => item.id === MATCH_ID)).toBe(true);
  }, 30000);
});
