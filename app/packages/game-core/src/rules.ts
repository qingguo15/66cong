import type { CardId, Rank } from './cards';
import type { Combo } from './moves';
import type { EngineErrorCode, PlayerView } from './types';
import type { RoundSettlementInput, RoundScore } from './scoring';

/**
 * 规则包（唯一裁决入口）。
 *
 * 依据《沈阳六冲规则说明》v1.0 §11.2 落地，所有会因地区/房间变化的参数都在 rule_config。
 * 三项用户仍在确认的规则已做成开关（见 confirmations）：
 *   1) 计分口径 score.mode = dao_table | catch_count
 *   2) 是否进贡 tribute.enabled
 *   3) 首局先出 turn.firstLead = marked_card | random | last_dazhong
 * 规则语义变更必须升级 version 并保留旧版本实现，历史对局按当时版本重放。
 */

export type RuleConfig = {
  version: string;
  preset: string;
  /** 待用户拍板的三项（不影响代码结构，只影响默认值与 UI 提示） */
  confirmations: {
    scoringMode: 'pending' | 'confirmed';
    tribute: 'pending' | 'confirmed';
    firstLead: 'pending' | 'confirmed';
  };
  table: {
    players: number;
    teams: number;
    teamSize: number;
    /** 座位号(0-5) → 队伍字母；隔位同队 */
    seatTeam: Record<string, 'A' | 'B'>;
    turnDirection: 'counter_clockwise' | 'clockwise';
    nextSeatRule: 'seat_plus_1';
  };
  deck: {
    decks: number;
    cardsTotal: number;
    handSize: number;
    jokersPerDeck: number;
    dealMode: 'round_robin' | 'block';
    shuffle: 'server_seeded_csprng';
    commitReveal: boolean;
    markedCard: { enabled: boolean; rank: string; pick: 'random_one'; reveal: 'after_deal' };
  };
  ranks: {
    order: readonly string[];
    ignoreSuit: boolean;
    wildRanks: readonly Rank[];
    wildRule: 'min_of_set';
    bothJokersAsSmallJoker: boolean;
    wildCanExceedSelf: boolean;
  };
  pattern: {
    types: readonly string[];
    minCards: number;
    maxCards: number;
    allowStraight: boolean;
    allowBomb: boolean;
    mustSameCount: boolean;
    mustGreaterRank: boolean;
    beatTeammate: boolean;
  };
  turn: {
    firstLead: 'marked_card' | 'random' | 'last_dazhong';
    firstLeadNextRounds: 'last_dazhong' | 'last_winner_team' | 'random';
    passLocksThisTrick: boolean;
    resetOnAllPass: boolean;
    jiefeng: 'teammate' | 'next_seat' | 'off';
    jiefengFallback: 'next_active_seat';
    turnTimeoutSec: number;
    autoPassOnTimeout: boolean;
    firstLeadTimeoutPolicy: 'play_lowest_single';
    jingShouAnnounce: boolean;
    jingShouPenaltyDao: number;
  };
  finish: {
    endWhenTeamAllOut: boolean;
    caughtByRemainingCards: boolean;
    allowSpectateAfterOut: boolean;
    allowTeammateSeeHand: boolean;
    allowTeammateProxyPlay: boolean;
  };
  tribute: {
    enabled: boolean;
    unit: 'dao';
    cardsPerDao: number;
    payer: 'niangniang';
    payerSplit: 'one_each_then_extra_to_last';
    cardToPay: 'highest';
    receiverOrder: readonly string[];
    returnCard: 'lowest';
    returnCount: 'same_as_received';
    resist: { enabled: boolean; condition: string; scope: string };
    firstLeadAfterTribute: string;
  };
  score: {
    mode: 'dao_table' | 'catch_count';
    baseScore: number;
    scorePerDao: number;
    distributeTo: 'each_player';
    zeroSum: boolean;
    capDao: number;
    dazhongProtect: boolean;
    dazhongProtectCount: number;
    multipliers: { koumao: number };
    daoTable: Record<string, number>;
    catchCountTable: Record<string, number>;
  };
  match: {
    rounds: number;
    totalMode: 'sum';
    tieAllowed: boolean;
    abandonPenaltyDao: number;
    abandonPenaltyMode: 'koumao';
  };
};

export type PlayInput = { cards: CardId[] };

export type PlayValidation =
  | { ok: true; combo: Combo }
  | { ok: false; code: EngineErrorCode; reason: string };

export type HintItem = { combo: Combo; cards: CardId[] };

export type AutoAction = { action: 'play'; cards: CardId[] } | { action: 'pass' };

/** 规则包接口：所有裁决都必须经过这里，客户端 / AI / 语音不例外。 */
export type RuleSet = {
  readonly id: string;
  readonly version: string;
  readonly config: RuleConfig;
  seatTeam(seatNo: number): 'A' | 'B';
  effectiveRank(cards: CardId[]): Rank | null;
  validatePlay(view: PlayerView, play: PlayInput): PlayValidation;
  compare(a: Combo, b: Combo): number;
  enumerateMoves(view: PlayerView): Combo[];
  hint(view: PlayerView): HintItem[];
  autoAction(view: PlayerView, forcePlay?: boolean): AutoAction;
  scoreRound(input: RoundSettlementInput): RoundScore;
};

export const DEFAULT_RULE_ID = 'shenyang-liuchong';
export const DEFAULT_RULE_VERSION = '1.0.0';

export const DEFAULT_DAO_TABLE: Record<string, number> = {
  AAABBB: 3,
  AABABB: 2,
  AABBAB: 2,
  AABBBA: 0,
  ABAABB: 1,
  ABABAB: 2,
  ABABBA: 0,
  ABBAAB: 2,
  ABBABA: 0,
  ABBBAA: -1,
};

export const DAO_PATTERN_NAMES: Record<string, string> = {
  AAABBB: '扣帽',
  AABABB: '大二贡联手',
  AABBAB: '大二贡联手',
  AABBBA: '平道',
  ABAABB: '赖道',
  ABABAB: '肥条',
  ABABBA: '平道',
  ABBAAB: '肥条',
  ABBABA: '平道',
  ABBBAA: '反牵',
};

export function createDefaultRuleConfig(overrides: DeepPartial<RuleConfig> = {}): RuleConfig {
  const base: RuleConfig = {
    version: DEFAULT_RULE_VERSION,
    preset: 'shenyang_standard',
    confirmations: { scoringMode: 'confirmed', tribute: 'confirmed', firstLead: 'confirmed' },
    table: {
      players: 6,
      teams: 2,
      teamSize: 3,
      seatTeam: { '0': 'A', '1': 'B', '2': 'A', '3': 'B', '4': 'A', '5': 'B' },
      turnDirection: 'counter_clockwise',
      nextSeatRule: 'seat_plus_1',
    },
    deck: {
      decks: 6,
      cardsTotal: 324,
      handSize: 54,
      jokersPerDeck: 2,
      dealMode: 'round_robin',
      shuffle: 'server_seeded_csprng',
      commitReveal: true,
      markedCard: { enabled: true, rank: 'any', pick: 'random_one', reveal: 'after_deal' },
    },
    ranks: {
      order: ['BJ', 'SJ', '3', '2', 'A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4'],
      ignoreSuit: true,
      wildRanks: ['BJ', 'SJ', '3', '2'],
      wildRule: 'min_of_set',
      bothJokersAsSmallJoker: true,
      wildCanExceedSelf: false,
    },
    pattern: {
      types: ['same_rank_n'],
      minCards: 1,
      maxCards: 24,
      allowStraight: false,
      allowBomb: false,
      mustSameCount: true,
      mustGreaterRank: true,
      beatTeammate: true,
    },
    turn: {
      firstLead: 'marked_card',
      firstLeadNextRounds: 'last_dazhong',
      passLocksThisTrick: true,
      resetOnAllPass: true,
      jiefeng: 'teammate',
      jiefengFallback: 'next_active_seat',
      turnTimeoutSec: 20,
      autoPassOnTimeout: true,
      firstLeadTimeoutPolicy: 'play_lowest_single',
      jingShouAnnounce: false,
      jingShouPenaltyDao: 0,
    },
    finish: {
      endWhenTeamAllOut: true,
      caughtByRemainingCards: true,
      allowSpectateAfterOut: true,
      allowTeammateSeeHand: false,
      allowTeammateProxyPlay: false,
    },
    tribute: {
      enabled: false,
      unit: 'dao',
      cardsPerDao: 1,
      payer: 'niangniang',
      payerSplit: 'one_each_then_extra_to_last',
      cardToPay: 'highest',
      receiverOrder: ['dazhong', 'ergong', 'sangong'],
      returnCard: 'lowest',
      returnCount: 'same_as_received',
      resist: { enabled: false, condition: 'double_big_joker_or_double_small_joker', scope: 'payer' },
      firstLeadAfterTribute: 'dazhong',
    },
    score: {
      mode: 'dao_table',
      baseScore: 1,
      scorePerDao: 1,
      distributeTo: 'each_player',
      zeroSum: true,
      capDao: 3,
      dazhongProtect: true,
      dazhongProtectCount: 1,
      multipliers: { koumao: 1 },
      daoTable: { ...DEFAULT_DAO_TABLE },
      catchCountTable: { '1': 1, '2': 2, '3': 3 },
    },
    match: {
      rounds: 8,
      totalMode: 'sum',
      tieAllowed: true,
      abandonPenaltyDao: 3,
      abandonPenaltyMode: 'koumao',
    },
  };
  return deepMerge(base, overrides);
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Record<string, unknown> ? DeepPartial<T[K]> : T[K];
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deepMerge<T>(base: T, patch: unknown): T {
  if (!isPlainObject(patch)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(patch)) {
    const current = out[key];
    if (isPlainObject(value) && isPlainObject(current)) out[key] = deepMerge(current, value);
    else if (value !== undefined) out[key] = value;
  }
  return out as T;
}

