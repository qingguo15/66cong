import { Injectable } from '@nestjs/common';
import type {
  MatchScoreDto,
  MatchSummaryDto,
  RoundDto,
} from '@6chong/protocol';
import { fail } from '../../common/errors';
import { PersistenceService } from '../../infra/persistence/persistence.service';
import type { MatchRecord, RoundRecord } from '../../infra/persistence/types';
import { UserService } from '../user/user.service';
import { RoomManager } from '../game/room-manager';

@Injectable()
export class MatchService {
  constructor(
    private readonly persistence: PersistenceService,
    private readonly users: UserService,
    private readonly manager: RoomManager,
  ) {}

  async summary(matchId: string): Promise<MatchSummaryDto> {
    const match = await this.persistence.port.getMatch(matchId);
    if (!match) fail('ROOM_NOT_FOUND', '对局不存在');
    return this.toSummary(match);
  }

  private async toSummary(match: MatchRecord): Promise<MatchSummaryDto> {
    // 进行中的对局优先用内存 Actor（含最新一手未落库的比分）；
    // 已结束/已中止的对局一律读库，保证历史查询口径只来自 PostgreSQL。
    const live =
      match.status === 'PLAYING' ? this.manager.findActorByMatch(match.id) : null;
    if (live && live.state.matchStatus === 'PLAYING') {
      const playerCount = live.state.config.playerCount;
      return {
        id: match.id,
        roomId: live.state.id,
        roomCode: live.state.code,
        mode: live.state.config.mode,
        status: 'PLAYING',
        ruleSetId: live.state.ruleSetId,
        ruleVersion: live.state.ruleVersion,
        plannedRounds: live.state.config.plannedRounds,
        roundsPlayed: live.state.rounds.length,
        winnerTeam: null,
        startedAt: match.startedAt,
        endedAt: null,
        players: live.state.seats.slice(0, playerCount).map((seat) => ({
          seatNo: seat.seatNo,
          nickname: seat.nickname ?? (seat.occupantType === 'ai' ? 'AI' : '玩家'),
          isAi: seat.occupantType === 'ai',
          totalPoints: live.state.scores[seat.seatNo] ?? 0,
        })),
      };
    }
    const scores = await this.persistence.port.getMatchScores(match.id);
    const players = await Promise.all(
      scores.map(async (score) => {
        const user = score.userId ? await this.users.findById(score.userId) : null;
        return {
          seatNo: score.seatNo,
          nickname: user?.nickname ?? (score.userId ? '玩家' : 'AI'),
          isAi: !score.userId,
          totalPoints: score.totalPoints,
        };
      }),
    );
    return {
      id: match.id,
      roomId: match.roomId,
      roomCode: match.roomCode,
      mode: match.mode,
      status: match.status,
      ruleSetId: match.ruleSetId,
      ruleVersion: match.ruleVersion,
      plannedRounds: match.plannedRounds,
      roundsPlayed: scores[0]?.roundsPlayed ?? 0,
      winnerTeam: match.winnerTeam,
      startedAt: match.startedAt,
      endedAt: match.endedAt,
      players,
    };
  }

  async rounds(
    matchId: string,
    limit: number,
    cursor: string | null,
  ): Promise<{ items: RoundDto[]; nextCursor: string | null }> {
    const page = await this.persistence.port.listRounds(matchId, limit, cursor);
    return { items: page.items.map(toRoundDto), nextCursor: page.nextCursor };
  }

  async scores(matchId: string): Promise<MatchScoreDto> {
    const match = await this.persistence.port.getMatch(matchId);
    if (!match) fail('ROOM_NOT_FOUND', '对局不存在');
    const live =
      match.status === 'PLAYING' ? this.manager.findActorByMatch(matchId) : null;
    if (live && live.state.matchStatus === 'PLAYING') {
      return {
        roundsPlayed: live.state.rounds.length,
        teams: [0, 1].map((team) => ({
          team,
          totalPoints: live.state.scores[team] ?? 0,
        })),
        seats: live.state.scores.slice(0, live.state.config.playerCount).map((totalPoints, seatNo) => ({
          seatNo,
          team: seatNo % 2,
          totalPoints,
        })),
      };
    }
    const scores = await this.persistence.port.getMatchScores(matchId);
    return {
      roundsPlayed: scores[0]?.roundsPlayed ?? 0,
      teams: [0, 1].map((team) => ({
        team,
        totalPoints: scores.find((score) => score.team === team)?.totalPoints ?? 0,
      })),
      seats: scores.map((score) => ({
        seatNo: score.seatNo,
        team: score.team,
        totalPoints: score.totalPoints,
      })),
    };
  }

  async myMatches(
    userId: string,
    limit: number,
    cursor: string | null,
  ): Promise<{ items: MatchSummaryDto[]; nextCursor: string | null }> {
    const page = await this.persistence.port.listMatchesByUser(userId, limit, cursor);
    const persisted = await Promise.all(page.items.map((match) => this.toSummary(match)));
    const live = await Promise.all(
      this.manager
        .activeActorsOfUser(userId)
        .map(async (actor) => {
          const match = actor.state.matchId
            ? await this.persistence.port.getMatch(actor.state.matchId)
            : null;
          return match
            ? this.toSummary(match)
            : ({
                id: actor.state.matchId ?? '',
                roomId: actor.state.id,
                roomCode: actor.state.code,
                mode: actor.state.config.mode,
                status: 'PLAYING',
                ruleSetId: actor.state.ruleSetId,
                ruleVersion: actor.state.ruleVersion,
                plannedRounds: actor.state.config.plannedRounds,
                roundsPlayed: actor.state.rounds.length,
                winnerTeam: null,
                startedAt: actor.state.createdAt,
                endedAt: null,
                players: [],
              } satisfies MatchSummaryDto);
        }),
    );
    const liveIds = new Set(live.map((item) => item.id));
    const items = [...live, ...persisted.filter((item) => !liveIds.has(item.id))].slice(0, limit);
    return { items, nextCursor: page.nextCursor };
  }

  async replay(matchId: string): Promise<{
    match: MatchSummaryDto;
    rounds: RoundDto[];
    events: Array<{ seq: number; type: string; payload: unknown; createdAt: string }>;
    seedReveal: string | null;
  }> {
    const match = await this.persistence.port.getMatch(matchId);
    if (!match) fail('ROOM_NOT_FOUND', '对局不存在');
    const summary = await this.toSummary(match);
    const page = await this.persistence.port.listRounds(matchId, 50, null);
    const events = await this.persistence.port.listEvents(matchId);
    return {
      match: summary,
      rounds: page.items.map(toRoundDto),
      events: events.map((event) => ({
        seq: event.seq,
        type: event.type,
        payload: event.payload,
        createdAt: event.createdAt,
      })),
      seedReveal: match.seedReveal,
    };
  }
}

function toRoundDto(round: RoundRecord): RoundDto {
  return {
    roundNo: round.roundNo,
    dealerSeat: round.dealerSeat,
    status: round.status,
    finishOrder: round.finishOrder,
    seedCommit: round.seedCommit,
    seedReveal: round.seedReveal,
    startedAt: round.startedAt,
    endedAt: round.endedAt,
    results: round.results.map((row) => ({
      seatNo: row.seatNo,
      team: row.team,
      finishRank: row.finishRank,
      isDazhong: row.isDazhong,
      isCaught: row.isCaught,
      deltaPoints: row.deltaPoints,
      reasons: row.reasons,
    })),
  };
}
