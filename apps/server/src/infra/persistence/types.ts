import type { RoomStatus } from '@6chong/protocol';

/** 持久化记录与端口：内存实现用于本地零依赖启动，Postgres 实现对生产。 */

export type UserRecord = {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  isGuest: boolean;
  realnameStatus: number;
  createdAt: string;
};

export type SeatRecord = {
  seatNo: number;
  team: number;
  occupantType: 'empty' | 'human' | 'ai';
  userId: string | null;
  aiProfileId: string | null;
  nickname: string | null;
  avatarUrl: string | null;
  ready: boolean;
  online: boolean;
  trustee: boolean;
  isOwner: boolean;
};

export type RoomRecord = {
  id: string;
  code: string;
  ownerId: string;
  status: RoomStatus;
  mode: 'solo' | 'multi';
  ruleSetId: string;
  ruleVersion: string;
  playerCount: number;
  plannedRounds: number;
  baseScore: number;
  bgmPresetId: string | null;
  allowVoice: boolean;
  aiFill: boolean;
  aiLevel: string;
  currentMatchId: string | null;
  roundNo: number;
  seats: SeatRecord[];
  createdAt: string;
};

export type MatchRecord = {
  id: string;
  roomId: string;
  roomCode: string;
  mode: 'solo' | 'multi';
  seqNo: number;
  ruleSetId: string;
  ruleVersion: string;
  plannedRounds: number;
  status: 'PLAYING' | 'FINISHED' | 'ABORTED';
  seedCommit: string;
  seedReveal: string | null;
  winnerTeam: number | null;
  startedAt: string;
  endedAt: string | null;
};

export type RoundResultRecord = {
  seatNo: number;
  team: number;
  userId: string | null;
  isAi: boolean;
  finishRank: number | null;
  isDazhong: boolean;
  isCaught: boolean;
  deltaPoints: number;
  reasons: string[];
};

export type RoundRecord = {
  id: string;
  matchId: string;
  roundNo: number;
  dealerSeat: number;
  status: 'DEALING' | 'PLAYING' | 'SETTLED' | 'ABORTED';
  seedCommit: string;
  seedReveal: string | null;
  finishOrder: number[];
  startedAt: string;
  endedAt: string | null;
  results: RoundResultRecord[];
};

export type MatchScoreRecord = {
  matchId: string;
  seatNo: number;
  team: number;
  userId: string | null;
  totalPoints: number;
  roundsPlayed: number;
};

export type EventRecord = {
  roomId: string;
  matchId: string | null;
  roundId: string | null;
  seq: number;
  type: string;
  actorSeat: number | null;
  payload: unknown;
  ruleVersion: string | null;
  createdAt: string;
};

export type Page<T> = { items: T[]; nextCursor: string | null };

export type PersistencePort = {
  readonly driver: 'memory' | 'postgres';
  init(): Promise<void>;
  close(): Promise<void>;

  findUserById(id: string): Promise<UserRecord | null>;
  findUserByDeviceId(deviceId: string): Promise<UserRecord | null>;
  findUserByPhone(phone: string): Promise<UserRecord | null>;
  createUser(input: {
    deviceId?: string;
    phone?: string;
    nickname: string;
    isGuest: boolean;
  }): Promise<UserRecord>;
  updateUser(id: string, patch: { nickname?: string; avatarUrl?: string }): Promise<UserRecord | null>;

  saveRoom(room: RoomRecord): Promise<void>;
  getRoomById(id: string): Promise<RoomRecord | null>;
  getRoomByCode(code: string): Promise<RoomRecord | null>;

  createMatch(match: MatchRecord): Promise<void>;
  updateMatch(id: string, patch: Partial<MatchRecord>): Promise<void>;
  getMatch(id: string): Promise<MatchRecord | null>;

  createRound(round: RoundRecord): Promise<void>;
  settleRound(
    roundId: string,
    patch: {
      status: RoundRecord['status'];
      finishOrder: number[];
      seedReveal: string | null;
      endedAt: string;
    },
    results: RoundResultRecord[],
    scores: MatchScoreRecord[],
  ): Promise<void>;

  listRounds(matchId: string, limit: number, cursor: string | null): Promise<Page<RoundRecord>>;
  getMatchScores(matchId: string): Promise<MatchScoreRecord[]>;
  listMatchesByUser(userId: string, limit: number, cursor: string | null): Promise<Page<MatchRecord>>;

  appendEvent(event: EventRecord): Promise<void>;
  listEvents(matchId: string): Promise<EventRecord[]>;
};
