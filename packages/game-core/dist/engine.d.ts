import type { CardId } from './cards';
import type { Combo } from './moves';
import type { EngineFailure, MarkedCard, RoundState } from './types';
import type { RuleSet } from './rules';
/**
 * 牌局状态机（《沈阳六冲规则说明》§6）：
 *   - 回合串行，跳过已出完的座位；
 *   - 其余在场玩家全部「不要」→ 牌权重置；
 *   - 若最后出牌者已出完 → 接风：队友（隔位）领出，队友也出完则顺延下一个在场玩家；
 *   - 任意一队 3 人出完即结束。
 * 牌型与压制关系由 RuleSet 裁决，这里不写死。
 */
export type CreateRoundParams = {
    roundNo: number;
    hands: CardId[][];
    /** 首出座位（亮牌持有者 / 上局大贡） */
    leadSeat: number;
    seedCommit: string;
    seedReveal?: string | null;
    ruleVersion: string;
    deadlineAt: number | null;
    markedCard?: MarkedCard | null;
};
export declare function createRound(params: CreateRoundParams): RoundState;
export type PlayApplied = {
    state: RoundState;
    combo: Combo;
    finishedSeat: number | null;
    roundOver: boolean;
};
export type ApplyPlayResult = {
    ok: true;
    value: PlayApplied;
} | {
    ok: false;
    error: EngineFailure;
};
export declare function applyPlay(state: RoundState, seatNo: number, cards: CardId[], ruleSet: RuleSet, now: number): ApplyPlayResult;
export type ApplyPassResult = {
    ok: true;
    value: {
        state: RoundState;
        trickReset: boolean;
        jiefeng: boolean;
        leadSeat: number | null;
    };
} | {
    ok: false;
    error: EngineFailure;
};
export declare function applyPass(state: RoundState, seatNo: number, ruleSet: RuleSet, now: number): ApplyPassResult;
/** 接风：最后出牌者已出完时，队友优先；队友也出完则顺延下一个在场玩家。 */
export declare function resolveTrickLeader(state: RoundState, ruleSet: RuleSet): number | null;
export type TimeoutResult = {
    state: RoundState;
    action: 'pass' | 'play';
    cards: CardId[];
};
/** 超时自动动作：领出必出最小单张；跟牌默认过（配置可改）。 */
export declare function applyTimeout(state: RoundState, seatNo: number, ruleSet: RuleSet, now: number): TimeoutResult | null;
/** 一队 3 人全部出完即结束（finish 配置的默认口径）。 */
export declare function isRoundOver(hands: CardId[][], playerCount: number, finishOrder?: number[]): boolean;
export declare function nextActiveSeatFrom(hands: CardId[][], from: number, playerCount: number): number | null;
/** 首出权（§6.2）：首局亮牌持有者；第 2 局起由上局大贡先出。 */
export declare function decideFirstLead(params: {
    roundNo: number;
    firstLead: 'marked_card' | 'random' | 'last_dazhong';
    firstLeadNextRounds: 'last_dazhong' | 'last_winner_team' | 'random';
    markedSeat: number | null;
    lastDazhongSeat: number | null;
}): number;
export declare function teamsOf(playerCount: number): Array<'A' | 'B'>;
/** 首局亮牌：在发好的手牌里找指定点数的一张（确定性扫描，便于复算）。 */
export declare function findMarkedCard(hands: CardId[][], rankMatches: (card: CardId) => boolean): MarkedCard | null;
//# sourceMappingURL=engine.d.ts.map