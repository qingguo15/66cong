import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const core = require(resolve(__dirname, '../dist/index.js'));

const {
  createShenyangLiuchongRuleSet,
  dealRound,
  createRound,
  toPlayerView,
  decideMove,
  decideHeuristic,
  applyPlay,
  applyPass,
  pickCardsForCombo,
  rankOf,
  RANKS,
} = core;

/**
 * AI 自动对局评测：
 *   1) 新高手（搜索式）vs 旧高手（启发式） / 新高手 vs 标准，各 N 局同批发牌；
 *   2) 六类问题计数 + 出牌风格/领出分布 + 每步决策耗时 p50/p95。
 *
 * 统计数据来自同一批对局，保证三档（新高手 / 旧高手 / 标准）面对同样的牌。
 */

const PLAYER_COUNT = 6;
const ruleSet = createShenyangLiuchongRuleSet();
const WILD_RANKS = ruleSet.config.ranks.wildRanks;
const CONTROL = new Set(['BJ', 'SJ', '3', '2']);

const GAMES = Number(process.argv.find((arg) => arg.startsWith('--games='))?.split('=')[1] ?? 200);

/** 人群标签：同一档位在 A/B 队都按同一套策略 */
const POLICIES = {
  master: (view, rng) => decideMove(view, ruleSet, 'master', rng),
  'legacy-master': (view, rng) => decideHeuristic(view, ruleSet, 'master', rng),
  skilled: (view, rng) => decideHeuristic(view, ruleSet, 'skilled', rng),
  novice: (view, rng) => decideHeuristic(view, ruleSet, 'novice', rng),
};

const LABEL = {
  master: '新高手(搜索)',
  'legacy-master': '旧高手(启发式)',
  skilled: '标准',
  novice: '入门',
};

function now() {
  return Number(process.hrtime.bigint() / 1000n) / 1000;
}

function rngFrom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function seedBytes(gameNo) {
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) out[i] = (gameNo * 37 + i * 11 + 7) & 0xff;
  return out;
}

function emptyStats() {
  return {
    decisions: 0,
    plays: 0,
    cards: 0,
    singles: 0,
    leadPlays: 0,
    leadSingle: 0,
    leadShort: 0,
    leadLong: 0,
    breaks: 0,
    breakNecessary: 0,
    earlyControl: 0,
    missedBlock: 0,
    matePress: 0,
    weirdLead: 0,
    rhythmJump: 0,
    rhythmAll: 0,
    times: [],
  };
}

function rankCounts(hand) {
  const map = new Map();
  for (const card of hand) {
    const rank = rankOf(card);
    map.set(rank, (map.get(rank) ?? 0) + 1);
  }
  return map;
}

/** 这一手是不是「无人能压」（只看公开信息：已出牌 + 自己手牌） */
function isUnbeatable(view, combo) {
  if (!combo) return false;
  const decks = ruleSet.config.deck.decks;
  const jokers = (ruleSet.config.deck.jokersPerDeck ?? 2) * decks;
  const played = rankCounts(view.playedCards);
  const mine = rankCounts(view.hand);
  const index = RANKS.indexOf(combo.rank);
  for (let r = 0; r < index; r += 1) {
    const total = r <= 1 ? jokers : decks * 4;
    const remain = total - (mine.get(RANKS[r]) ?? 0) - (played.get(RANKS[r]) ?? 0);
    if (remain >= combo.count) return false;
  }
  return true;
}

function minOpponentCount(view, seat) {
  const team = ruleSet.seatTeam(seat);
  let min = Number.MAX_SAFE_INTEGER;
  for (let other = 0; other < view.playerCount; other += 1) {
    if (other === seat) continue;
    if (ruleSet.seatTeam(other) === team) continue;
    const count = view.handCounts[other] ?? 0;
    if (count > 0) min = Math.min(min, count);
  }
  return min;
}

function teamWinner(finishOrder) {
  const count = { A: 0, B: 0 };
  for (const seat of finishOrder) {
    const team = ruleSet.seatTeam(seat);
    count[team] += 1;
    if (count[team] >= 3) return team;
  }
  return null;
}

/**
 * 跑一局：A 队（0/2/4 座）用 policyA，B 队（1/3/5 座）用 policyB。
 * 同时记录六类问题、出牌风格与决策耗时。
 */
function simulateGame(gameNo, policyA, policyB, statsByLevel, lastLeadSize, followSince, interrupted) {
  const deal = dealRound(seedBytes(gameNo), `sim-${gameNo}`, 1, PLAYER_COUNT, 6, 'round_robin');
  let state = createRound({
    roundNo: 1,
    hands: deal.hands,
    leadSeat: deal.markedSeat ?? 0,
    seedCommit: deal.seedCommit,
    ruleVersion: ruleSet.version,
    deadlineAt: null,
  });
  const rng = rngFrom(gameNo * 7919 + 17);
  let steps = 0;
  while (state.phase === 'PLAYING' && steps < 20000) {
    steps += 1;
    const seat = state.turnSeat;
    if (seat === null) break;
    const view = toPlayerView(state, seat);
    const team = ruleSet.seatTeam(seat);
    const policy = team === 'A' ? policyA : policyB;
    const level = policy.level;

    const started = now();
    const decision = policy.decide(view, rng);
    const elapsed = now() - started;
    const stat = statsByLevel[level];
    stat.times.push(elapsed);
    stat.decisions += 1;

    if (decision.cards.length > 0) {
      const owned = new Set(view.hand);
      if (!decision.cards.every((card) => owned.has(card))) {
        throw new Error(`非法出牌（非本人手牌）game=${gameNo} seat=${seat}`);
      }
      const leading = view.leadCombo === null;
      const before = rankCounts(view.hand);
      const used = rankCounts(decision.cards);
      const remaining = view.hand.length - decision.cards.length;

      const legalMoves = ruleSet.enumerateMoves(view);
      // 「如果换成这一手」会不会拆整组 / 用活牌顶替（用于区分必要与可避免）
      const flagsOf = (combo) => {
        const cards = pickCardsForCombo(view.hand, combo, WILD_RANKS);
        const usedCounts = rankCounts(cards);
        let breaking = false;
        for (const [rank, count] of usedCounts) {
          const total = before.get(rank) ?? 0;
          if (total >= 2 && total - count === 1) breaking = true;
        }
        const wildSub = cards.some((card) => rankOf(card) !== combo.rank);
        return { breaking, wildSub };
      };

      // 1) 拆散同点数整组：出完后该点数只剩 1 张；没有别的走法可避免时算「必要拆组」
      let broke = false;
      for (const [rank, usedCount] of used) {
        const total = before.get(rank) ?? 0;
        if (total >= 2 && total - usedCount === 1) broke = true;
      }
      if (broke) {
        stat.breaks += 1;
        // 必要：走完手牌 / 这一手无人能压 / 没有别的「不拆组」出法
        const justified = remaining === 0 || isUnbeatable(view, decision.combo);
        const avoidable = legalMoves.some((move) => !flagsOf(move).breaking);
        if (justified || !avoidable) stat.breakNecessary += 1;
      }

      // 2) 过早消耗控制牌（王 / 3 / 2）
      let controlUsed = 0;
      for (const card of decision.cards) {
        if (CONTROL.has(rankOf(card))) controlUsed += 1;
      }
      const hasNonControlOption = legalMoves.some((move) => !CONTROL.has(move.rank));
      if (controlUsed > 0 && remaining > 0 && minOpponentCount(view, seat) > 2 && hasNonControlOption) {
        stat.earlyControl += 1;
      }

      // 3) 误压队友（对手压过来需要顶的例外不在本统计里，硬约束下应为 0）
      if (
        view.leadSeat !== null &&
        view.leadSeat !== seat &&
        ruleSet.seatTeam(view.leadSeat) === team
      ) {
        stat.matePress += 1;
      }

      // 4) 领出异常：明明有「干净」的领出选择，却拆整组或用活牌凑张数
      if (leading) {
        const chosen = flagsOf(decision.combo);
        const cleanAlternative = legalMoves.some((move) => {
          const flags = flagsOf(move);
          return !flags.breaking && !flags.wildSub;
        });
        const justified = remaining === 0 || isUnbeatable(view, decision.combo);
        if (!justified && cleanAlternative && (chosen.breaking || chosen.wildSub)) {
          stat.weirdLead += 1;
        }

        // 5) 节奏波动：手牌结构几乎没变（中间没跟出几张），领出张数却逆势变大 ≥ 3
        const prev = lastLeadSize.get(seat);
        const followCards = followSince.get(seat) ?? 0;
        const wasInterrupted = interrupted.get(seat) ?? false;
        if (
          prev !== undefined &&
          decision.cards.length - prev >= 3 &&
          followCards <= 1 &&
          wasInterrupted
        ) {
          stat.rhythmJump += 1;
        }
        if (prev !== undefined && Math.abs(prev - decision.cards.length) >= 3) stat.rhythmAll += 1;
        lastLeadSize.set(seat, decision.cards.length);
        followSince.set(seat, 0);
        interrupted.set(seat, false);
        for (let other = 0; other < PLAYER_COUNT; other += 1) {
          if (other !== seat) interrupted.set(other, true);
        }
      }

      // 风格
      const count = decision.cards.length;
      stat.plays += 1;
      stat.cards += count;
      if (count === 1) stat.singles += 1;
      if (leading) {
        stat.leadPlays += 1;
        if (count === 1) stat.leadSingle += 1;
        else if (count <= 3) stat.leadShort += 1;
        else stat.leadLong += 1;
      } else {
        followSince.set(seat, (followSince.get(seat) ?? 0) + count);
      }

      const result = applyPlay(state, seat, decision.cards, ruleSet, 1000);
      if (!result.ok) throw new Error(`非法出牌 game=${gameNo} seat=${seat}: ${result.error.reason}`);
      state = result.value.state;
    } else {
      // 6) 漏拦：对手领出且只剩 ≤2 张，自己有过得去的牌却不要
      if (
        view.leadSeat !== null &&
        view.leadSeat !== seat &&
        ruleSet.seatTeam(view.leadSeat) !== team &&
        (view.handCounts[view.leadSeat] ?? 0) <= 2 &&
        ruleSet.enumerateMoves(view).length > 0
      ) {
        stat.missedBlock += 1;
      }
      const passed = applyPass(state, seat, ruleSet, 1000);
      if (!passed.ok) throw new Error(`非法过牌 game=${gameNo} seat=${seat}`);
      state = passed.value.state;
    }
  }
  if (state.phase !== 'SETTLED') throw new Error(`对局未结束 game=${gameNo}`);

  // 六人名次：出完的按出完顺序；没出完的按剩余张数从少到多补齐
  const ranks = new Array(PLAYER_COUNT).fill(0);
  const unfinished = [];
  for (let seat = 0; seat < PLAYER_COUNT; seat += 1) {
    if (!state.finishOrder.includes(seat)) unfinished.push(seat);
  }
  unfinished.sort((a, b) => state.hands[a].length - state.hands[b].length || a - b);
  state.finishOrder.forEach((seat, index) => {
    ranks[seat] = index + 1;
  });
  unfinished.forEach((seat, index) => {
    ranks[seat] = state.finishOrder.length + 1 + index;
  });

  return { winner: teamWinner(state.finishOrder), finishOrder: state.finishOrder, ranks };
}

function makePolicy(kind) {
  return { level: kind, decide: POLICIES[kind] };
}

/** 一场对阵：A 队用 levelA，B 队用 levelB，同批种子。 */
function runMatch(levelA, levelB, games) {
  const stats = { [levelA]: emptyStats(), [levelB]: emptyStats() };
  const policyA = makePolicy(levelA);
  const policyB = makePolicy(levelB);
  const sideA = { wins: 0, rankSum: 0, rankSamples: 0 };
  const sideB = { wins: 0, rankSum: 0, rankSamples: 0 };
  const perGame = [];
  for (let game = 1; game <= games; game += 1) {
    const lastLeadSize = new Map();
    const followSince = new Map();
    const interrupted = new Map();
    const result = simulateGame(
      5000 + game,
      policyA,
      policyB,
      stats,
      lastLeadSize,
      followSince,
      interrupted,
    );
    const aWon = result.winner === 'A';
    if (aWon) sideA.wins += 1;
    else sideB.wins += 1;
    perGame.push(aWon);
    for (let seat = 0; seat < PLAYER_COUNT; seat += 1) {
      const rank = result.ranks[seat];
      if (ruleSet.seatTeam(seat) === 'A') {
        sideA.rankSum += rank;
        sideA.rankSamples += 1;
      } else {
        sideB.rankSum += rank;
        sideB.rankSamples += 1;
      }
    }
  }
  return { stats, sideA, sideB, perGame, games };
}

function pct(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * sorted.length)));
  return sorted[index];
}

function reportMatch(title, match) {
  const { sideA, sideB, games } = match;
  console.log(`\n== ${title}（${games} 局，同批发牌） ==`);
  console.log(`A 队（${LABEL[Object.keys(match.stats)[0]]}）胜 ${sideA.wins} 局 / ${pct(sideA.wins / games)}`);
  console.log(`B 队（${LABEL[Object.keys(match.stats)[1]]}）胜 ${sideB.wins} 局 / ${pct(sideB.wins / games)}`);
  console.log(
    `平均名次：A 队 ${(sideA.rankSum / Math.max(1, sideA.rankSamples)).toFixed(2)} ｜ ` +
      `B 队 ${(sideB.rankSum / Math.max(1, sideB.rankSamples)).toFixed(2)}`,
  );
}

function mergeStats(target, source) {
  for (const key of Object.keys(target)) {
    if (key === 'times') {
      target.times.push(...source.times);
      continue;
    }
    target[key] += source[key];
  }
}

function reportIssues(stats) {
  console.log('\n== 六类问题统计（对局内每次决策计数；括号为每千次决策） ==');
  console.log(
    '档位 | 决策数 | 拆组(其中必要) | 早用控制牌 | 漏拦 | 误压队友 | 领出异常 | ' +
      '节奏波动(逆势变大) | 领出张数任意跳变',
  );
  for (const level of ['master', 'legacy-master', 'skilled']) {
    const s = stats[level];
    const per = (value) => ((value / Math.max(1, s.decisions)) * 1000).toFixed(1);
    console.log(
      `${LABEL[level]} | ${s.decisions} | ${s.breaks}(${s.breakNecessary}) [${per(s.breaks)}] | ` +
        `${s.earlyControl} [${per(s.earlyControl)}] | ${s.missedBlock} [${per(s.missedBlock)}] | ` +
        `${s.matePress} [${per(s.matePress)}] | ${s.weirdLead} [${per(s.weirdLead)}] | ` +
        `${s.rhythmJump} [${per(s.rhythmJump)}] | ${s.rhythmAll} [${per(s.rhythmAll)}]`,
    );
  }
}

function reportStyle(stats) {
  console.log('\n== 出牌风格与领出分布 ==');
  console.log('档位 | 出牌次数 | 平均每手张数 | 单张占比 | 领出 长组/短组/单张');
  for (const level of ['master', 'legacy-master', 'skilled']) {
    const s = stats[level];
    const avg = s.plays > 0 ? s.cards / s.plays : 0;
    const single = s.plays > 0 ? s.singles / s.plays : 0;
    const leads = Math.max(1, s.leadPlays);
    console.log(
      `${LABEL[level]} | ${s.plays} | ${avg.toFixed(2)} | ${pct(single)} | ` +
        `${pct(s.leadLong / leads)}/${pct(s.leadShort / leads)}/${pct(s.leadSingle / leads)}`,
    );
  }
}

function reportTiming(stats) {
  console.log('\n== 每步决策耗时（毫秒，含搜索） ==');
  console.log('档位 | 决策数 | p50 | p95 | p99 | max');
  for (const level of ['master', 'legacy-master', 'skilled']) {
    const times = stats[level].times.slice().sort((a, b) => a - b);
    console.log(
      `${LABEL[level]} | ${times.length} | ${percentile(times, 0.5).toFixed(2)} | ` +
        `${percentile(times, 0.95).toFixed(2)} | ${percentile(times, 0.99).toFixed(2)} | ` +
        `${(times[times.length - 1] ?? 0).toFixed(2)}`,
    );
  }
}

console.log(`沈阳六冲 AI 评测：每对 ${GAMES} 局，A 队（0/2/4 座）vs B 队（1/3/5 座），同批种子`);
console.log(`规则版本 ${ruleSet.version}，${PLAYER_COUNT} 人 3v3，每人 54 张`);

const startedAt = Date.now();

const vsLegacy = runMatch('master', 'legacy-master', GAMES);
reportMatch('新高手 vs 旧高手', vsLegacy);

const vsSkilled = runMatch('master', 'skilled', GAMES);
reportMatch('新高手 vs 标准', vsSkilled);

const merged = { master: emptyStats(), 'legacy-master': emptyStats(), skilled: emptyStats() };
for (const match of [vsLegacy, vsSkilled]) {
  for (const level of Object.keys(match.stats)) mergeStats(merged[level], match.stats[level]);
}

reportIssues(merged);
reportStyle(merged);
reportTiming(merged);
console.log(`\n总耗时 ${((Date.now() - startedAt) / 1000).toFixed(1)} 秒`);
