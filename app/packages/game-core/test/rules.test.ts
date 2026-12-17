import { describe, expect, it } from 'vitest';
import {
  applyPass,
  applyPlay,
  buildDeck,
  cardIdOf,
  createRound,
  createShenyangLiuchongRuleSet,
  dealRound,
  decideFirstLead,
  decideMove,
  effectiveRank,
  expandDaoTable,
  isRoundOver,
  rankIndexOf,
  resolveTrickLeader,
  rankOf,
  toPlayerView,
  type Combo,
  type PlayerView,
  type Rank,
  type RoundState,
} from '../src';

const ruleSet = createShenyangLiuchongRuleSet();
const teams: Array<'A' | 'B'> = ['A', 'B', 'A', 'B', 'A', 'B'];
const seats = Array.from({ length: 6 }, (_, seatNo) => ({ seatNo, isAi: false }));

function card(rank: string, deck = 0, suit = 0): number {
  return cardIdOf(deck, rankIndexOf(rank as Rank), suit);
}

function many(rank: string, count: number): number[] {
  const out: number[] = [];
  let deck = 0;
  let suit = 0;
  while (out.length < count) {
    if (rank === 'BJ' || rank === 'SJ') {
      out.push(card(rank, deck, 0));
      deck += 1;
    } else {
      out.push(card(rank, deck, suit));
      suit += 1;
      if (suit === 4) {
        suit = 0;
        deck += 1;
      }
    }
  }
  return out;
}

function view(hand: number[], lead: Combo | null = null): PlayerView {
  return {
    seatNo: 0,
    playerCount: 6,
    hand,
    handCounts: [hand.length, 54, 54, 54, 54, 54],
    turnSeat: 0,
    leadCombo: lead,
    leadSeat: lead ? 5 : null,
    passedSeats: [],
    finishOrder: [],
    playedCards: [],
    phase: 'PLAYING',
    ruleVersion: ruleSet.version,
  };
}

function scoreOf(finishOrder: number[]) {
  return ruleSet.scoreRound({
    ruleVersion: ruleSet.version,
    teams,
    finishOrder,
    seats,
    playerCount: 6,
    config: ruleSet.config.score,
  });
}

function roundWith(hands: number[][], leadSeat = 0): RoundState {
  return createRound({
    roundNo: 1,
    hands,
    leadSeat,
    seedCommit: 'x'.repeat(64),
    ruleVersion: ruleSet.version,
    deadlineAt: null,
  });
}

describe('AC-R1/2/3/4 道表与零和', () => {
  it('AC-R1 一队连出 3 人：±3 道，六人合计为 0', () => {
    const result = scoreOf([0, 2, 4]);
    expect(result.pattern).toBe('AAABBB');
    expect(result.dao).toBe(3);
    const sum = result.perSeat.reduce((acc, row) => acc + row.deltaPoints, 0);
    expect(sum).toBe(0);
    expect(result.perSeat.filter((r) => r.team === 'A').every((r) => r.deltaPoints === 3)).toBe(true);
    expect(result.perSeat.filter((r) => r.team === 'B').every((r) => r.deltaPoints === -3)).toBe(true);
  });

  it('AC-R2 走位 甲甲甲乙乙乙 → 3 道 · 扣帽', () => {
    const result = scoreOf([0, 2, 4]);
    expect(result.dao).toBe(3);
    expect(result.patternName).toBe('扣帽');
    expect(result.koumao).toBe(true);
  });

  it('道表展开为 20 种走位，正反互为相反数', () => {
    const table = expandDaoTable(ruleSet.config.score.daoTable);
    expect(Object.keys(table)).toHaveLength(20);
    expect(table.AAABBB).toBe(3);
    expect(table.BBBAAA).toBe(-3);
    expect(table.ABBABA).toBe(0);
    expect(table.AABABB).toBe(2);
  });

  it('AC-R3 走位 甲乙甲甲乙乙 → 1 道 · 赖道', () => {
    const result = scoreOf([0, 1, 2, 4]);
    expect(result.pattern).toBe('ABAABB');
    expect(result.dao).toBe(1);
    expect(result.patternName).toBe('赖道');
  });

  it('AC-R4 走位 甲乙甲乙乙甲 → 0 道 · 平道', () => {
    const result = scoreOf([0, 1, 2, 3, 5, 4]);
    expect(result.pattern).toBe('ABABBA');
    expect(result.dao).toBe(0);
    expect(result.patternName).toBe('平道');
    expect(result.winnerTeam).toBeNull();
    expect(result.perSeat.every((r) => r.deltaPoints === 0)).toBe(true);
  });
});

describe('AC-R5~R10 牌型与活牌', () => {
  it('AC-R5 大王+小王 → 有效点数小王（2 张）', () => {
    expect(effectiveRank([card('BJ'), card('SJ')])).toBe('SJ');
    const res = ruleSet.validatePlay(view([card('SJ', 0), card('SJ', 1)], { rank: 'SJ', count: 2 }), {
      cards: [card('SJ', 0), card('SJ', 1)],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toContain('压不过');
  });

  it('AC-R6 6,6,6,6,6,3 压 6 张 5 → 合法（6 个 6）', () => {
    const hand = [...many('6', 5), card('3')];
    const res = ruleSet.validatePlay(view(hand, { rank: '5', count: 6 }), { cards: hand });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.combo).toEqual({ rank: '6', count: 6 });
  });

  it('AC-R7 3+4 → 两张 4', () => {
    expect(effectiveRank([card('3'), card('4')])).toBe('4');
  });

  it('AC-R8 2+3 → 两张 2', () => {
    expect(effectiveRank([card('2'), card('3')])).toBe('2');
  });

  it('AC-R9 4 张不同点数 → 非法', () => {
    const hand = [card('4'), card('6'), card('9'), card('K')];
    const res = ruleSet.validatePlay(view(hand), { cards: hand });
    expect(res.ok).toBe(false);
  });

  it('AC-R10 25 张 → 非法', () => {
    const hand = [...many('4', 24), card('5')];
    const res = ruleSet.validatePlay(view(hand), { cards: hand });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toContain('24');
  });

  it('非法代牌：4+5 不能被当作两张 5', () => {
    const hand = [card('4'), card('5')];
    const res = ruleSet.validatePlay(view(hand), { cards: hand });
    expect(res.ok).toBe(false);
  });

  it('活牌不能向上顶：2+3 不能当作两张 3', () => {
    const res = ruleSet.validatePlay(view([card('2'), card('3')], { rank: '3', count: 2 }), {
      cards: [card('3'), card('2')],
    });
    expect(res.ok).toBe(false);
  });

  it('AC-R16 54 张手牌可一次出 24 张', () => {
    const hand = [...many('4', 24), ...many('9', 24), ...many('K', 6)];
    expect(hand).toHaveLength(54);
    const res = ruleSet.validatePlay(view(hand), { cards: many('4', 24) });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.combo).toEqual({ rank: '4', count: 24 });
  });
});

describe('AC-R11~R15 出牌流程与接风', () => {
  it('AC-R11 其余 5 家全过：最后出牌者重新领出，passedSeats 清空', () => {
    let state = roundWith([many('4', 3), many('5', 3), many('6', 3), many('7', 3), many('8', 3), many('9', 3)]);
    const played = applyPlay(state, 0, [card('4', 0)], ruleSet, 1000);
    expect(played.ok).toBe(true);
    if (!played.ok) return;
    state = played.value.state;
    for (let seat = 1; seat <= 5; seat += 1) {
      const passed = applyPass(state, seat, ruleSet, 1000);
      expect(passed.ok).toBe(true);
      if (!passed.ok) return;
      state = passed.value.state;
    }
    expect(state.leadCombo).toBeNull();
    expect(state.passedSeats).toEqual([]);
    expect(state.turnSeat).toBe(0);
  });

  it('AC-R12 出完最后一手且无人管上 → 队友接风', () => {
    const hands = [[card('4', 0)], many('5', 2), many('6', 2), many('7', 2), many('8', 2), many('9', 2)];
    let state = roundWith(hands);
    const played = applyPlay(state, 0, [card('4', 0)], ruleSet, 1000);
    expect(played.ok).toBe(true);
    if (!played.ok) return;
    state = played.value.state;
    expect(state.finishOrder).toEqual([0]);
    let jiefeng = false;
    for (let seat = 1; seat <= 5; seat += 1) {
      const passed = applyPass(state, seat, ruleSet, 1000);
      expect(passed.ok).toBe(true);
      if (!passed.ok) return;
      state = passed.value.state;
      jiefeng = passed.value.jiefeng;
    }
    expect(jiefeng).toBe(true);
    expect(state.turnSeat).toBe(2);
    expect(state.leadCombo).toBeNull();
  });

  it('AC-R13 出完最后一手被管上 → 无接风，牌权归管上者', () => {
    const hands = [[card('4', 0)], many('5', 2), many('6', 2), many('7', 2), many('8', 2), many('9', 2)];
    const state = roundWith(hands);
    const first = applyPlay(state, 0, [card('4', 0)], ruleSet, 1000);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const beat = applyPlay(first.value.state, 1, [card('5', 0)], ruleSet, 1000);
    expect(beat.ok).toBe(true);
    if (!beat.ok) return;
    expect(beat.value.state.leadSeat).toBe(1);
    expect(beat.value.state.turnSeat).toBe(2);
  });

  it('AC-R14 队友在场 → 接风给仍存活的队友（0→4）', () => {
    const hands = [[card('4', 0)], many('5', 2), [], many('7', 2), many('8', 2), many('9', 2)];
    let state = roundWith(hands);
    state = { ...state, finishOrder: [2], hands };
    const played = applyPlay(state, 0, [card('4', 0)], ruleSet, 1000);
    expect(played.ok).toBe(true);
    if (!played.ok) return;
    state = played.value.state;
    for (let seat = 1; seat <= 5; seat += 1) {
      if (seat === 2) continue;
      const passed = applyPass(state, seat, ruleSet, 1000);
      expect(passed.ok).toBe(true);
      if (!passed.ok) return;
      state = passed.value.state;
    }
    expect(state.turnSeat).toBe(4);
  });

  it('AC-R14b 队友全部出完 → 顺延下一个在场玩家（兜底分支）', () => {
    const hands = [[], many('5', 2), [], many('7', 2), [], many('9', 2)];
    const state: RoundState = {
      ...roundWith(hands),
      leadSeat: 0,
      leadCombo: { rank: '4', count: 1 },
      finishOrder: [0, 2, 4],
      passedSeats: [1, 3, 5],
      turnSeat: 5,
    };
    expect(resolveTrickLeader(state, ruleSet)).toBe(1);
  });

  it('AC-R15 已出完玩家跳过，不占回合', () => {
    const hands = [many('4', 2), many('5', 2), [], many('7', 2), many('8', 2), many('9', 2)];
    let state = roundWith(hands);
    state = { ...state, finishOrder: [2] };
    const played = applyPlay(state, 0, [card('4', 0)], ruleSet, 1000);
    expect(played.ok).toBe(true);
    if (!played.ok) return;
    state = played.value.state;
    expect(state.turnSeat).toBe(1);
    const passed = applyPass(state, 1, ruleSet, 1000);
    expect(passed.ok).toBe(true);
    if (!passed.ok) return;
    expect(passed.value.state.turnSeat).toBe(3);
  });

  it('结束判定：一队 3 人出完即结束', () => {
    const hands = [[], many('5', 2), [], many('7', 2), [], many('9', 2)];
    expect(isRoundOver(hands, 6)).toBe(true);
    expect(isRoundOver([many('4', 1), many('5', 1), many('6', 1), many('7', 1), many('8', 1), many('9', 1)], 6)).toBe(false);
  });

  it('只能出与上家同张数（跟牌）', () => {
    const hand = many('6', 3);
    const res = ruleSet.validatePlay(view(hand, { rank: '5', count: 2 }), { cards: [card('6', 0)] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toContain('2 张');
  });
});

describe('AC-R17 计分口径可切换', () => {
  it('dao_table 走位 AAABBB = 3 道', () => {
    const result = scoreOf([0, 2, 4]);
    expect(result.dao).toBe(3);
  });

  it('catch_count 同走位 = 抓 3 人，但大贡保 1 → 2 分', () => {
    const catchRule = createShenyangLiuchongRuleSet({ score: { mode: 'catch_count' } });
    const result = catchRule.scoreRound({
      ruleVersion: catchRule.version,
      teams,
      finishOrder: [0, 2, 4],
      seats,
      playerCount: 6,
      config: catchRule.config.score,
    });
    expect(result.dao).toBe(2);
    expect(result.perSeat[0].deltaPoints).toBe(2);
    expect(result.teamPoints[0] + result.teamPoints[1]).toBe(0);
  });

  it('关闭大贡保人 → 抓 3 人 = 3 分', () => {
    const catchRule = createShenyangLiuchongRuleSet({
      score: { mode: 'catch_count', dazhongProtect: false },
    });
    const result = catchRule.scoreRound({
      ruleVersion: catchRule.version,
      teams,
      finishOrder: [0, 2, 4],
      seats,
      playerCount: 6,
      config: catchRule.config.score,
    });
    expect(result.dao).toBe(3);
  });
});

describe('AC-R18/R20 配置与首出', () => {
  it('AC-R18 中途退出扣 3 道（配置已就绪，流程见 E4 TODO）', () => {
    expect(ruleSet.config.match.abandonPenaltyDao).toBe(3);
    expect(ruleSet.config.match.abandonPenaltyMode).toBe('koumao');
  });

  it('AC-R20b 第 2 局起由上局大贡先出（firstLeadNextRounds=last_dazhong）', () => {
    expect(ruleSet.config.turn.firstLeadNextRounds).toBe('last_dazhong');
    expect(
      decideFirstLead({
        roundNo: 1,
        firstLead: 'marked_card',
        firstLeadNextRounds: 'last_dazhong',
        markedSeat: 3,
        lastDazhongSeat: null,
      }),
    ).toBe(3);
    expect(
      decideFirstLead({
        roundNo: 2,
        firstLead: 'marked_card',
        firstLeadNextRounds: 'last_dazhong',
        markedSeat: null,
        lastDazhongSeat: 4,
      }),
    ).toBe(4);
    expect(
      decideFirstLead({
        roundNo: 3,
        firstLead: 'marked_card',
        firstLeadNextRounds: 'last_dazhong',
        markedSeat: null,
        lastDazhongSeat: 1,
      }),
    ).toBe(1);
  });

  it('AC-R20 洗牌翻一张再插回，持牌者首出（按唯一 id）', () => {
    const deal = dealRound(new Uint8Array(32).fill(5), 'm-1', 1, 6);
    expect(deal.markedCardId).not.toBeNull();
    expect(deal.markedSeat).not.toBeNull();
    const holders = deal.hands.filter((hand) => hand.includes(deal.markedCardId));
    expect(holders).toHaveLength(1);
    expect(deal.hands[deal.markedSeat].includes(deal.markedCardId)).toBe(true);
    const state = roundWith(deal.hands, deal.markedSeat);
    expect(state.turnSeat).toBe(deal.markedSeat);
    expect(state.markedCard).toBeNull();
    // 第二局：leadSeat 传入上一局大贡座位
    const second = roundWith(deal.hands, 4);
    expect(second.turnSeat).toBe(4);
  });
});

describe('整局模拟（AI 自对弈）', () => {
  it('必然结束、手牌守恒、结算零和', () => {
    const deal = dealRound(new Uint8Array(32).fill(21), 'sim-1', 1, 6);
    let state = createRound({
      roundNo: 1,
      hands: deal.hands,
      leadSeat: deal.markedSeat ?? 0,
      seedCommit: deal.seedCommit,
      ruleVersion: ruleSet.version,
      deadlineAt: null,
    });
    const totalCards = 324;
    let steps = 0;
    while (state.phase === 'PLAYING' && steps < 20000) {
      steps += 1;
      const seat = state.turnSeat as number;
      const decision = decideMove(toPlayerView(state, seat), ruleSet, 'skilled', () => 0.5);
      if (decision.cards.length > 0) {
        const result = applyPlay(state, seat, decision.cards, ruleSet, 1000);
        expect(result.ok).toBe(true);
        if (!result.ok) break;
        state = result.value.state;
      } else {
        const passed = applyPass(state, seat, ruleSet, 1000);
        expect(passed.ok).toBe(true);
        if (!passed.ok) break;
        state = passed.value.state;
      }
      const remaining = state.hands.flat().length + state.finishOrder.length;
      expect(remaining).toBeLessThanOrEqual(totalCards);
    }
    expect(steps).toBeLessThan(20000);
    expect(state.phase).toBe('SETTLED');
    expect(isRoundOver(state.hands, 6)).toBe(true);
    expect(state.finishOrder.length).toBeGreaterThanOrEqual(3);

    const score = ruleSet.scoreRound({
      ruleVersion: ruleSet.version,
      teams: Array.from({ length: 6 }, (_, seat) => ruleSet.seatTeam(seat)),
      finishOrder: state.finishOrder,
      seats: Array.from({ length: 6 }, (_, seatNo) => ({ seatNo, isAi: true })),
      playerCount: 6,
      config: ruleSet.config.score,
    });
    expect(score.settled).toBe(true);
    expect(score.pattern).toHaveLength(6);
    const sum = score.perSeat.reduce((acc, row) => acc + row.deltaPoints, 0);
    expect(sum).toBe(0);
    expect(score.caughtSeats.length).toBeGreaterThanOrEqual(1);
    expect(score.caughtSeats.length).toBeLessThanOrEqual(3);
  });
});

describe('发牌', () => {
  it('324 张 / 每人 54 张 / 无重复 / 可复算', () => {
    const seed = new Uint8Array(32).fill(7);
    const a = dealRound(seed, 'match-1', 1, 6);
    const b = dealRound(seed, 'match-1', 1, 6);
    expect(buildDeck()).toHaveLength(324);
    expect(new Set(buildDeck()).size).toBe(324);
    expect(a.hands).toHaveLength(6);
    expect(a.hands.every((h) => h.length === 54)).toBe(true);
    expect(new Set(a.hands.flat()).size).toBe(324);
    expect(a.hands).toEqual(b.hands);
    expect(a.hands[0][0]).toBeDefined();
    // 手牌按牌力降序（大王在前）
    expect(rankOf(a.hands[0][0])).toBe(ruleSet.config.ranks.order[0] as Rank);
  });

  it('不同轮次洗牌不同，同轮次稳定', () => {
    const seed = new Uint8Array(32).fill(9);
    const r1 = dealRound(seed, 'm', 1, 6);
    const r1Again = dealRound(seed, 'm', 1, 6);
    const r2 = dealRound(seed, 'm', 2, 6);
    expect(r1.hands).toEqual(r1Again.hands);
    expect(r2.hands).not.toEqual(r1.hands);
  });
});

describe('玩家视图裁剪', () => {
  it('只包含本人手牌，观战者无手牌', () => {
    const deal = dealRound(new Uint8Array(32).fill(3), 'm-3', 1, 6);
    const state = roundWith(deal.hands);
    const own = toPlayerView(state, 2);
    expect(own.hand).toEqual(state.hands[2]);
    expect(own.handCounts).toEqual([54, 54, 54, 54, 54, 54]);
    const watcher = toPlayerView(state, null);
    expect(watcher.hand).toHaveLength(0);
    expect(JSON.stringify(watcher)).not.toContain('"hands"');
  });
});

describe('规则配置默认值', () => {
  it('6 人 3v3 / 6 副牌 / 324 张 / 54 张每人', () => {
    expect(ruleSet.config.table.players).toBe(6);
    expect(ruleSet.config.table.teamSize).toBe(3);
    expect(ruleSet.config.deck.decks).toBe(6);
    expect(ruleSet.config.deck.cardsTotal).toBe(324);
    expect(ruleSet.config.deck.handSize).toBe(54);
  });

  it('三项待确认规则可切换', () => {
    expect(ruleSet.config.confirmations.scoringMode).toBe('confirmed');
    expect(ruleSet.config.confirmations.tribute).toBe('confirmed');
    expect(ruleSet.config.confirmations.firstLead).toBe('confirmed');
    expect(ruleSet.config.turn.firstLead).toBe('marked_card');
    expect(ruleSet.config.tribute.enabled).toBe(false);
    const alt = createShenyangLiuchongRuleSet({
      turn: { firstLead: 'random' },
      tribute: { enabled: false },
      score: { mode: 'catch_count' },
    });
    expect(alt.config.turn.firstLead).toBe('random');
    expect(alt.config.score.mode).toBe('catch_count');
  });
});
