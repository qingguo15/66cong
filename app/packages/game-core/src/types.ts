import type { CardId } from './cards';
import type { Combo } from './moves';

export type RoundPhase = 'DEALING' | 'PLAYING' | 'SETTLED';

export type AiLevel = 'novice' | 'skilled' | 'master';

export type MarkedCard = { cardId: CardId; seat: number };

/**
 * 玩家视图：**不含他人手牌**，AI 与客户端只允许拿到这个类型。
 * 这是硬约束（01 文档 §4.3），服务端构造视图时裁剪。
 */
export type PlayerView = {
  seatNo: number;
  playerCount: number;
  hand: CardId[];
  handCounts: number[];
  turnSeat: number | null;
  leadCombo: Combo | null;
  leadSeat: number | null;
  passedSeats: number[];
  finishOrder: number[];
  /** 本轮已公开打出的牌（所有人可见，供 AI 记牌） */
  playedCards: CardId[];
  phase: RoundPhase;
  ruleVersion: string;
};

/** 单轮运行时状态（仅存在于服务端内存）。 */
export type RoundState = {
  roundNo: number;
  playerCount: number;
  /** hands[seat] —— 服务端机密，禁止外发 */
  hands: CardId[][];
  turnSeat: number | null;
  leadCombo: Combo | null;
  leadSeat: number | null;
  /** 本手已「不要」的座位；领出即清空 */
  passedSeats: number[];
  finishOrder: number[];
  /** 本轮已打出的牌：公开信息，随每次出牌累积 */
  playedCards: CardId[];
  phase: RoundPhase;
  deadlineAt: number | null;
  seedCommit: string;
  seedReveal: string | null;
  ruleVersion: string;
  /** 亮牌（首局首出权）：仅公开牌 id 与持有座位 */
  markedCard: MarkedCard | null;
};

export type EngineErrorCode =
  | 'NOT_YOUR_TURN'
  | 'ILLEGAL_MOVE'
  | 'CARDS_NOT_OWNED'
  | 'CANNOT_PASS'
  | 'ROUND_NOT_PLAYING';

export type EngineFailure = { code: EngineErrorCode; message: string };

export type SeatTeam = 'A' | 'B';

export type RoomSeat = {
  seatNo: number;
  team: number;
  occupantType: 'human' | 'ai' | 'empty';
  userId: string | null;
  aiProfileId: string | null;
  nickname: string | null;
  ready: boolean;
  online: boolean;
  trustee: boolean;
};

