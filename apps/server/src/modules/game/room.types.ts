import type { RoomStatus } from '@6chong/protocol';

export type SeatState = {
  seatNo: number;
  team: 0 | 1;
  occupantType: 'human' | 'ai' | 'empty';
  userId: string | null;
  aiProfileId: string | null;
  nickname: string | null;
  avatarUrl: string | null;
  ready: boolean;
  online: boolean;
  trustee: boolean;
  isOwner: boolean;
  /** 是否候补席（seatNo >= playerCount），候补不参与本局 */
  isBench: boolean;
  joinedAt: string | null;
  /** AI 难度标签，仅 ai 座位 */
  aiLevel: string | null;
};

export type RoomConfigState = {
  mode: 'solo' | 'multi';
  playerCount: number;
  plannedRounds: number;
  baseScore: number;
  aiFill: boolean;
  allowVoice: boolean;
  aiLevel: 'novice' | 'skilled' | 'master';
  bgmPresetId: string | null;
};

export type PendingTakeoverState = {
  seatNo: number;
  userId: string;
  nickname: string;
  avatarUrl: string | null;
  requestedAt: string;
  /** 生效轮次（对局中申请时为下一轮） */
  effectiveRound: number;
};

export type RoomState = {
  id: string;
  code: string;
  ownerId: string;
  status: RoomStatus;
  ruleSetId: string;
  ruleVersion: string;
  config: RoomConfigState;
  seats: SeatState[];
  seq: number;
  matchId: string | null;
  matchSeq: number;
  matchStatus: 'PLAYING' | 'FINISHED' | 'ABORTED' | null;
  roundNo: number;
  /** 每座累计队伍分 */
  scores: number[];
  rounds: Array<{
    roundNo: number;
    finishOrder: number[];
    results: Array<{
      seatNo: number;
      team: number;
      finishRank: number | null;
      isDazhong: boolean;
      isCaught: boolean;
      deltaPoints: number;
      reasons: string[];
    }>;
  }>;
  seedHex: string | null;
  seedCommit: string | null;
  /** 上一局大贡（首出）座位，第二局起的首出依据 */
  lastDazhongSeat: number | null;
  /** 对局中申请接管 AI 座位的真人，下一轮开始时生效 */
  pendingTakeovers: PendingTakeoverState[];
  roundId: string | null;
  createdAt: string;
};
