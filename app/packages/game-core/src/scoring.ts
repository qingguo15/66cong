import { DAO_PATTERN_NAMES, type RuleConfig } from './rules';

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
  seats: Array<{ seatNo: number; isAi: boolean; userId?: string }>;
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
export function swapPattern(pattern: string): string {
  return pattern.replace(/[AB]/g, (char) => (char === 'A' ? 'B' : 'A'));
}

/** 展开为 20 种走位（10 个归一化走位 × 正反），供 UI 道表展示与校验。 */
export function expandDaoTable(table: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [pattern, dao] of Object.entries(table)) {
    out[pattern] = dao;
    out[swapPattern(pattern)] = -dao;
  }
  return out;
}

/** 走位归一化：保证首位是 A，返回 {key, flip} */
export function normalizePattern(pattern: string): { key: string; flip: boolean } {
  const flip = pattern.startsWith('B');
  return { key: flip ? swapPattern(pattern) : pattern, flip };
}

/**
 * 构造 6 位走位串（§8.3）：
 * 按出完顺序记录队伍，直到某队出现第 3 人；其余位用输方补齐。
 */
export function buildPattern(
  finishOrder: number[],
  teams: Array<'A' | 'B'>,
  playerCount: number,
): { pattern: string; winnerLetter: 'A' | 'B' | null; caughtSeats: number[]; finishedCount: Record<'A' | 'B', number> } {
  const seq: Array<'A' | 'B'> = [];
  const count: Record<'A' | 'B', number> = { A: 0, B: 0 };
  let winnerLetter: 'A' | 'B' | null = null;
  for (const seat of finishOrder) {
    const team = teams[seat];
    if (!team) continue;
    seq.push(team);
    count[team] += 1;
    if (count[team] >= 3) {
      winnerLetter = team;
      break;
    }
  }
  if (!winnerLetter) {
    return { pattern: seq.join(''), winnerLetter: null, caughtSeats: [], finishedCount: count };
  }
  const loserLetter: 'A' | 'B' = winnerLetter === 'A' ? 'B' : 'A';
  while (seq.length < playerCount) seq.push(loserLetter);
  const caughtSeats: number[] = [];
  for (let seat = 0; seat < playerCount; seat += 1) {
    if (teams[seat] === loserLetter && !finishOrder.includes(seat)) caughtSeats.push(seat);
  }
  return { pattern: seq.join(''), winnerLetter, caughtSeats, finishedCount: count };
}

export function scoreRound(input: RoundSettlementInput): RoundScore {
  const { teams, finishOrder, config, playerCount } = input;
  const built = buildPattern(finishOrder, teams, playerCount);

  if (!built.winnerLetter) {
    return {
      perSeat: input.seats.map((seat) => ({
        seatNo: seat.seatNo,
        team: teams[seat.seatNo] ?? 'A',
        deltaPoints: 0,
        reasons: ['round_not_finished'],
        finishRank: rankOfSeat(finishOrder, seat.seatNo),
        isDazhong: false,
        isCaught: false,
      })),
      teamPoints: [0, 0],
      winnerTeam: null,
      settled: false,
      dao: 0,
      pattern: built.pattern,
      patternName: '未结束',
      koumao: false,
      caughtSeats: [],
    };
  }

  const { key, flip } = normalizePattern(built.pattern);
  const base = config.baseScore * config.scorePerDao;
  let dao = 0;
  let patternName = DAO_PATTERN_NAMES[key] ?? '';

  if (config.mode === 'catch_count') {
    const caughtCount = built.caughtSeats.length;
    const tablePoints = config.catchCountTable[String(caughtCount)] ?? caughtCount;
    const dazhongSeat = finishOrder[0];
    const dazhongIsWinner = dazhongSeat !== undefined && teams[dazhongSeat] === built.winnerLetter;
    const protect =
      config.dazhongProtect && dazhongIsWinner ? Math.min(config.dazhongProtectCount, tablePoints) : 0;
    dao = tablePoints - protect;
    patternName = protect > 0 ? `抓${caughtCount}·大贡保${protect}` : `抓${caughtCount}`;
  } else {
    const tableDao = config.daoTable[key] ?? 0;
    dao = tableDao;
    if (key === 'AAABBB' && config.multipliers.koumao !== 1) {
      dao = Math.round(dao * config.multipliers.koumao);
    }
  }

  const daoValueFromA = (flip ? -dao : dao) * base;
  const capped = Math.sign(daoValueFromA) * Math.min(Math.abs(daoValueFromA), config.capDao * base);
  const winnerLetter = built.winnerLetter;
  const dazhongSeat = finishOrder[0];
  const caught = new Set(built.caughtSeats);

  const perSeat = input.seats.map((seat) => {
    const team = teams[seat.seatNo] ?? 'A';
    const deltaPoints = team === 'A' ? capped : -capped;
    return {
      seatNo: seat.seatNo,
      team,
      deltaPoints,
      reasons: [
        `pattern:${key}`,
        `dao:${flip ? -dao : dao}`,
        `winner:${winnerLetter}`,
        ...(caught.has(seat.seatNo) ? ['caught'] : []),
        ...(seat.seatNo === dazhongSeat ? ['dazhong'] : []),
      ],
      finishRank: rankOfSeat(finishOrder, seat.seatNo),
      isDazhong: seat.seatNo === dazhongSeat,
      isCaught: caught.has(seat.seatNo),
    };
  });

  const teamPoints: [number, number] = [
    teams[0] === 'A' ? capped : -capped,
    teams[1] === 'A' ? capped : -capped,
  ];
  const aTeamIndex: 0 | 1 = teams[0] === 'A' ? 0 : 1;
  const winnerTeam: 0 | 1 | null =
    capped === 0 ? null : capped > 0 ? aTeamIndex : ((1 - aTeamIndex) as 0 | 1);

  return {
    perSeat,
    teamPoints,
    winnerTeam,
    settled: true,
    dao: flip ? -dao : dao,
    pattern: key,
    patternName,
    koumao: key === 'AAABBB',
    caughtSeats: built.caughtSeats,
  };
}

function rankOfSeat(order: number[], seatNo: number): number | null {
  const idx = order.indexOf(seatNo);
  return idx < 0 ? null : idx + 1;
}
