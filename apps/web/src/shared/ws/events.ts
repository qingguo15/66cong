import type { ServerEventPayloads, SnapshotDto } from '@6chong/protocol';

/**
 * 前端侧的协议扩展类型：规则文档新增的字段（亮牌、接风、道值/称号等）
 * 尚未进入 @6chong/protocol，这里做可选扩展，缺少时按 undefined 忽略。
 */

/** 亮牌：cardId 为被亮出的牌，seat 为持牌者座位 */
export type MarkedCard = { cardId: number; seat: number };

export type RoundSnapshot = NonNullable<SnapshotDto['round']> & {
  passedSeats?: number[];
  markedCard?: MarkedCard | null;
};

export type RoundRow = SnapshotDto['rounds'][number] & {
  dao?: number | null;
  pattern?: string | null;
  patternName?: string | null;
  passedSeats?: number[];
  markedCard?: MarkedCard | null;
};

export type RoomSnapshot = Omit<SnapshotDto, 'round' | 'rounds'> & {
  round: RoundSnapshot | null;
  rounds: RoundRow[];
};

export type RoundStartedPayload = ServerEventPayloads['game.round.started'] & {
  leadSeat?: number | null;
  markedCard?: MarkedCard | null;
};

export type DealtPayload = ServerEventPayloads['game.dealt'] & {
  markedCard?: MarkedCard | null;
};

export type PassedPayload = ServerEventPayloads['game.passed'] & {
  trickReset?: boolean;
  jiefeng?: boolean;
  nextLeadSeat?: number | null;
};

export type RoundEndedPayload = ServerEventPayloads['game.round.ended'] & {
  dao?: number | null;
  pattern?: string | null;
  patternName?: string | null;
};
