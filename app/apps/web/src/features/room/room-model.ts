import type { RoomDto, SeatDto, SnapshotDto } from '@6chong/protocol';

export type SeatView = {
  seatNo: number;
  /** 展示用座位号 1..6（原型 SEAT_POS 的键） */
  displayNo: number;
  team: number;
  occupantType: 'human' | 'ai' | 'empty';
  userId: string | null;
  nickname: string;
  avatarUrl: string | null;
  ready: boolean;
  online: boolean;
  trustee: boolean;
  isOwner: boolean;
  isBench: boolean;
  totalPoints: number;
  handCount: number;
  aiLevel: string | null;
  /** 已有真人申请接管该 AI 座位（下一轮生效） */
  pendingTakeover: { userId: string; nickname: string; effectiveRound: number } | null;
  isMe: boolean;
};

const ALL_SEATS = [0, 1, 2, 3, 4, 5];

/** REST 快照（含配置）+ WS 快照（实时态）合成展示模型 */
export function toSeatViews(
  room: RoomDto | null,
  snapshot: SnapshotDto | null,
  userId: string | null,
): SeatView[] {
  const restSeats = new Map<number, SeatDto>();
  for (const seat of room?.seats ?? []) restSeats.set(seat.seatNo, seat);

  const liveSeats = new Map<number, SnapshotDto['seats'][number]>();
  for (const seat of snapshot?.seats ?? []) liveSeats.set(seat.seatNo, seat);

  const numbers = new Set<number>(ALL_SEATS);
  for (const no of restSeats.keys()) numbers.add(no);
  for (const no of liveSeats.keys()) numbers.add(no);

  return [...numbers]
    .sort((a, b) => a - b)
    .map((seatNo) => {
      const rest = restSeats.get(seatNo);
      const live = liveSeats.get(seatNo);
      const occupantType = (live?.occupantType ?? rest?.occupantType ?? 'empty') as SeatView['occupantType'];
      const occupied = occupantType !== 'empty';
      const seatUserId = live?.userId ?? rest?.userId ?? null;
      const nickname =
        live?.nickname ?? rest?.nickname ?? (occupantType === 'ai' ? 'AI 玩家' : '空位');

      return {
        seatNo,
        displayNo: seatNo + 1,
        team: live?.team ?? rest?.team ?? seatNo % 2,
        occupantType,
        userId: seatUserId,
        nickname,
        avatarUrl: live?.avatarUrl ?? rest?.avatarUrl ?? null,
        ready: live?.ready ?? rest?.ready ?? false,
        online: occupied ? (live?.online ?? rest?.online ?? true) : false,
        trustee: live?.trustee ?? rest?.trustee ?? false,
        isOwner: live?.isOwner ?? rest?.isOwner ?? false,
        isBench: live?.isBench ?? rest?.isBench ?? false,
        totalPoints: live?.totalPoints ?? rest?.totalPoints ?? 0,
        handCount: live?.handCount ?? rest?.handCount ?? 0,
        aiLevel: live?.aiLevel ?? rest?.aiLevel ?? null,
        pendingTakeover: live?.pendingTakeover ?? rest?.pendingTakeover ?? null,
        isMe: Boolean(userId && seatUserId && userId === seatUserId),
      };
    });
}

export function roomStatus(
  room: RoomDto | null,
  snapshot: SnapshotDto | null,
): string {
  return snapshot?.room.status ?? room?.status ?? 'WAITING';
}

export function roomPlayerCount(
  room: RoomDto | null,
  snapshot: SnapshotDto | null,
): number {
  return room?.playerCount ?? snapshot?.room.playerCount ?? 6;
}

export function roomCodeOf(room: RoomDto | null, snapshot: SnapshotDto | null): string {
  return room?.code ?? snapshot?.room.code ?? '';
}

/** 参与本局的座位（固定 6 座全部参与，空位由 AI 补位后开局） */
export function activeSeats(seats: SeatView[]): SeatView[] {
  return seats.filter((seat) => seat.occupantType !== 'empty');
}

export function onlineCount(seats: SeatView[]): number {
  return seats.filter((seat) => seat.occupantType !== 'empty' && seat.online).length;
}

export function teamLabel(team: number): string {
  return team === 0 ? 'A 队' : 'B 队';
}

export function teamTotals(scores: Array<{ seatNo: number; team: number; totalPoints: number }>): [
  number,
  number,
] {
  let team0 = 0;
  let team1 = 0;
  const seen0 = new Set<number>();
  const seen1 = new Set<number>();
  for (const row of scores) {
    if (row.team === 0 && !seen0.has(row.seatNo)) {
      seen0.add(row.seatNo);
      team0 = row.totalPoints;
    } else if (row.team === 1 && !seen1.has(row.seatNo)) {
      seen1.add(row.seatNo);
      team1 = row.totalPoints;
    }
  }
  return [team0, team1];
}
