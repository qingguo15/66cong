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
  applyPlay,
  applyPass,
} = core;

const LEVELS = ['novice', 'skilled', 'master'];
const LABEL = { novice: '入门', skilled: '标准', master: '高手' };
const PLAYER_COUNT = 6;

const ruleSet = createShenyangLiuchongRuleSet();
const wildRanks = ruleSet.config.ranks.wildRanks;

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

function rankOf(cardId) {
  return core.RANKS[Math.floor((cardId % 64) / 4)];
}

function emptyStats() {
  return {
    plays: 0,
    cards: 0,
    singles: 0,
    leadPlays: 0,
    leadSingle: 0,
    leadShort: 0,
    leadLong: 0,
    matePress: 0,
    breaks: 0,
    illegal: 0,
    samples: 0,
    teamWins: 0,
    rankSum: 0,
    rankSamples: 0,
  };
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

function simulateGame(gameNo, levelBySeat, statsByLevel, collectStyle, probeSeat = null) {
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
    const level = levelBySeat[seat];
    const stat = statsByLevel[level];
    const decision = decideMove(view, ruleSet, level, rng);

    if (decision.cards.length > 0) {
      const owned = new Set(view.hand);
      if (!decision.cards.every((card) => owned.has(card))) {
        stat.illegal += 1;
        break;
      }
      const mateLead =
        state.leadSeat !== null &&
        state.leadSeat !== seat &&
        ruleSet.seatTeam(state.leadSeat) === ruleSet.seatTeam(seat);
      if (mateLead) stat.matePress += 1;

      if (collectStyle) {
        const count = decision.cards.length;
        const comboRank = decision.combo?.rank ?? rankOf(decision.cards[0]);
        stat.plays += 1;
        stat.cards += count;
        if (count === 1) stat.singles += 1;
        if (state.leadCombo === null) {
          stat.leadPlays += 1;
          if (count === 1) stat.leadSingle += 1;
          else if (count <= 3) stat.leadShort += 1;
          else stat.leadLong += 1;
        }
        // 拆散/浪费关键牌：用活牌顶替非本点数，或把 2 张以上的组拆到只剩 1 张
        const before = new Map();
        for (const card of view.hand) {
          const rank = rankOf(card);
          before.set(rank, (before.get(rank) ?? 0) + 1);
        }
        const used = new Map();
        let broke = false;
        for (const card of decision.cards) {
          const rank = rankOf(card);
          used.set(rank, (used.get(rank) ?? 0) + 1);
          if (rank !== comboRank && wildRanks.includes(rank)) broke = true;
        }
        for (const [rank, usedCount] of used) {
          const total = before.get(rank) ?? 0;
          if (total >= 2 && total - usedCount === 1) broke = true;
        }
        if (broke) stat.breaks += 1;
      }

      const result = applyPlay(state, seat, decision.cards, ruleSet, 1000);
      if (!result.ok) {
        stat.illegal += 1;
        break;
      }
      state = result.value.state;
    } else {
      const passed = applyPass(state, seat, ruleSet, 1000);
      if (!passed.ok) {
        stat.illegal += 1;
        break;
      }
      state = passed.value.state;
    }
  }

  const winner = teamWinner(state.finishOrder);
  const remainingSorted = state.hands
    .map((hand, seat) => ({ seat, count: hand.length }))
    .sort((a, b) => a.count - b.count)
    .map((row) => row.seat);
  for (let seat = 0; seat < PLAYER_COUNT; seat += 1) {
    if (probeSeat !== null && seat !== probeSeat) continue;
    const stat = statsByLevel[levelBySeat[seat]];
    stat.samples += 1;
    const team = ruleSet.seatTeam(seat);
    if (winner !== null && winner === team) stat.teamWins += 1;
    const index = state.finishOrder.indexOf(seat);
    const unfinished = remainingSorted.filter((s) => !state.finishOrder.includes(s));
    const rank = index >= 0 ? index + 1 : state.finishOrder.length + 1 + unfinished.indexOf(seat);
    stat.rankSum += rank;
    stat.rankSamples += 1;
  }
  return { winner, settled: state.phase === 'SETTLED' };
}

function pct(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function reportStyle(title, stats) {
  console.log(`\n== ${title} ==`);
  console.log('档位 | 局数 | 出牌次数 | 平均每次张数 | 单张占比 | 长组/短组/单张(领出) | 误压队友 | 拆散关键牌 | 非法');
  for (const level of LEVELS) {
    const s = stats[level];
    const avg = s.plays > 0 ? s.cards / s.plays : 0;
    const single = s.plays > 0 ? s.singles / s.plays : 0;
    const leads = s.leadPlays || 1;
    console.log(
      `${LABEL[level]} | ${s.samples / 6} | ${s.plays} | ${avg.toFixed(2)} | ${pct(single)} | ` +
        `${pct(s.leadLong / leads)}/${pct(s.leadShort / leads)}/${pct(s.leadSingle / leads)} | ` +
        `${s.matePress} | ${s.breaks} | ${s.illegal}`,
    );
  }
}

// A：同档自对弈（每档 50 局），统计出牌风格与配合/合法性
const styleStats = Object.fromEntries(LEVELS.map((level) => [level, emptyStats()]));
for (let game = 1; game <= 50; game += 1) {
  for (const level of LEVELS) {
    simulateGame(game * 10 + LEVELS.indexOf(level), Array(PLAYER_COUNT).fill(level), styleStats, true);
  }
}
reportStyle('同档自对弈（每档 50 局）', styleStats);

// B：强度对比：0 号位为被测档位，其余 5 席统一标准档，各 300 局（三档使用同一批发牌，成对比较）
const GAMES = 300;
const strengthStats = Object.fromEntries(LEVELS.map((level) => [level, emptyStats()]));
const winByGame = Object.fromEntries(LEVELS.map((level) => [level, []]));
for (const level of LEVELS) {
  for (let game = 1; game <= GAMES; game += 1) {
    const levels = ['skilled', 'skilled', 'skilled', 'skilled', 'skilled', 'skilled'];
    levels[0] = level;
    levels[2] = level;
    levels[4] = level;
    const before = strengthStats[level].teamWins;
    simulateGame(3000 + game, levels, strengthStats, false, 0);
    winByGame[level].push(strengthStats[level].teamWins > before ? 1 : 0);
  }
}
reportStrength(strengthStats);
for (const [a, b] of [['master', 'skilled'], ['skilled', 'novice']]) {
  let onlyA = 0;
  let onlyB = 0;
  let both = 0;
  for (let i = 0; i < GAMES; i += 1) {
    if (winByGame[a][i] && winByGame[b][i]) both += 1;
    else if (winByGame[a][i]) onlyA += 1;
    else if (winByGame[b][i]) onlyB += 1;
  }
  console.log(`成对比较 ${LABEL[a]} vs ${LABEL[b]}: 同赢 ${both} / ${LABEL[a]}独赢 ${onlyA} / ${LABEL[b]}独赢 ${onlyB}`);
}

function reportStrength(stats) {
  console.log('\n== 强度对比（A 队三席统一被测档位 vs B 队三席标准档，各 300 局） ==');
  console.log('档位 | 局数 | 队伍胜率 | 平均名次');
  for (const level of LEVELS) {
    const s = stats[level];
    const win = s.samples > 0 ? s.teamWins / s.samples : 0;
    const rank = s.rankSamples > 0 ? s.rankSum / s.rankSamples : 0;
    console.log(`${LABEL[level]} | ${s.samples} | ${pct(win)} | ${rank.toFixed(2)}`);
  }
}
