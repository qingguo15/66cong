import { Controller, Get, Param, Query } from '@nestjs/common';
import { paginationSchema, type MatchScoreDto, type MatchSummaryDto, type RoundDto } from '@6chong/protocol';
import { CurrentUser } from '../../common/auth.decorators';
import type { Principal } from '../auth/auth.service';
import { MatchService } from './match.service';

@Controller()
export class MatchController {
  constructor(private readonly matches: MatchService) {}

  @Get('matches/:matchId')
  detail(@Param('matchId') matchId: string): Promise<MatchSummaryDto> {
    return this.matches.summary(matchId);
  }

  @Get('matches/:matchId/rounds')
  rounds(
    @Param('matchId') matchId: string,
    @Query() query: unknown,
  ): Promise<{ items: RoundDto[]; nextCursor: string | null }> {
    const { limit, cursor } = paginationSchema.parse(query ?? {});
    return this.matches.rounds(matchId, limit, cursor ?? null);
  }

  @Get('matches/:matchId/scores')
  scores(@Param('matchId') matchId: string): Promise<MatchScoreDto> {
    return this.matches.scores(matchId);
  }

  @Get('matches/:matchId/replay')
  replay(@Param('matchId') matchId: string) {
    return this.matches.replay(matchId);
  }

  @Get('users/me/matches')
  myMatches(
    @CurrentUser() user: Principal,
    @Query() query: unknown,
  ): Promise<{ items: MatchSummaryDto[]; nextCursor: string | null }> {
    const { limit, cursor } = paginationSchema.parse(query ?? {});
    return this.matches.myMatches(user.userId, limit, cursor ?? null);
  }
}
