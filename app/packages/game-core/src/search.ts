import { RANKS, buildDeck, type CardId, type Rank } from './cards';
import { applyPass, applyPlay } from './engine';
import { pickCardsForCombo, type Combo } from './moves';
import type { RuleSet } from './rules';
import type { PlayerView, RoundState } from './types';

/**
 * 高手档搜索式决策（确定化随机推演 PIMC）。
 *
 * 只吃公开信息：自己手牌 + 各家剩余张数 + 已出牌 + 当前牌权 + 出完顺序。
 * 1) 对未知手牌做合法采样（可用牌堆 = 全副牌 − 自己手牌 − 已出牌，按各家剩余张数随机分配）；
 * 2) 候选首步交给正式引擎 applyPlay / applyPass 校验推进；
 * 3) 之后用与引擎同语义的轻量推演器把整局走完（策略统一、不偷看）；
 * 4) 以「整队胜负 + 结算道值 + 剩余牌差」评估，取期望最高的走法。
 *
 * 时间预算按墙上时钟控制：慢设备上少跑几轮，不会拖长单步耗时；预算内一轮都没跑完则返回 null，
 * 由调用方回退到启发式。
 */

export type SearchDecision = { combo: Combo | null; cards: CardId[] };

type Team = 'A' | 'B';

/** 王、3、2 是活牌/控制牌：下标 0~3（RANKS 按牌力从大到小） */
const CONTROL_INDEX_MAX = 3;
const MAX_CANDIDATES = 14;
const MIN_ITERATIONS = 10;
const MAX_ITERATIONS = 400;
const MAX_ROLLOUT_STEPS = 420;
/** 单步搜索预算（毫秒，墙上时钟） */
const DEFAULT_BUDGET_MS = 60;
/** 最佳与次佳期望差超过该值即提前收敛 */
const CONVERGED_MARGIN = 0.6;

const nowMs: () => number = (() => {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  return perf && typeof perf.now === 'function' ? () => (perf.now as () => number)() : () => Date.now();
})();

const deckCache = new Map<number, CardId[]>();

function deckFor(ruleSet: RuleSet): CardId[] {
  const decks = ruleSet.config.deck.decks;
  let deck = deckCache.get(decks);
  if (!deck) {
    deck = buildDeck(decks);
    deckCache.set(decks, deck);
  }
  return deck;
}

/** 手牌编码 → 点线下标（0 = 大王），比 RANKS.indexOf 快得多。 */
function rankIdx(card: CardId): number {
  return Math.floor((card % 64) / 4);
}

function indexOfRank(rank: Rank): number {
  return RANKS.indexOf(rank);
}

function countRanks(hand: CardId[]): Uint8Array {
  const counts = new Uint8Array(RANKS.length);
  for (const card of hand) counts[rankIdx(card)] += 1;
  return counts;
}

/* ------------------------------ 候选与先验 ------------------------------ */

type Candidate = {
  combo: Combo | null;
  cards: CardId[];
  prior: number;
  penalty: number;
  /** 拆整组 / 活牌顶替 / 部分领出（不满足「赢下这手或走完」时直接淘汰） */
  violation: boolean;
};

function movePrior(combo: Combo, cards: CardId[], counts: Uint8Array, leading: boolean): number {
  const idx = indexOfRank(combo.rank);
  const natural = counts[idx] ?? 0;
  let wildsUsed = 0;
  for (const card of cards) {
    const cardIdx = rankIdx(card);
    if (cardIdx !== idx && cardIdx <= CONTROL_INDEX_MAX) wildsUsed += 1;
  }
  // 先验只用于排序/剪枝：牌越小越便宜，拆组、活牌顶替、动控制牌加价
  let cost = (14 - idx) * 2 + wildsUsed * 12;
  if (idx <= CONTROL_INDEX_MAX) cost += 12;
  if (natural >= 2) {
    const left = natural - Math.min(natural, combo.count);
    if (left === 1) cost += 14;
    if (left === 0) cost -= 4;
  }
  if (!leading && combo.count === 1) cost += 2;
  if (leading && combo.count > 1) cost -= 3;
  return cost;
}

/**
 * 显式行为惩罚（需求 2）：这些做法即使推演结果不差，也要在选点时扣分。
 *  - 拆散同点数整组（出完只剩 1 张，且不是走完手牌）；
 *  - 过早消耗王 / 3 / 2（对手还没到 2 张以内，且有非控制牌可出）；
 *  - 领出把自己的整组拆成「多于 1 张但不满组」，与手牌结构矛盾。
 */
function movePenalty(
  combo: Combo,
  cards: CardId[],
  counts: Uint8Array,
  handSize: number,
  leading: boolean,
  oppMin: number,
  hasNonControlOption: boolean,
): number {
  const remaining = handSize - cards.length;
  let penalty = 0;

  let controlUsed = 0;
  for (const card of cards) {
    if (rankIdx(card) <= CONTROL_INDEX_MAX) controlUsed += 1;
  }
  if (controlUsed > 0 && remaining > 0 && oppMin > 2 && hasNonControlOption) {
    penalty += 0.08 * controlUsed;
  }

  if (remaining > 0) {
    const used = new Uint8Array(RANKS.length);
    for (const card of cards) used[rankIdx(card)] += 1;
    for (let r = 0; r < RANKS.length; r += 1) {
      const total = counts[r];
      if (total >= 2 && total - used[r] === 1) penalty += 0.07;
    }
  }

  if (leading && combo.count > 1 && combo.count < counts[indexOfRank(combo.rank)]) {
    penalty += 0.06;
  }
  // 节奏：手里还多牌时先走整组、残局再单张试探，避免「忽大忽小」的乱走
  if (leading && combo.count === 1) {
    let hasGroup = false;
    for (let r = 0; r < RANKS.length; r += 1) {
      if (counts[r] >= 2) {
        hasGroup = true;
        break;
      }
    }
    if (hasGroup) penalty += handSize > 18 ? 0.12 : handSize > 10 ? 0.05 : 0;
  }
  return penalty;
}

/* ------------------------------ 轻量推演器 ------------------------------ */

type FastSim = {
  hands: CardId[][];
  leadCombo: Combo | null;
  leadSeat: number | null;
  passed: Uint8Array;
  finish: number[];
  turnSeat: number | null;
  playerCount: number;
  teamOf: Team[];
  teamFinished: [number, number];
  maxCards: number;
  over: boolean;
};

type SimContext = {
  ruleSet: RuleSet;
  teams: Team[];
  myTeam: Team;
  playerCount: number;
  seats: Array<{ seatNo: number; isAi: boolean }>;
  handTotal: number;
  daoScale: number;
};

function toFastSim(state: RoundState, ctx: SimContext): FastSim {
  const teamOf = ctx.teams;
  const teamFinished: [number, number] = [0, 0];
  for (const seat of state.finishOrder) {
    teamFinished[teamOf[seat] === 'A' ? 0 : 1] += 1;
  }
  const over = teamFinished[0] >= 3 || teamFinished[1] >= 3 || state.phase === 'SETTLED';
  return {
    hands: state.hands.map((hand) => hand.slice()),
    leadCombo: state.leadCombo,
    leadSeat: state.leadSeat,
    passed: new Uint8Array(ctx.playerCount),
    finish: state.finishOrder.slice(),
    turnSeat: state.turnSeat,
    playerCount: ctx.playerCount,
    teamOf,
    teamFinished,
    maxCards: ctx.ruleSet.config.pattern.maxCards,
    over,
  };
}

function nextActiveSeat(sim: FastSim, from: number): number | null {
  for (let step = 1; step <= sim.playerCount; step += 1) {
    const seat = (from + step + sim.playerCount) % sim.playerCount;
    if (sim.hands[seat].length > 0) return seat;
  }
  return null;
}

function nextTurnSkippingPassed(sim: FastSim, from: number): number | null {
  for (let step = 1; step <= sim.playerCount; step += 1) {
    const seat = (from + step) % sim.playerCount;
    if (sim.hands[seat].length === 0) continue;
    if (sim.passed[seat] === 1) continue;
    if (seat === sim.leadSeat) continue;
    return seat;
  }
  return null;
}

function resolveLeader(sim: FastSim): number | null {
  const lead = sim.leadSeat;
  if (lead === null) return nextActiveSeat(sim, sim.playerCount - 1);
  if (sim.hands[lead].length > 0) return lead;
  for (let step = 2; step < sim.playerCount; step += 2) {
    const seat = (lead + step) % sim.playerCount;
    if (sim.teamOf[seat] === sim.teamOf[lead] && sim.hands[seat].length > 0) return seat;
  }
  for (let step = 1; step < sim.playerCount; step += 1) {
    const seat = (lead + step) % sim.playerCount;
    if (sim.hands[seat].length > 0) return seat;
  }
  return null;
}

function fastPlay(sim: FastSim, seat: number, combo: Combo, cards: CardId[]): void {
  const set = new Set(cards);
  const next = sim.hands[seat].filter((card) => !set.has(card));
  sim.hands[seat] = next;
  if (next.length === 0) {
    sim.finish.push(seat);
    const teamIndex = sim.teamOf[seat] === 'A' ? 0 : 1;
    sim.teamFinished[teamIndex] += 1;
    if (sim.teamFinished[teamIndex] >= 3) {
      sim.over = true;
      sim.turnSeat = null;
      return;
    }
  }
  sim.leadCombo = combo;
  sim.leadSeat = seat;
  sim.passed.fill(0);
  const nextSeat = nextActiveSeat(sim, seat);
  sim.turnSeat = nextSeat;
  if (nextSeat === null) sim.over = true;
}

function fastPass(sim: FastSim, seat: number): void {
  sim.passed[seat] = 1;
  const next = nextTurnSkippingPassed(sim, seat);
  if (next !== null) {
    sim.turnSeat = next;
    return;
  }
  const leader = resolveLeader(sim);
  sim.leadCombo = null;
  sim.leadSeat = null;
  sim.passed.fill(0);
  sim.turnSeat = leader;
  if (leader === null) sim.over = true;
}

/* ------------------------------ 推演策略（统一、廉价、不看暗牌） ------------------------------ */

type SimMove = { combo: Combo; cards: CardId[] };

function takeCards(hand: CardId[], rankIndex: number, count: number): CardId[] {
  const naturals: CardId[] = [];
  const wilds: CardId[] = [];
  for (const card of hand) {
    const idx = rankIdx(card);
    if (idx === rankIndex) naturals.push(card);
    else if (idx <= CONTROL_INDEX_MAX && idx < rankIndex) wilds.push(card);
  }
  // 先用最弱的活牌，留住大小王
  wilds.sort((a, b) => rankIdx(b) - rankIdx(a));
  return [...naturals, ...wilds].slice(0, count);
}

function weakestSingle(hand: CardId[], counts: Uint8Array): SimMove | null {
  // 先找非控制牌；王和 3、2 只作兜底
  for (let r = RANKS.length - 1; r > CONTROL_INDEX_MAX; r -= 1) {
    if (counts[r] === 0) continue;
    const card = hand.find((item) => rankIdx(item) === r);
    if (card !== undefined) return { combo: { rank: RANKS[r], count: 1 }, cards: [card] };
  }
  for (let r = CONTROL_INDEX_MAX; r >= 0; r -= 1) {
    if (counts[r] === 0) continue;
    const card = hand.find((item) => rankIdx(item) === r);
    if (card !== undefined) return { combo: { rank: RANKS[r], count: 1 }, cards: [card] };
  }
  return null;
}

function leadMove(sim: FastSim, seat: number, counts: Uint8Array, hand: CardId[]): SimMove | null {
  // 能一次走完就走完
  if (hand.length <= sim.maxCards) {
    let only = -1;
    let uniform = true;
    for (let r = 0; r < RANKS.length; r += 1) {
      if (counts[r] === 0) continue;
      if (only < 0) only = r;
      else uniform = false;
    }
    if (uniform && only >= 0) {
      return { combo: { rank: RANKS[only], count: hand.length }, cards: hand.slice() };
    }
  }

  let mateMin = Number.MAX_SAFE_INTEGER;
  let oppMin = Number.MAX_SAFE_INTEGER;
  for (let other = 0; other < sim.playerCount; other += 1) {
    if (other === seat) continue;
    const remain = sim.hands[other].length;
    if (remain === 0) continue;
    if (sim.teamOf[other] === sim.teamOf[seat]) mateMin = Math.min(mateMin, remain);
    else oppMin = Math.min(oppMin, remain);
  }

  // 队友快走完且更接近出完：出最小单张让路
  if (mateMin <= 3 && mateMin < oppMin) {
    const single = weakestSingle(hand, counts);
    if (single) return single;
  }

  // 对手快走完：优先甩张数最多的整组
  let bestRank = -1;
  let bestCount = 0;
  for (let r = 4; r < RANKS.length; r += 1) {
    const count = counts[r];
    if (count < 2) continue;
    if (count > bestCount || (count === bestCount && r > bestRank)) {
      bestCount = count;
      bestRank = r;
    }
  }
  if (bestRank >= 0) {
    const count = Math.min(bestCount, sim.maxCards);
    return {
      combo: { rank: RANKS[bestRank], count },
      cards: takeCards(hand, bestRank, count),
    };
  }
  return weakestSingle(hand, counts);
}

function followMove(counts: Uint8Array, hand: CardId[], lead: Combo): SimMove | null {
  const leadIdx = indexOfRank(lead.rank);
  const need = lead.count;
  let bestRank = -1;
  let bestCost = Number.POSITIVE_INFINITY;
  for (let r = 0; r < leadIdx; r += 1) {
    let wilds = 0;
    for (let w = 0; w <= CONTROL_INDEX_MAX && w < r; w += 1) wilds += counts[w];
    const capacity = counts[r] + wilds;
    if (capacity < need) continue;
    const naturalsUsed = Math.min(counts[r], need);
    const wildsUsed = need - naturalsUsed;
    let cost = (14 - r) * 2 + wildsUsed * 9;
    if (r <= CONTROL_INDEX_MAX) cost += 5;
    if (counts[r] >= 2 && counts[r] - naturalsUsed === 1) cost += 6;
    if (cost < bestCost) {
      bestCost = cost;
      bestRank = r;
    }
  }
  if (bestRank < 0) return null;
  const cards = takeCards(hand, bestRank, need);
  if (cards.length < need) return null;
  return { combo: { rank: RANKS[bestRank], count: need }, cards };
}

function policyMove(sim: FastSim, seat: number): SimMove | null {
  const hand = sim.hands[seat];
  if (hand.length === 0) return null;
  const counts = countRanks(hand);
  if (sim.leadCombo === null) return leadMove(sim, seat, counts, hand);
  if (sim.leadSeat !== null && sim.teamOf[sim.leadSeat] === sim.teamOf[seat]) return null;
  return followMove(counts, hand, sim.leadCombo);
}

/* ------------------------------ 评估 ------------------------------ */

function teamWinner(sim: FastSim): Team | null {
  const count: Record<Team, number> = { A: 0, B: 0 };
  for (const seat of sim.finish) {
    const team = sim.teamOf[seat];
    count[team] += 1;
    if (count[team] >= 3) return team;
  }
  return null;
}

function evaluate(sim: FastSim, ctx: SimContext): number {
  let mine = 0;
  let theirs = 0;
  for (let seat = 0; seat < sim.playerCount; seat += 1) {
    if (sim.teamOf[seat] === ctx.myTeam) mine += sim.hands[seat].length;
    else theirs += sim.hands[seat].length;
  }
  const cardTerm = Math.max(-1, Math.min(1, (theirs - mine) / ctx.handTotal));
  if (!sim.over) return 0.8 * cardTerm;

  const winner = teamWinner(sim);
  if (winner === null) return 0.8 * cardTerm;
  const win = winner === ctx.myTeam ? 1 : -1;

  let daoTerm = 0;
  try {
    const score = ctx.ruleSet.scoreRound({
      ruleVersion: ctx.ruleSet.version,
      teams: ctx.teams,
      finishOrder: sim.finish,
      seats: ctx.seats,
      playerCount: ctx.playerCount,
      config: ctx.ruleSet.config.score,
    });
    const myIndex = ctx.teams[0] === ctx.myTeam ? 0 : 1;
    const points = score.teamPoints[myIndex] ?? 0;
    daoTerm = Math.max(-1, Math.min(1, points / ctx.daoScale));
  } catch {
    daoTerm = 0;
  }
  return win + 0.3 * daoTerm + 0.25 * cardTerm;
}

/* ------------------------------ 主流程 ------------------------------ */

export type SearchOptions = {
  /** 启发式兜底决策，同时作为一个候选（保证搜索不劣于启发式候选集） */
  fallback?: SearchDecision | null;
  budgetMs?: number;
};

export function decideBySearch(
  view: PlayerView,
  ruleSet: RuleSet,
  rng: () => number,
  options: SearchOptions = {},
): SearchDecision | null {
  const hand = view.hand;
  if (hand.length === 0) return null;
  const following = view.leadCombo !== null;
  const budgetMs = options.budgetMs ?? DEFAULT_BUDGET_MS;
  const started = nowMs();
  const deadline = started + budgetMs;

  const moves = ruleSet.enumerateMoves(view);
  if (following && moves.length === 0) return { combo: null, cards: [] };

  const wildRanks = ruleSet.config.ranks.wildRanks;
  const counts = countRanks(hand);
  const leading = !following;
  let candidates: Candidate[] = [];
  const seen = new Set<string>();

  const myTeam = ruleSet.seatTeam(view.seatNo);
  let oppMin = Number.MAX_SAFE_INTEGER;
  for (let seat = 0; seat < view.playerCount; seat += 1) {
    if (seat === view.seatNo) continue;
    if (ruleSet.seatTeam(seat) === myTeam) continue;
    const count = view.handCounts[seat] ?? 0;
    if (count > 0) oppMin = Math.min(oppMin, count);
  }
  const hasNonControlOption = moves.some((move) => indexOfRank(move.rank) > CONTROL_INDEX_MAX);
  // 对手只剩 1~2 张还领着牌：必须拦，不给「过」的选项
  const blockRequired =
    following &&
    view.leadSeat !== null &&
    ruleSet.seatTeam(view.leadSeat) !== myTeam &&
    (view.handCounts[view.leadSeat] ?? 99) <= 2;

  // 记牌：各点数在别人手里还剩多少（公开信息），用于判断「这一手是不是稳赢」
  const remaining = new Uint8Array(RANKS.length);
  {
    const played = new Uint8Array(RANKS.length);
    for (const card of view.playedCards) played[rankIdx(card)] += 1;
    const decks = ruleSet.config.deck.decks;
    const jokers = (ruleSet.config.deck.jokersPerDeck ?? 2) * decks;
    for (let r = 0; r < RANKS.length; r += 1) {
      const total = r <= 1 ? jokers : decks * 4;
      remaining[r] = Math.max(0, total - counts[r] - played[r]);
    }
  }

  const isUnbeatable = (combo: Combo): boolean => {
    const idx = indexOfRank(combo.rank);
    for (let r = 0; r < idx; r += 1) {
      if (remaining[r] >= combo.count) return false;
    }
    return true;
  };

  const pushCombo = (combo: Combo): void => {
    const key = `${combo.rank}:${combo.count}`;
    if (seen.has(key)) return;
    const cards = pickCardsForCombo(hand, combo, wildRanks);
    if (cards.length !== combo.count) return;
    seen.add(key);

    const rankIndex = indexOfRank(combo.rank);
    const used = new Uint8Array(RANKS.length);
    for (const card of cards) used[rankIdx(card)] += 1;
    let breaking = false;
    let wildSub = false;
    for (let r = 0; r < RANKS.length; r += 1) {
      if (counts[r] >= 2 && counts[r] - used[r] === 1) breaking = true;
    }
    if (used[rankIndex] < combo.count) wildSub = true;
    // 「部分出组」只针对领出：跟牌的张数由上一手决定，不能算结构矛盾
    const partial = leading && combo.count > 1 && combo.count < counts[rankIndex];
    const finishing = combo.count === hand.length;
    // 拆组只在「赢了这手」或「走完」时允许；
    // 领出时用活牌凑张数、部分出组也算结构矛盾（跟牌张数由上一手决定，凑活牌是常规操作）
    const structural = breaking || (leading && (wildSub || partial));
    const allowed = finishing || isUnbeatable(combo);

    candidates.push({
      combo,
      cards,
      prior: movePrior(combo, cards, counts, leading),
      penalty: movePenalty(combo, cards, counts, hand.length, leading, oppMin, hasNonControlOption),
      violation: !allowed && structural,
    });
  };

  for (const combo of moves) pushCombo(combo);

  if (leading) {
    // 补「只用天然牌」的整组出法，避免为了凑张数硬拆活牌
    for (let r = 0; r < RANKS.length; r += 1) {
      const natural = counts[r];
      if (natural >= 2) pushCombo({ rank: RANKS[r], count: natural });
    }
  }

  const fallback = options.fallback ?? null;
  if (fallback?.combo) pushCombo(fallback.combo);
  if (following && !seen.has('pass') && !blockRequired) {
    seen.add('pass');
    candidates.push({ combo: null, cards: [], prior: 8, penalty: 0, violation: false });
  }

  // 有「不拆整组、不糟蹋活牌」的走法时，淘汰破坏手牌结构的走法（需求 2 的硬约束）
  if (candidates.some((candidate) => candidate.combo && !candidate.violation)) {
    candidates = candidates.filter((candidate) => !candidate.combo || !candidate.violation);
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.prior - b.prior);
  const pool = candidates.slice(0, MAX_CANDIDATES);
  if (pool.length === 1) return { combo: pool[0].combo, cards: pool[0].cards };

  // 未知手牌采样池 = 全副牌 − 自己手牌 − 已出牌
  const deck = deckFor(ruleSet);
  const owned = new Set(hand);
  const played = new Set(view.playedCards);
  const unknownPool: CardId[] = [];
  for (const card of deck) {
    if (owned.has(card) || played.has(card)) continue;
    unknownPool.push(card);
  }
  let need = 0;
  for (let seat = 0; seat < view.playerCount; seat += 1) {
    if (seat === view.seatNo) continue;
    need += view.handCounts[seat] ?? 0;
  }
  // 公开信息自洽性校验失败（数据异常）→ 交给启发式
  if (unknownPool.length !== need) return null;

  const teams: Team[] = [];
  for (let seat = 0; seat < view.playerCount; seat += 1) teams.push(ruleSet.seatTeam(seat));
  const teamSize = teams.filter((team) => team === myTeam).length || 3;
  const handSize = ruleSet.config.deck.handSize || 54;
  const ctx: SimContext = {
    ruleSet,
    teams,
    myTeam,
    playerCount: view.playerCount,
    seats: Array.from({ length: view.playerCount }, (_, seatNo) => ({ seatNo, isAi: true })),
    handTotal: Math.max(1, handSize * Math.max(1, teamSize)),
    daoScale: Math.max(1, ruleSet.config.score.capDao * ruleSet.config.score.baseScore),
  };

  const sums = new Float64Array(pool.length);
  const samples = new Int32Array(pool.length);
  const penalties = new Float64Array(pool.length);
  for (let i = 0; i < pool.length; i += 1) penalties[i] = pool[i].penalty;
  let iterations = 0;

  while (iterations < MAX_ITERATIONS) {
    if (nowMs() >= deadline) break;
    const deal = sampleHands(view, unknownPool, rng);
    const base: RoundState = {
      roundNo: 1,
      playerCount: view.playerCount,
      hands: deal,
      turnSeat: view.seatNo,
      leadCombo: view.leadCombo,
      leadSeat: view.leadSeat,
      passedSeats: view.passedSeats.slice(),
      finishOrder: view.finishOrder.slice(),
      // 推演不需要历史出牌（牌型判定与它无关），留空可省掉每步一次 324 长度的拷贝
      playedCards: [],
      phase: 'PLAYING',
      deadlineAt: null,
      seedCommit: '',
      seedReveal: null,
      ruleVersion: view.ruleVersion,
      markedCard: null,
    };

    for (let i = 0; i < pool.length; i += 1) {
      if (nowMs() >= deadline) break;
      const value = rollout(base, pool[i], ctx);
      if (Number.isFinite(value)) {
        sums[i] += value;
        samples[i] += 1;
      }
    }
    iterations += 1;
    if (iterations >= MIN_ITERATIONS) {
      const ranked = topAverages(sums, samples, penalties);
      if (ranked.index >= 0 && ranked.best - ranked.second > CONVERGED_MARGIN) break;
    }
  }

  const ranked = topAverages(sums, samples, penalties);
  if (ranked.index < 0) return null;
  const chosen = pool[ranked.index];
  return { combo: chosen.combo, cards: chosen.cards };
}

/** 期望（已扣行为惩罚）最高的候选下标与最佳/次佳值。样本不足的候选不参与。 */
function topAverages(
  sums: Float64Array,
  samples: Int32Array,
  penalties: Float64Array,
): { index: number; best: number; second: number } {
  let index = -1;
  let best = Number.NEGATIVE_INFINITY;
  let second = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < samples.length; i += 1) {
    if (samples[i] <= 0) continue;
    const avg = sums[i] / samples[i] - penalties[i];
    if (avg > best) {
      second = best;
      best = avg;
      index = i;
    } else if (avg > second) {
      second = avg;
    }
  }
  if (second === Number.NEGATIVE_INFINITY) second = best;
  return { index, best, second };
}

/** 合法采样：把未知牌堆随机洗开，按各家剩余张数分配（不读取任何暗牌）。 */
function sampleHands(view: PlayerView, unknownPool: CardId[], rng: () => number): CardId[][] {
  const shuffled = unknownPool.slice();
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = swap;
  }
  const hands: CardId[][] = [];
  let cursor = 0;
  for (let seat = 0; seat < view.playerCount; seat += 1) {
    if (seat === view.seatNo) {
      hands.push(view.hand.slice());
      continue;
    }
    const count = Math.min(view.handCounts[seat] ?? 0, shuffled.length - cursor);
    hands.push(shuffled.slice(cursor, cursor + count));
    cursor += count;
  }
  return hands;
}

/** 首步用正式引擎推进（保证合法），后续用同语义轻量推演器走完。 */
function rollout(base: RoundState, candidate: Candidate, ctx: SimContext): number {
  let state: RoundState;
  if (candidate.combo === null) {
    const result = applyPass(base, base.turnSeat as number, ctx.ruleSet, 0);
    if (!result.ok) return Number.NaN;
    state = result.value.state;
  } else {
    const result = applyPlay(base, base.turnSeat as number, candidate.cards, ctx.ruleSet, 0);
    if (!result.ok) return Number.NaN;
    state = result.value.state;
  }
  const sim = toFastSim(state, ctx);
  let steps = 0;
  while (!sim.over && steps < MAX_ROLLOUT_STEPS) {
    steps += 1;
    const seat = sim.turnSeat;
    if (seat === null) break;
    const move = policyMove(sim, seat);
    if (!move) {
      if (sim.leadCombo === null) break;
      fastPass(sim, seat);
    } else {
      fastPlay(sim, seat, move.combo, move.cards);
    }
  }
  return evaluate(sim, ctx);
}
