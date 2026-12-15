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
        markedCard: {
            enabled: boolean;
            rank: string;
            pick: 'random_one';
            reveal: 'after_deal';
        };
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
        resist: {
            enabled: boolean;
            condition: string;
            scope: string;
        };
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
        multipliers: {
            koumao: number;
        };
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
export type PlayInput = {
    cards: CardId[];
};
export type PlayValidation = {
    ok: true;
    combo: Combo;
} | {
    ok: false;
    code: EngineErrorCode;
    reason: string;
};
export type HintItem = {
    combo: Combo;
    cards: CardId[];
};
export type AutoAction = {
    action: 'play';
    cards: CardId[];
} | {
    action: 'pass';
};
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
export declare const DEFAULT_RULE_ID = "shenyang-liuchong";
export declare const DEFAULT_RULE_VERSION = "1.0.0";
export declare const DEFAULT_DAO_TABLE: Record<string, number>;
export declare const DAO_PATTERN_NAMES: Record<string, string>;
export declare function createDefaultRuleConfig(overrides?: DeepPartial<RuleConfig>): RuleConfig;
export type DeepPartial<T> = {
    [K in keyof T]?: T[K] extends Record<string, unknown> ? DeepPartial<T[K]> : T[K];
};
//# sourceMappingURL=rules.d.ts.map