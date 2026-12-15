import { type RuleConfig } from './rules';
/**
 * 结算（《沈阳六冲规则说明》§8）：纯函数，零和，可解释。
 *
 * 记分口径已做成配置：
 *   - dao_table（默认）：按 6 位走位查道表，-3~+3 道；
 *   - catch_count：按抓到人数 1/2/3 计分，大贡保 1 人。
 * 三项待确认的规则不影响本函数结构，只影响 config 取值。
 */
export type ScoreConfig = RuleConfig['score'];
export type RoundSettlementInput = {
    ruleVersion: string;
    /** 下标 = 座位号，值 = 队伍字母 */
    teams: Array<'A' | 'B'>;
    /** 实际出完顺序（座位号），只包含已出完的人 */
    finishOrder: number[];
    seats: Array<{
        seatNo: number;
        isAi: boolean;
        userId?: string;
    }>;
    playerCount: number;
    config: ScoreConfig;
};
export type RoundScoreEntry = {
    seatNo: number;
    team: 'A' | 'B';
    deltaPoints: number;
    reasons: string[];
    finishRank: number | null;
    isDazhong: boolean;
    isCaught: boolean;
};
export type RoundScore = {
    perSeat: RoundScoreEntry[];
    /** [team0, team1] 队伍分（队内各座同值，禁止 SUM） */
    teamPoints: [number, number];
    winnerTeam: 0 | 1 | null;
    settled: boolean;
    /** 甲队（A）视角的道值 */
    dao: number;
    pattern: string;
    patternName: string;
    koumao: boolean;
    caughtSeats: number[];
};
/** A↔B 互换 */
export declare function swapPattern(pattern: string): string;
/** 展开为 20 种走位（10 个归一化走位 × 正反），供 UI 道表展示与校验。 */
export declare function expandDaoTable(table: Record<string, number>): Record<string, number>;
/** 走位归一化：保证首位是 A，返回 {key, flip} */
export declare function normalizePattern(pattern: string): {
    key: string;
    flip: boolean;
};
/**
 * 构造 6 位走位串（§8.3）：
 * 按出完顺序记录队伍，直到某队出现第 3 人；其余位用输方补齐。
 */
export declare function buildPattern(finishOrder: number[], teams: Array<'A' | 'B'>, playerCount: number): {
    pattern: string;
    winnerLetter: 'A' | 'B' | null;
    caughtSeats: number[];
    finishedCount: Record<'A' | 'B', number>;
};
export declare function scoreRound(input: RoundSettlementInput): RoundScore;
//# sourceMappingURL=scoring.d.ts.map