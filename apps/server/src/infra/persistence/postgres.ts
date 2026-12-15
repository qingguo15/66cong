import { Pool } from 'pg';
import { decodeCursor, encodeCursor, isAfterCursor } from '../../common/pagination';
import type {
  EventRecord,
  MatchRecord,
  MatchScoreRecord,
  Page,
  PersistencePort,
  RoomRecord,
  RoundRecord,
  RoundResultRecord,
  SeatRecord,
  UserRecord,
} from './types';

type Row = Record<string, unknown>;

const iso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value ?? '');

/**
 * PostgreSQL 实现：表结构见 infra/migrations/001_init.sql（02 文档 DDL）。
 * 房间实时状态在 RoomActor 内存，这里只做审计与查询（写失败不影响对局）。
 */
export class PostgresPersistence implements PersistencePort {
  readonly driver = 'postgres' as const;
  private pool: Pool;

  constructor(private readonly databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl, max: 10 });
  }

  async init(): Promise<void> {
    await this.pool.query('select 1');
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private async query<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.pool.query(sql, params);
    return result.rows as T[];
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const rows = await this.query(
      `select id, nickname, avatar_url, is_guest, realname_status, created_at from users where id = $1`,
      [id],
    );
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async findUserByDeviceId(deviceId: string): Promise<UserRecord | null> {
    return this.findUserByProvider('guest', deviceId);
  }

  async findUserByPhone(phone: string): Promise<UserRecord | null> {
    return this.findUserByProvider('phone', phone);
  }

  private async findUserByProvider(provider: string, externalId: string): Promise<UserRecord | null> {
    const rows = await this.query(
      `select u.id, u.nickname, u.avatar_url, u.is_guest, u.realname_status, u.created_at
         from users u join auth_identities a on a.user_id = u.id
        where a.provider = $1 and a.external_id = $2 limit 1`,
      [provider, externalId],
    );
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async createUser(input: {
    deviceId?: string;
    phone?: string;
    nickname: string;
    isGuest: boolean;
  }): Promise<UserRecord> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const inserted = await client.query(
        `insert into users (nickname, is_guest) values ($1, $2)
         returning id, nickname, avatar_url, is_guest, realname_status, created_at`,
        [input.nickname, input.isGuest],
      );
      const user = mapUser(inserted.rows[0]);
      if (input.deviceId) {
        await client.query(
          `insert into auth_identities (user_id, provider, external_id) values ($1, 'guest', $2)
           on conflict (provider, external_id) do nothing`,
          [user.id, input.deviceId],
        );
      }
      if (input.phone) {
        await client.query(
          `insert into auth_identities (user_id, provider, external_id) values ($1, 'phone', $2)
           on conflict (provider, external_id) do nothing`,
          [user.id, input.phone],
        );
      }
      await client.query('commit');
      return user;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateUser(
    id: string,
    patch: { nickname?: string; avatarUrl?: string },
  ): Promise<UserRecord | null> {
    const rows = await this.query(
      `update users set nickname = coalesce($2, nickname), avatar_url = coalesce($3, avatar_url),
              updated_at = now()
        where id = $1
        returning id, nickname, avatar_url, is_guest, realname_status, created_at`,
      [id, patch.nickname ?? null, patch.avatarUrl ?? null],
    );
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async saveRoom(room: RoomRecord): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query(
        `insert into rooms (id, code, owner_id, status, rule_set_id, rule_version, max_seats,
                            bgm_preset_id, config, current_match_id)
         values ($1,$2,$3,$4,$5,$6,6,$7,$8,$9)
         on conflict (id) do update set status = excluded.status,
           bgm_preset_id = excluded.bgm_preset_id, config = excluded.config,
           current_match_id = excluded.current_match_id`,
        [
          room.id,
          room.code,
          room.ownerId,
          room.status,
          room.ruleSetId,
          room.ruleVersion,
          room.bgmPresetId,
          JSON.stringify({
            mode: room.mode,
            playerCount: room.playerCount,
            plannedRounds: room.plannedRounds,
            baseScore: room.baseScore,
            allowVoice: room.allowVoice,
            aiFill: room.aiFill,
            aiLevel: room.aiLevel,
            roundNo: room.roundNo,
          }),
          room.currentMatchId,
        ],
      );
      for (const seat of room.seats) {
        await client.query(
          `insert into room_seats (room_id, seat_no, team, occupant_type, user_id, ai_profile_id,
                                  ready, online, trustee, joined_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())
           on conflict (room_id, seat_no) do update set occupant_type = excluded.occupant_type,
             user_id = excluded.user_id, ai_profile_id = excluded.ai_profile_id,
             ready = excluded.ready, online = excluded.online, trustee = excluded.trustee`,
          [
            room.id,
            seat.seatNo,
            seat.team,
            seat.occupantType,
            seat.userId,
            seat.aiProfileId,
            seat.ready,
            seat.online,
            seat.trustee,
          ],
        );
      }
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async getRoomById(id: string): Promise<RoomRecord | null> {
    const rows = await this.query(
      `select id, code, owner_id, status, rule_set_id, rule_version, bgm_preset_id, config,
              current_match_id, created_at from rooms where id = $1`,
      [id],
    );
    return this.hydrateRoom(rows[0]);
  }

  async getRoomByCode(code: string): Promise<RoomRecord | null> {
    const rows = await this.query(
      `select id, code, owner_id, status, rule_set_id, rule_version, bgm_preset_id, config,
              current_match_id, created_at from rooms where code = $1`,
      [code],
    );
    return this.hydrateRoom(rows[0]);
  }

  private async hydrateRoom(row: Row | undefined): Promise<RoomRecord | null> {
    if (!row) return null;
    const seats = await this.query(
      `select seat_no, team, occupant_type, user_id, ai_profile_id, ready, online, trustee
         from room_seats where room_id = $1 order by seat_no`,
      [row.id],
    );
    const config = (row.config ?? {}) as Record<string, unknown>;
    return {
      id: String(row.id),
      code: String(row.code),
      ownerId: String(row.owner_id),
      status: row.status as RoomRecord['status'],
      mode: (config.mode as RoomRecord['mode']) ?? 'multi',
      ruleSetId: String(row.rule_set_id),
      ruleVersion: String(row.rule_version),
      playerCount: Number(config.playerCount ?? 6),
      plannedRounds: Number(config.plannedRounds ?? 8),
      baseScore: Number(config.baseScore ?? 1),
      bgmPresetId: (row.bgm_preset_id as string | null) ?? null,
      allowVoice: Boolean(config.allowVoice ?? true),
      aiFill: Boolean(config.aiFill ?? true),
      aiLevel: String(config.aiLevel ?? 'skilled'),
      currentMatchId: (row.current_match_id as string | null) ?? null,
      roundNo: Number(config.roundNo ?? 0),
      seats: seats.map((seat) => ({
        seatNo: Number(seat.seat_no),
        team: Number(seat.team),
        occupantType: seat.occupant_type as SeatRecord['occupantType'],
        userId: (seat.user_id as string | null) ?? null,
        aiProfileId: (seat.ai_profile_id as string | null) ?? null,
        nickname: null,
        avatarUrl: null,
        ready: Boolean(seat.ready),
        online: Boolean(seat.online),
        trustee: Boolean(seat.trustee),
        isOwner: String(seat.user_id ?? '') === String(row.owner_id),
      })),
      createdAt: iso(row.created_at),
    };
  }

  async createMatch(match: MatchRecord): Promise<void> {
    await this.query(
      `insert into matches (id, room_id, seq_no, rule_set_id, rule_version, planned_rounds,
                            status, seed_commit, started_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        match.id,
        match.roomId,
        match.seqNo,
        match.ruleSetId,
        match.ruleVersion,
        match.plannedRounds,
        match.status,
        match.seedCommit,
        match.startedAt,
      ],
    );
  }

  async updateMatch(id: string, patch: Partial<MatchRecord>): Promise<void> {
    await this.query(
      `update matches set status = coalesce($2, status), seed_reveal = coalesce($3, seed_reveal),
              winner_team = coalesce($4, winner_team), ended_at = coalesce($5, ended_at)
        where id = $1`,
      [
        id,
        patch.status ?? null,
        patch.seedReveal ?? null,
        patch.winnerTeam ?? null,
        patch.endedAt ?? null,
      ],
    );
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    const rows = await this.query(
      `select m.id, m.room_id, r.code as room_code, m.seq_no, m.rule_set_id, m.rule_version,
              m.planned_rounds, m.status, m.seed_commit, m.seed_reveal, m.winner_team,
              m.started_at, m.ended_at, r.config
         from matches m join rooms r on r.id = m.room_id where m.id = $1`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      roomId: String(row.room_id),
      roomCode: String(row.room_code),
      mode: (((row.config ?? {}) as Record<string, unknown>).mode as MatchRecord['mode']) ?? 'multi',
      seqNo: Number(row.seq_no),
      ruleSetId: String(row.rule_set_id),
      ruleVersion: String(row.rule_version),
      plannedRounds: Number(row.planned_rounds),
      status: row.status as MatchRecord['status'],
      seedCommit: String(row.seed_commit),
      seedReveal: (row.seed_reveal as string | null) ?? null,
      winnerTeam: row.winner_team === null ? null : Number(row.winner_team),
      startedAt: iso(row.started_at),
      endedAt: row.ended_at ? iso(row.ended_at) : null,
    };
  }

  async createRound(round: RoundRecord): Promise<void> {
    await this.query(
      `insert into rounds (id, match_id, round_no, dealer_seat, status, seed_commit, started_at)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (match_id, round_no) do nothing`,
      [
        round.id,
        round.matchId,
        round.roundNo,
        round.dealerSeat,
        round.status,
        round.seedCommit,
        round.startedAt,
      ],
    );
  }

  async settleRound(
    roundId: string,
    patch: {
      status: RoundRecord['status'];
      finishOrder: number[];
      seedReveal: string | null;
      endedAt: string;
    },
    results: RoundResultRecord[],
    scores: MatchScoreRecord[],
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query(
        `update rounds set status = $2, finish_order = $3, seed_reveal = $4, ended_at = $5 where id = $1`,
        [roundId, patch.status, patch.finishOrder, patch.seedReveal, patch.endedAt],
      );
      for (const row of results) {
        await client.query(
          `insert into round_results (round_id, seat_no, team, user_id, is_ai, finish_rank,
                                     is_dazhong, is_caught, delta_points, reasons)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           on conflict (round_id, seat_no) do update set delta_points = excluded.delta_points,
             finish_rank = excluded.finish_rank, is_dazhong = excluded.is_dazhong,
             is_caught = excluded.is_caught, reasons = excluded.reasons`,
          [
            roundId,
            row.seatNo,
            row.team,
            row.userId,
            row.isAi,
            row.finishRank,
            row.isDazhong,
            row.isCaught,
            row.deltaPoints,
            JSON.stringify(row.reasons),
          ],
        );
      }
      for (const score of scores) {
        await client.query(
          `insert into match_scores (match_id, seat_no, team, user_id, total_points, rounds_played, updated_at)
           values ($1,$2,$3,$4,$5,$6, now())
           on conflict (match_id, seat_no) do update set total_points = excluded.total_points,
             rounds_played = excluded.rounds_played, user_id = excluded.user_id,
             updated_at = now()`,
          [score.matchId, score.seatNo, score.team, score.userId, score.totalPoints, score.roundsPlayed],
        );
      }
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async listRounds(matchId: string, limit: number, cursor: string | null): Promise<Page<RoundRecord>> {
    const decoded = decodeCursor(cursor);
    const afterNo = decoded ? Number(decoded.t) : null;
    const rows = await this.query(
      `select id, match_id, round_no, dealer_seat, status, seed_commit, seed_reveal,
              finish_order, started_at, ended_at
         from rounds where match_id = $1 and ($2::int is null or round_no < $2::int)
        order by round_no desc limit $3`,
      [matchId, afterNo, limit + 1],
    );
    const items = await Promise.all(rows.slice(0, limit).map((row) => this.hydrateRound(row)));
    const last = items[items.length - 1];
    return {
      items,
      nextCursor: rows.length > limit && last ? encodeCursor(String(last.roundNo).padStart(6, '0'), last.id) : null,
    };
  }

  private async hydrateRound(row: Row): Promise<RoundRecord> {
    const results = await this.query(
      `select seat_no, team, user_id, is_ai, finish_rank, is_dazhong, is_caught, delta_points, reasons
         from round_results where round_id = $1 order by seat_no`,
      [row.id],
    );
    return {
      id: String(row.id),
      matchId: String(row.match_id),
      roundNo: Number(row.round_no),
      dealerSeat: Number(row.dealer_seat),
      status: row.status as RoundRecord['status'],
      seedCommit: String(row.seed_commit),
      seedReveal: (row.seed_reveal as string | null) ?? null,
      finishOrder: ((row.finish_order ?? []) as number[]).map(Number),
      startedAt: iso(row.started_at),
      endedAt: row.ended_at ? iso(row.ended_at) : null,
      results: results.map((r) => ({
        seatNo: Number(r.seat_no),
        team: Number(r.team),
        userId: (r.user_id as string | null) ?? null,
        isAi: Boolean(r.is_ai),
        finishRank: r.finish_rank === null ? null : Number(r.finish_rank),
        isDazhong: Boolean(r.is_dazhong),
        isCaught: Boolean(r.is_caught),
        deltaPoints: Number(r.delta_points),
        reasons: (r.reasons ?? []) as string[],
      })),
    };
  }

  async getMatchScores(matchId: string): Promise<MatchScoreRecord[]> {
    const rows = await this.query(
      `select match_id, seat_no, team, user_id, total_points, rounds_played
         from match_scores where match_id = $1 order by seat_no`,
      [matchId],
    );
    return rows.map((row) => ({
      matchId: String(row.match_id),
      seatNo: Number(row.seat_no),
      team: Number(row.team),
      userId: (row.user_id as string | null) ?? null,
      totalPoints: Number(row.total_points),
      roundsPlayed: Number(row.rounds_played),
    }));
  }

  async listMatchesByUser(
    userId: string,
    limit: number,
    cursor: string | null,
  ): Promise<Page<MatchRecord>> {
    const decoded = decodeCursor(cursor);
    const rows = await this.query(
      `select distinct m.id, m.room_id, r.code as room_code, m.seq_no, m.rule_set_id, m.rule_version,
              m.planned_rounds, m.status, m.seed_commit, m.seed_reveal, m.winner_team,
              m.started_at, m.ended_at, r.config
         from matches m
         join rooms r on r.id = m.room_id
         join match_scores s on s.match_id = m.id
        where s.user_id = $1
          and ($2::timestamptz is null or (m.started_at, m.id) < ($2::timestamptz, $3::uuid))
        order by m.started_at desc, m.id desc limit $4`,
      [userId, decoded?.t ?? null, decoded?.i ?? null, limit + 1],
    );
    const items = rows.slice(0, limit).map(mapMatch);
    const last = items[items.length - 1];
    return {
      items,
      nextCursor: rows.length > limit && last ? encodeCursor(last.startedAt, last.id) : null,
    };
  }

  async appendEvent(event: EventRecord): Promise<void> {
    await this.query(
      `insert into game_events (room_id, match_id, round_id, seq, type, actor_seat, payload, rule_version)
       values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (room_id, seq) do nothing`,
      [
        event.roomId,
        event.matchId,
        event.roundId,
        event.seq,
        event.type,
        event.actorSeat,
        JSON.stringify(event.payload),
        event.ruleVersion,
      ],
    );
  }

  async listEvents(matchId: string): Promise<EventRecord[]> {
    const rows = await this.query(
      `select room_id, match_id, round_id, seq, type, actor_seat, payload, rule_version, created_at
         from game_events where match_id = $1 order by seq asc`,
      [matchId],
    );
    return rows.map((row) => ({
      roomId: String(row.room_id),
      matchId: (row.match_id as string | null) ?? null,
      roundId: (row.round_id as string | null) ?? null,
      seq: Number(row.seq),
      type: String(row.type),
      actorSeat: row.actor_seat === null ? null : Number(row.actor_seat),
      payload: row.payload,
      ruleVersion: (row.rule_version as string | null) ?? null,
      createdAt: iso(row.created_at),
    }));
  }
}

function mapUser(row: Row): UserRecord {
  return {
    id: String(row.id),
    nickname: String(row.nickname),
    avatarUrl: (row.avatar_url as string | null) ?? null,
    isGuest: Boolean(row.is_guest),
    realnameStatus: Number(row.realname_status ?? 0),
    createdAt: iso(row.created_at),
  };
}

function mapMatch(row: Row): MatchRecord {
  return {
    id: String(row.id),
    roomId: String(row.room_id),
    roomCode: String(row.room_code),
    mode: (((row.config ?? {}) as Record<string, unknown>).mode as MatchRecord['mode']) ?? 'multi',
    seqNo: Number(row.seq_no),
    ruleSetId: String(row.rule_set_id),
    ruleVersion: String(row.rule_version),
    plannedRounds: Number(row.planned_rounds),
    status: row.status as MatchRecord['status'],
    seedCommit: String(row.seed_commit),
    seedReveal: (row.seed_reveal as string | null) ?? null,
    winnerTeam: row.winner_team === null ? null : Number(row.winner_team),
    startedAt: iso(row.started_at),
    endedAt: row.ended_at ? iso(row.ended_at) : null,
  };
}

export { isAfterCursor };
