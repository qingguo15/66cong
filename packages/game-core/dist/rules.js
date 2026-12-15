"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DAO_PATTERN_NAMES = exports.DEFAULT_DAO_TABLE = exports.DEFAULT_RULE_VERSION = exports.DEFAULT_RULE_ID = void 0;
exports.createDefaultRuleConfig = createDefaultRuleConfig;
exports.DEFAULT_RULE_ID = 'shenyang-liuchong';
exports.DEFAULT_RULE_VERSION = '1.0.0';
exports.DEFAULT_DAO_TABLE = {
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
exports.DAO_PATTERN_NAMES = {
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
function createDefaultRuleConfig(overrides = {}) {
    const base = {
        version: exports.DEFAULT_RULE_VERSION,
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
            daoTable: { ...exports.DEFAULT_DAO_TABLE },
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
function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function deepMerge(base, patch) {
    if (!isPlainObject(patch))
        return base;
    const out = { ...base };
    for (const [key, value] of Object.entries(patch)) {
        const current = out[key];
        if (isPlainObject(value) && isPlainObject(current))
            out[key] = deepMerge(current, value);
        else if (value !== undefined)
            out[key] = value;
    }
    return out;
}
//# sourceMappingURL=rules.js.map