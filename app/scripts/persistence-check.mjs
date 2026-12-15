#!/usr/bin/env node
/**
 * 持久化验证脚本（配合 docker compose 的 PostgreSQL + Redis 使用）。
 *
 *   node scripts/persistence-check.mjs match            # 打满一局，校验 PG 落库（对局/轮次/每座结果/累计分/事件）
 *   node scripts/persistence-check.mjs restore-before   # 记录进行中房间的现场（seq / 手牌 / 座位）
 *   node scripts/persistence-check.mjs restore-after    # 重启服务后校验 Redis 快照恢复
 *
 * 环境变量：API_BASE（默认 http://localhost:3000）、DATABASE_URL（match 子命令必需）。
 */
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const serverRequire = createRequire(new URL('../apps/server/package.json', import.meta.url));
const webRequire = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { Client } = serverRequire('pg');
const { io } = webRequire('socket.io-client');

const BASE = process.env.API_BASE ?? 'http://localhost:3000';
const API = `${BASE}/api/v1`;
const STATE_FILE = join(tmpdir(), '6chong-restore-check.json');

function assert(cond, message) {
  if (!cond) throw new Error(`断言失败: ${message}`);
}

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

function envelope(t, d) {
  return { v: 1, t, ts: Date.now(), d };
}

function waitEvent(socket, predicate, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('event', handler);
      reject(new Error(`等待事件超时: ${label}`));
    }, timeoutMs);
    function handler(envelope) {
      if (!predicate(envelope)) return;
      clearTimeout(timer);
      socket.off('event', handler);
      resolve(envelope);
    }
    socket.on('event', handler);
  });
}

async function connect(token) {
  const ticket = await api('/ws/ticket', { method: 'POST', token });
  assert(ticket.status === 200, `ws ticket status=${ticket.status}`);
  const socket = io(`${BASE}/ws/game`, {
    auth: { ticket: ticket.data.ticket },
    transports: ['websocket'],
    reconnection: false,
  });
  await new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
    setTimeout(() => reject(new Error('WS 连接超时')), 8000);
  });
  return socket;
}

async function login(deviceId) {
  const guest = await api('/auth/guest', { method: 'POST', body: { deviceId, nickname: '持久化验证' } });
  assert(guest.status === 200, `guest login status=${guest.status}`);
  return guest.data.accessToken;
}

async function createSoloRoom(token, plannedRounds) {
  const created = await api('/rooms', {
    method: 'POST',
    token,
    body: { mode: 'solo', plannedRounds, baseScore: 1, aiLevel: 'skilled', allowVoice: false },
  });
  assert(created.status === 201, `create room status=${created.status} ${JSON.stringify(created.data)}`);
  return created.data;
}

/* --------------------------- match：整局落库校验 --------------------------- */

async function runMatch() {
  if (!process.env.DATABASE_URL) {
    throw new Error('缺少 DATABASE_URL：match 子命令需要直连数据库核对落库结果');
  }
  const stamp = Date.now().toString(36);
  const token = await login(`persist-check-${stamp}`);
  const room = await createSoloRoom(token, 1);
  const matchId = room.currentMatchId;
  console.log(`房间 ${room.code} · 对局 ${matchId} · 座位 ${room.seats.length}`);

  // 入房后立刻断开：TRUSTEE_AFTER_MS 后由 AI 托管座位 0，整局自动打完
  const socket = await connect(token);
  socket.emit('cmd', envelope('room.join', { roomId: room.code }));
  await waitEvent(socket, (e) => e.t === 'room.snapshot', 8000, 'room.snapshot');
  socket.close();
  console.log('已断开真人连接，等待 AI 托管把这一局打完…');

  const deadline = Date.now() + 5 * 60 * 1000;
  let status = 'PLAYING';
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3000));
    const match = await api(`/matches/${matchId}`, { token });
    assert(match.status === 200, `match status=${match.status}`);
    status = match.data.status;
    if (status === 'FINISHED') break;
  }
  assert(status === 'FINISHED', `对局未在预期时间内结束，当前状态 ${status}`);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const dbMatch = (await client.query(
    `select status, winner_team, ended_at, seed_reveal from matches where id = $1`,
    [matchId],
  )).rows[0];
  const rounds = (await client.query(
    `select round_no, status, coalesce(array_length(finish_order, 1), 0) as finish_count
       from rounds where match_id = $1 order by round_no`,
    [matchId],
  )).rows;
  const results = (await client.query(
    `select count(*)::int as n, count(distinct r.round_id)::int as rounds
       from round_results r join rounds rd on rd.id = r.round_id where rd.match_id = $1`,
    [matchId],
  )).rows[0];
  const scores = (await client.query(
    `select seat_no, team, total_points, rounds_played from match_scores where match_id = $1 order by seat_no`,
    [matchId],
  )).rows;
  const events = (await client.query(
    `select count(*)::int as n from game_events where match_id = $1`, [matchId],
  )).rows[0];
  await client.end();

  assert(dbMatch?.status === 'FINISHED', `matches.status=${dbMatch?.status}`);
  assert(dbMatch.ended_at !== null, 'matches.ended_at 未写入');
  assert(dbMatch.seed_reveal, 'matches.seed_reveal 未写入');
  assert(rounds.length === 1, `rounds 行数=${rounds.length}`);
  assert(rounds.every((r) => r.status === 'SETTLED'), '存在未结算轮次');
  assert(results.n === 6 * rounds.length, `round_results 行数=${results.n}`);
  assert(scores.length === 6, `match_scores 行数=${scores.length}`);
  assert(scores.every((s) => s.rounds_played >= 1), 'match_scores.rounds_played 未累加');
  assert(events.n > 0, 'game_events 无记录');

  // 队伍分口径：队内三座同值（禁止 SUM）
  const team0 = new Set(scores.filter((s) => s.team === 0).map((s) => s.total_points));
  assert(team0.size <= 1, `队伍分不一致: ${[...team0].join(',')}`);

  const summary = await api(`/matches/${matchId}`, { token });
  const scoreApi = await api(`/matches/${matchId}/scores`, { token });
  const roundApi = await api(`/matches/${matchId}/rounds`, { token });
  const mine = await api('/users/me/matches?limit=5', { token });
  const replay = await api(`/matches/${matchId}/replay`, { token });
  assert(summary.data.status === 'FINISHED', `summary=${summary.data.status}`);
  assert(scoreApi.data.teams.length === 2, 'scores.teams');
  assert(roundApi.data.items.length === rounds.length, 'rounds 接口条数');
  assert(mine.data.items.some((m) => m.id === matchId), '历史对局未包含本局');
  assert(replay.data.events.length === events.n, '回放事件数不一致');

  console.log('\nPG 落库校验通过：');
  console.log(`  matches: status=${dbMatch.status} winner=${dbMatch.winner_team} ended_at=${dbMatch.ended_at.toISOString()}`);
  console.log(`  rounds: ${rounds.map((r) => `#${r.round_no}:${r.status}`).join(' ')}`);
  console.log(`  round_results=${results.n} · match_scores=${scores.length} · game_events=${events.n}`);
  console.log(`  teams: 0=${scoreApi.data.teams[0].totalPoints} 1=${scoreApi.data.teams[1].totalPoints}`);
}

/* ------------------------- restore：重启恢复校验 ------------------------- */

async function restoreBefore() {
  const deviceId = `restore-check-${Date.now().toString(36)}`;
  const token = await login(deviceId);
  const room = await createSoloRoom(token, 2);
  const socket = await connect(token);
  socket.emit('cmd', envelope('room.join', { roomId: room.code }));
  const snapshot = await waitEvent(socket, (e) => e.t === 'room.snapshot', 8000, 'room.snapshot');
  const seq = snapshot.d.seq;
  const hand = snapshot.d.self?.hand?.length ?? 0;
  assert(hand > 0, `快照未带本人手牌 hand=${hand}`);

  const state = {
    roomCode: room.code,
    matchId: room.currentMatchId,
    deviceId,
    seq,
    hand,
    turnSeat: snapshot.d.round?.turnSeat ?? null,
    roundNo: snapshot.d.round?.roundNo ?? 0,
  };
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  socket.close();
  console.log(`已记录现场：room=${state.roomCode} match=${state.matchId} seq=${seq} hand=${hand} round=${state.roundNo}`);
  console.log(`现场文件：${STATE_FILE}（现在重启 API 服务，再执行 restore-after）`);
}

async function restoreAfter() {
  const state = JSON.parse(await readFile(STATE_FILE, 'utf8'));
  const token = await login(state.deviceId);
  const socket = await connect(token);
  socket.emit('cmd', envelope('room.join', { roomId: state.roomCode, lastSeq: state.seq }));
  const resumed = await waitEvent(
    socket,
    (e) => e.t === 'room.snapshot' || e.t === 'room.patch',
    8000,
    'resume',
  );
  let snapshot = resumed.d;
  if (resumed.t === 'room.patch') {
    // 补差成功；再要一份完整快照用于校验手牌与座位
    socket.emit('cmd', envelope('room.join', { roomId: state.roomCode }));
    snapshot = (await waitEvent(socket, (e) => e.t === 'room.snapshot', 8000, 'room.snapshot')).d;
  }

  assert(snapshot.room.code === state.roomCode, `room.code=${snapshot.room.code}`);
  assert(snapshot.match?.id === state.matchId, `match.id=${snapshot.match?.id}`);
  assert(snapshot.seats.length === 6, `seats=${snapshot.seats.length}`);
  assert(snapshot.seq >= state.seq, `seq 回退：${snapshot.seq} < ${state.seq}`);
  assert(snapshot.self && snapshot.self.seatNo === 0, '座位未恢复');
  assert((snapshot.self.hand?.length ?? 0) > 0, '手牌未恢复（Redis 快照缺失或为空）');
  assert(snapshot.room.status === 'PLAYING', `room.status=${snapshot.room.status}`);

  // 数据库侧仍应能查到该对局的轮次（重启后 Redis 恢复 + PG 记录一致）
  const rounds = await api(`/matches/${state.matchId}/rounds`, { token });
  assert(rounds.status === 200, `rounds status=${rounds.status}`);
  assert(rounds.data.items.length >= 1, '数据库中没有该对局的轮次记录');

  console.log(`重启恢复校验通过：${resumed.t} seq=${snapshot.seq} hand=${snapshot.self.hand.length} ` +
    `round=${snapshot.round?.roundNo} 数据库轮次=${rounds.data.items.length}`);
  socket.close();
}

const command = process.argv[2];
const commands = { match: runMatch, 'restore-before': restoreBefore, 'restore-after': restoreAfter };
const runner = commands[command];
if (!runner) {
  console.error(`未知子命令 ${command ?? '(空)'}，可用: ${Object.keys(commands).join(' | ')}`);
  process.exit(1);
}

try {
  await runner();
  console.log('\nPERSISTENCE CHECK PASS');
  process.exit(0);
} catch (error) {
  console.error(`\nPERSISTENCE CHECK FAIL: ${error.message}`);
  process.exit(1);
}
