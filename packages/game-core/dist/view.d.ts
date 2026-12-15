import type { CardId } from './cards';
import type { PlayerView, RoundState } from './types';
/**
 * GameState → PlayerView 裁剪。只暴露公开信息 + 本人手牌。
 * 传入 seatNo = null 表示观战者：不返回任何手牌。
 */
export declare function toPlayerView(state: RoundState, seatNo: number | null): PlayerView;
/** 运行时断言：视图不得包含他人手牌（单测覆盖）。 */
export declare function assertNoForeignHands(view: PlayerView, ownSeat: number | null): void;
export declare function handOf(state: RoundState, seatNo: number): CardId[];
//# sourceMappingURL=view.d.ts.map