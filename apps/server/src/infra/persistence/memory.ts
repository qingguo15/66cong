import { createId } from '@6chong/shared';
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
  UserRecord,
} from './types';

/** 内存实现：本地开发/测试零依赖启动，语义与 Postgres 实现保持一致。 */
export class MemoryPersistence implements PersistencePort {
  readonly driver = 'memory' as const;

  private users = new Map<string, UserRecord>();
  private deviceIndex = new Map<string, string>();
  private phoneIndex = new Map<string, string>();
  private rooms = new Map<string, RoomRecord>();
  private roomCodeIndex = new Map<string, string>();
  private matches = new Map<string, MatchRecord>();
  private rounds = new Map<string, RoundRecord[]>();
  private scores = new Map<string, Map<number, MatchScoreRecord>>();
  private events = new Map<string, EventRecord[]>();
  private userMatches = new Map<string, Set<string>>();

  async init(): Promise<void> {}
  async close(): Promise<void> {}

  async findUserById(id: string): Promise<UserRecord | null> {
    return this.users.get(id) ?? null;
  }

  async findUserByDeviceId(deviceId: string): Promise<UserRecord | null> {
    const id = this.deviceIndex.get(deviceId);
    return id ? this.users.get(id) ?? null : null;
  }

  async findUserByPhone(phone: string): Promise<UserRecord | null> {
    const id = this.phoneIndex.get(phone);
    return id ? this.users.get(id) ?? null : null;
  }

  async createUser(input: {
    deviceId?: string;
    phone?: string;
    nickname: string;
    isGuest: boolean;
  }): Promise<UserRecord> {
    const user: UserRecord = {
      id: createId(),
      nickname: input.nickname,
      avatarUrl: null,
      isGuest: input.isGuest,
      realnameStatus: 0,
      createdAt: new Date().toISOString(),
    };
    this.users.set(user.id, user);
    if (input.deviceId) this.deviceIndex.set(input.deviceId, user.id);
    if (input.phone) this.phoneIndex.set(input.phone, user.id);
    return user;
  }

  async updateUser(
    id: string,
    patch: { nickname?: string; avatarUrl?: string },
  ): Promise<UserRecord | null> {
    const user = this.users.get(id);
    if (!user) return null;
    const next = { ...user, ...patch };
    this.users.set(id, next);
    return next;
  }

  async saveRoom(room: RoomRecord): Promise<void> {
    this.rooms.set(room.id, room);
    this.roomCodeIndex.set(room.code, room.id);
  }

  async getRoomById(id: string): Promise<RoomRecord | null> {
    return this.rooms.get(id) ?? null;
  }

  async getRoomByCode(code: string): Promise<RoomRecord | null> {
    const id = this.roomCodeIndex.get(code);
    return id ? this.rooms.get(id) ?? null : null;
  }

  async createMatch(match: MatchRecord): Promise<void> {
    this.matches.set(match.id, match);
  }

  async updateMatch(id: string, patch: Partial<MatchRecord>): Promise<void> {
    const match = this.matches.get(id);
    if (!match) return;
    this.matches.set(id, { ...match, ...patch });
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    return this.matches.get(id) ?? null;
  }

  async createRound(round: RoundRecord): Promise<void> {
    const list = this.rounds.get(round.matchId) ?? [];
    list.push(round);
    this.rounds.set(round.matchId, list);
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
    const matchId = this.findMatchIdOfRound(roundId);
    if (!matchId) return;
    const list = this.rounds.get(matchId) ?? [];
    const idx = list.findIndex((r) => r.id === roundId);
    if (idx >= 0) list[idx] = { ...list[idx], ...patch, results };
    this.rounds.set(matchId, list);

    const scoreMap = this.scores.get(matchId) ?? new Map<number, MatchScoreRecord>();
    for (const score of scores) {
      scoreMap.set(score.seatNo, score);
      if (score.userId) {
        const set = this.userMatches.get(score.userId) ?? new Set<string>();
        set.add(score.matchId);
        this.userMatches.set(score.userId, set);
      }
    }
    this.scores.set(matchId, scoreMap);
  }

  private findMatchIdOfRound(roundId: string): string {
    for (const [matchId, list] of this.rounds) {
      if (list.some((r) => r.id === roundId)) return matchId;
    }
    return '';
  }

  async listRounds(matchId: string, limit: number, cursor: string | null): Promise<Page<RoundRecord>> {
    const decoded = decodeCursor(cursor);
    const list = [...(this.rounds.get(matchId) ?? [])]
      .sort((a, b) => b.roundNo - a.roundNo)
      .filter((r) => {
        const key = { t: String(r.roundNo).padStart(6, '0'), i: r.id };
        return isAfterCursor(key, decoded);
      });
    const items = list.slice(0, limit);
    const last = items[items.length - 1];
    return {
      items,
      nextCursor:
        list.length > limit && last
          ? encodeCursor(String(last.roundNo).padStart(6, '0'), last.id)
          : null,
    };
  }

  async getMatchScores(matchId: string): Promise<MatchScoreRecord[]> {
    return [...(this.scores.get(matchId)?.values() ?? [])].sort((a, b) => a.seatNo - b.seatNo);
  }

  async listMatchesByUser(
    userId: string,
    limit: number,
    cursor: string | null,
  ): Promise<Page<MatchRecord>> {
    const ids = this.userMatches.get(userId) ?? new Set<string>();
    const decoded = decodeCursor(cursor);
    const list = [...ids]
      .map((id) => this.matches.get(id))
      .filter((m): m is MatchRecord => Boolean(m))
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0))
      .filter((m) => isAfterCursor({ t: m.startedAt, i: m.id }, decoded));
    const items = list.slice(0, limit);
    const last = items[items.length - 1];
    return {
      items,
      nextCursor: list.length > limit && last ? encodeCursor(last.startedAt, last.id) : null,
    };
  }

  async appendEvent(event: EventRecord): Promise<void> {
    if (!event.matchId) return;
    const list = this.events.get(event.matchId) ?? [];
    if (list.some((e) => e.seq === event.seq)) return;
    list.push(event);
    this.events.set(event.matchId, list);
  }

  async listEvents(matchId: string): Promise<EventRecord[]> {
    return [...(this.events.get(matchId) ?? [])].sort((a, b) => a.seq - b.seq);
  }
}
