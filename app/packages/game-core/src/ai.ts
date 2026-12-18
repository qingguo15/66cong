import { RANKS, groupCardsByRank, isJokerRank, rankOf, rankStrength, type Rank } from './cards';
import { pickCardsForCombo, type Combo } from './moves';
import type { RuleSet } from './rules';
import { decideBySearch } from './search';
import type { AiLevel, PlayerView } from './types';

/**
 * 规则型 AI：只读 PlayerView（自己手牌 + 公开信息：各家张数、已出牌、当前牌权），
 * 不接触任何暗牌。难度只影响决策，不改规则。
 *
 *  - 入门 novice：合法即可，多出单张陪练；
 *  - 标准 skilled：启发式 + 硬约束（不拆整组、不早甩王/3/2、不压队友）；
 *  - 高手 master：确定化采样 + 向前推演搜索（见 search.ts），按整队胜负/道值/剩余牌差选点，
 *    超预算或数据不自洽时回退到启发式。
 *
 * 配合硬约束：队友持有牌权时不压（所有难度一致），避免同队互相拆台。
 */

export type AiDecision = { combo: Combo | null; cards: number[] };

const CONTROL_RANKS: readonly Rank[] = ['BJ', 'SJ', '3', '2'];
const PASS: AiDecision = { combo: null, cards: [] };

type Group = { rank: Rank; count: number; first: number };

export function decideMove(
  view: PlayerView,
  ruleSet: RuleSet,
  level: AiLevel,
  rng: () => number = Math.random,
): AiDecision {
  const fallback = decideHeuristic(view, ruleSet, level, rng);
  if (level !== 'master') return fallback;
  // 配合硬约束：队友持有牌权 / 无牌可压 → 直接过，搜索不得翻案
  if (view.leadCombo !== null && fallback.cards.length === 0) return fallback;
  // 高手档：搜索式决策；搜索不可用（超时/数据异常）时用启发式兜底
  const searched = decideBySearch(view, ruleSet, rng, { fallback });
  return searched ?? fallback;
}

/** 启发式决策（标准/入门档本体，同时作为高手档的兜底与候选）。 */
export function decideHeuristic(
  view: PlayerView,
  ruleSet: RuleSet,
  level: AiLevel,
  rng: () => number = Math.random,
): AiDecision {
  const hand = view.hand;
  if (hand.length === 0) return PASS;
  const wildRanks = ruleSet.config.ranks.wildRanks;
  const following = view.leadCombo !== null;

  // 队友牌权：不压（配合硬约束，所有难度一致）
  if (
    following &&
    view.leadSeat !== null &&
    view.leadSeat !== view.seatNo &&
    ruleSet.seatTeam(view.leadSeat) === ruleSet.seatTeam(view.seatNo)
  ) {
    return PASS;
  }

  const moves = ruleSet.enumerateMoves(view);
  if (moves.length === 0) return PASS;

  if (level === 'novice') return noviceMove(view, ruleSet, moves, wildRanks, rng);

  const groups = groupCardsByRank(hand).map((group) => ({
    rank: group.rank,
    count: group.cards.length,
    first: group.cards[0],
  }));

  return following
    ? followMove(view, ruleSet, moves, wildRanks, level, groups)
    : leadMove(view, ruleSet, wildRanks, level, groups);
}

/* ------------------------------ 入门 ------------------------------ */

function noviceMove(
  view: PlayerView,
  ruleSet: RuleSet,
  moves: Combo[],
  wildRanks: readonly Rank[],
  rng: () => number,
): AiDecision {
  const following = view.leadCombo !== null;
  let pool = moves;
  if (!following) {
    const singles = moves.filter((move) => move.count === 1);
    if (singles.length > 0) pool = singles;
  } else {
    pool = moves.slice(0, Math.min(3, moves.length));
  }
  const index = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return resolve(view, ruleSet, pool[index], wildRanks);
}

/* ------------------------------ 领出 ------------------------------ */

function leadMove(
  view: PlayerView,
  ruleSet: RuleSet,
  wildRanks: readonly Rank[],
  level: AiLevel,
  groups: Group[],
): AiDecision {
  const maxCards = ruleSet.config.pattern.maxCards;
  const hand = view.hand;

  // 高手：能一次走完就直接走完
  if (level === 'master' && hand.length > 1) {
    const whole = ruleSet.validatePlay(view, { cards: hand });
    if (whole.ok && whole.combo.count === hand.length) {
      return { combo: whole.combo, cards: [...hand] };
    }
  }

  const usable = groups.filter((group) => group.count > 0 && group.count <= maxCards);
  if (usable.length === 0) return PASS;

  const oppMin = minCount(opponentCounts(view, ruleSet));
  const mateMin = minCount(teammateCounts(view, ruleSet));

  if (level === 'skilled') {
    // 标准档硬约束：手里还有非控制牌可领时，不先甩王和 3、2；整组领出不拆牌
    const safeGroups = usable.filter((group) => !CONTROL_RANKS.includes(group.rank));
    const leadPool = safeGroups.length > 0 ? safeGroups : usable;
    return resolve(view, ruleSet, standardLead(leadPool, true), wildRanks);
  }

  // 高手：队友快走完且比对手更接近出完 → 先出孤立小牌，把出牌机会留给队友
  if (mateMin <= 3 && mateMin < oppMin) {
    const lone = usable
      .filter((group) => group.count === 1 && !CONTROL_RANKS.includes(group.rank))
      .sort((a, b) => rankStrength(a.rank) - rankStrength(b.rank));
    if (lone.length > 0) {
      return resolve(view, ruleSet, { rank: lone[0].rank, count: 1 }, wildRanks);
    }
  }

  // 高手：对手快走完时优先甩最多的整组（张数多于对手剩余，对面接不住）
  if (oppMin <= 2) {
    const blocks = usable.filter((group) => group.count > oppMin);
    if (blocks.length > 0) {
      blocks.sort((a, b) => b.count - a.count || rankStrength(a.rank) - rankStrength(b.rank));
      return resolve(view, ruleSet, { rank: blocks[0].rank, count: blocks[0].count }, wildRanks);
    }
  }

  // 常规领出：整组出牌不拆牌，先甩点数小的长组，大牌留作控场
  return resolve(view, ruleSet, standardLead(usable, false), wildRanks);
}

/** 整组领出：优先张数多的组；同长度时标准档按花色顺序、高手档先出小点数。 */
function standardLead(groups: Group[], bySuit: boolean): Combo {
  const multi = groups
    .filter((group) => group.count > 1)
    .sort(
      (a, b) =>
        b.count - a.count ||
        (bySuit ? (a.first % 4) - (b.first % 4) : rankStrength(a.rank) - rankStrength(b.rank)),
    );
  if (multi.length > 0) return { rank: multi[0].rank, count: multi[0].count };
  const singles = groups.slice().sort((a, b) => rankStrength(a.rank) - rankStrength(b.rank));
  return { rank: singles[0].rank, count: 1 };
}

/* ------------------------------ 跟牌 ------------------------------ */

function followMove(
  view: PlayerView,
  ruleSet: RuleSet,
  moves: Combo[],
  wildRanks: readonly Rank[],
  level: AiLevel,
  groups: Group[],
): AiDecision {
  const counts = new Map(groups.map((group) => [group.rank, group.count] as const));
  const scored: Array<{ combo: Combo; cards: number[]; cost: number; breaks: boolean }> = [];
  for (const combo of moves) {
    const cards = pickCardsForCombo(view.hand, combo, wildRanks);
    if (cards.length !== combo.count) continue;
    const priced = followCost(combo, cards, counts, wildRanks);
    scored.push({ combo, cards, cost: priced.cost, breaks: priced.breaks });
  }
  if (scored.length === 0) return PASS;

  if (level === 'master') {
    // 记牌：压出去后没人能再压的组合，优先（稳稳拿下牌权）
    const remaining = remainingByRank(view, ruleSet, counts);
    const safe = scored
      .filter((item) =>
        RANKS.every(
          (rank) =>
            rankStrength(rank) <= rankStrength(item.combo.rank) ||
            (remaining.get(rank) ?? 0) < item.combo.count,
        ),
      )
      .sort((a, b) => a.cost - b.cost);
    if (safe.length > 0) return { combo: safe[0].combo, cards: safe[0].cards };

    // 对手快走完：必须拦，哪怕动用控制牌（用最小代价压住）
    if (minCount(opponentCounts(view, ruleSet)) <= 2) {
      scored.sort((a, b) => a.cost - b.cost);
      return { combo: scored[0].combo, cards: scored[0].cards };
    }
  }

  // 标准/入门：先保整组（有不拆组的压法就不拆），再比代价
  scored.sort((a, b) => Number(a.breaks) - Number(b.breaks) || a.cost - b.cost);
  return { combo: scored[0].combo, cards: scored[0].cards };
}

/** 跟牌成本：点数越小越便宜；用活牌顶替、拆散整组、动用控制牌都会加价。 */
function followCost(
  combo: Combo,
  cards: number[],
  counts: Map<Rank, number>,
  wildRanks: readonly Rank[],
): { cost: number; breaks: boolean } {
  let cost = rankStrength(combo.rank) * 10;
  let breaks = false;
  const used = new Map<Rank, number>();
  for (const card of cards) {
    const rank = rankOf(card);
    used.set(rank, (used.get(rank) ?? 0) + 1);
    if (rank !== combo.rank && wildRanks.includes(rank)) cost += 28;
  }
  for (const [rank, usedCount] of used) {
    const before = counts.get(rank) ?? 0;
    if (before >= 2 && before - usedCount === 1) {
      cost += 22;
      breaks = true;
    }
  }
  if (CONTROL_RANKS.includes(combo.rank)) cost += 18;
  return { cost, breaks };
}

/* ------------------------------ 工具 ------------------------------ */

function resolve(
  view: PlayerView,
  ruleSet: RuleSet,
  combo: Combo,
  wildRanks: readonly Rank[],
): AiDecision {
  const cards = pickCardsForCombo(view.hand, combo, wildRanks);
  if (cards.length === combo.count) return { combo, cards };
  const fallback = ruleSet.hint(view)[0];
  return fallback ? { combo: fallback.combo, cards: fallback.cards } : PASS;
}

function minCount(values: number[]): number {
  return values.length > 0 ? Math.min(...values) : Number.MAX_SAFE_INTEGER;
}

function opponentCounts(view: PlayerView, ruleSet: RuleSet): number[] {
  const team = ruleSet.seatTeam(view.seatNo);
  const out: number[] = [];
  for (let seat = 0; seat < view.playerCount; seat += 1) {
    if (seat === view.seatNo) continue;
    if (ruleSet.seatTeam(seat) === team) continue;
    if (view.finishOrder.includes(seat)) continue;
    const count = view.handCounts[seat] ?? 0;
    if (count > 0) out.push(count);
  }
  return out;
}

function teammateCounts(view: PlayerView, ruleSet: RuleSet): number[] {
  const team = ruleSet.seatTeam(view.seatNo);
  const out: number[] = [];
  for (let seat = 0; seat < view.playerCount; seat += 1) {
    if (seat === view.seatNo) continue;
    if (ruleSet.seatTeam(seat) !== team) continue;
    if (view.finishOrder.includes(seat)) continue;
    const count = view.handCounts[seat] ?? 0;
    if (count > 0) out.push(count);
  }
  return out;
}

/** 用已出牌 + 自己手牌推断「其他人手里还剩多少张该点数」（公开信息）。 */
function remainingByRank(
  view: PlayerView,
  ruleSet: RuleSet,
  myCounts: Map<Rank, number>,
): Map<Rank, number> {
  const played = new Map<Rank, number>();
  for (const card of view.playedCards) {
    const rank = rankOf(card);
    played.set(rank, (played.get(rank) ?? 0) + 1);
  }
  const decks = ruleSet.config.deck.decks;
  const jokersPerDeck = ruleSet.config.deck.jokersPerDeck ?? 1;
  const out = new Map<Rank, number>();
  for (const rank of RANKS) {
    const total = isJokerRank(rank) ? decks * jokersPerDeck : decks * 4;
    out.set(rank, Math.max(0, total - (myCounts.get(rank) ?? 0) - (played.get(rank) ?? 0)));
  }
  return out;
}

/** AI 思考延时，观感自然，不阻塞 Actor。 */
export function aiThinkDelayMs(level: AiLevel, rng: () => number = Math.random): number {
  const base: Record<AiLevel, number> = { novice: 900, skilled: 750, master: 600 };
  return base[level] + Math.floor(rng() * 500);
}
