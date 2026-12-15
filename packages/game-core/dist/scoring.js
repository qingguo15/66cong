"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.swapPattern = swapPattern;
exports.expandDaoTable = expandDaoTable;
exports.normalizePattern = normalizePattern;
exports.buildPattern = buildPattern;
exports.scoreRound = scoreRound;
const rules_1 = require("./rules");
/** A↔B 互换 */
function swapPattern(pattern) {
    return pattern.replace(/[AB]/g, (char) => (char === 'A' ? 'B' : 'A'));
}
/** 展开为 20 种走位（10 个归一化走位 × 正反），供 UI 道表展示与校验。 */
function expandDaoTable(table) {
    const out = {};
    for (const [pattern, dao] of Object.entries(table)) {
        out[pattern] = dao;
        out[swapPattern(pattern)] = -dao;
    }
    return out;
}
/** 走位归一化：保证首位是 A，返回 {key, flip} */
function normalizePattern(pattern) {
    const flip = pattern.startsWith('B');
    return { key: flip ? swapPattern(pattern) : pattern, flip };
}
/**
 * 构造 6 位走位串（§8.3）：
 * 按出完顺序记录队伍，直到某队出现第 3 人；其余位用输方补齐。
 */
function buildPattern(finishOrder, teams, playerCount) {
    const seq = [];
    const count = { A: 0, B: 0 };
    let winnerLetter = null;
    for (const seat of finishOrder) {
        const team = teams[seat];
        if (!team)
            continue;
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
    const loserLetter = winnerLetter === 'A' ? 'B' : 'A';
    while (seq.length < playerCount)
        seq.push(loserLetter);
    const caughtSeats = [];
    for (let seat = 0; seat < playerCount; seat += 1) {
        if (teams[seat] === loserLetter && !finishOrder.includes(seat))
            caughtSeats.push(seat);
    }
    return { pattern: seq.join(''), winnerLetter, caughtSeats, finishedCount: count };
}
function scoreRound(input) {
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
    let patternName = rules_1.DAO_PATTERN_NAMES[key] ?? '';
    if (config.mode === 'catch_count') {
        const caughtCount = built.caughtSeats.length;
        const tablePoints = config.catchCountTable[String(caughtCount)] ?? caughtCount;
        const dazhongSeat = finishOrder[0];
        const dazhongIsWinner = dazhongSeat !== undefined && teams[dazhongSeat] === built.winnerLetter;
        const protect = config.dazhongProtect && dazhongIsWinner ? Math.min(config.dazhongProtectCount, tablePoints) : 0;
        dao = tablePoints - protect;
        patternName = protect > 0 ? `抓${caughtCount}·大贡保${protect}` : `抓${caughtCount}`;
    }
    else {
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
    const teamPoints = [
        teams[0] === 'A' ? capped : -capped,
        teams[1] === 'A' ? capped : -capped,
    ];
    const aTeamIndex = teams[0] === 'A' ? 0 : 1;
    const winnerTeam = capped === 0 ? null : capped > 0 ? aTeamIndex : (1 - aTeamIndex);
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
function rankOfSeat(order, seatNo) {
    const idx = order.indexOf(seatNo);
    return idx < 0 ? null : idx + 1;
}
//# sourceMappingURL=scoring.js.map