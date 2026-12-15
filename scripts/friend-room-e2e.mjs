#!/usr/bin/env node
/**
 * 好友房（M2）端到端验收脚本：两个真人客户端 + AI 补位 + 邀请加入 + 断线重连 + 接管 AI 座位。
 *
 * 前置：服务端已启动，且把托管阈值调小便于验证，例如
 *   TRUSTEE_AFTER_MS=2000 ROUND_INTERVAL_MS=1000 node apps/server/dist/main.js
 * 运行：node scripts/friend-room-e2e.mjs   （API_BASE 可覆盖，默认 http://localhost:3000）
 */
import { createRequire } from 'node:module';

const require = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { io } = require('socket.io-client');

const BASE = process.env.API_BASE ?? 'http://localhost:3000';
const API = `${BASE}/api/v1`;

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
  const data = text ? JSON.parse(text) : null;
  return { status: res.status, data };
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

function waitSocket(socket, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} 超时`)), timeoutMs);
    socket.on('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.on('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function connectPlayer(token, roomCode, lastSeq, name) {
  const ticket = await api('/ws/ticket', { method: 'POST', token });
  assert(ticket.status === 200, `${name} ws ticket`);
  const socket = io(`${BASE}/ws/game`, {
    auth: { ticket: ticket.data.ticket },
    transports: ['websocket'],
    reconnection: false,
  });
  await waitSocket(socket, 8000, `${name} 连接`);
  socket.emit('cmd', {
    v: 1,
    t: 'room.join',
    ts: Date.now(),
    d: lastSeq ? { roomId: roomCode, lastSeq } : { roomId: roomCode },
  });
  const resume = await waitEvent(
    socket,
    (e) => e.t === 'room.snapshot' || e.t === 'room.patch',
    8000,
    `${name} room.join`,
  );
  return { socket, resume };
}

const stamp = Date.now().toString(36);

console.log('1) 三个游客登录（房主 A / 好友 B / 中途加入 C）');
const [guestA, guestB, guestC] = await Promise.all(
  ['a', 'b', 'c'].map((tag) =>
    api('/auth/guest', { method: 'POST', body: { deviceId: `friend-e2e-${tag}-${stamp}`, nickname: `好友${tag.toUpperCase()}` } }),
  ),
);
for (const [tag, guest] of [['A', guestA], ['B', guestB], ['C', guestC]]) {
  assert(guest.status === 200 && guest.data.accessToken, `guest ${tag}`);
}
const tokenA = guestA.data.accessToken;
const tokenB = guestB.data.accessToken;
const tokenC = guestC.data.accessToken;
console.log(`   A=${guestA.data.user.id.slice(0, 8)} B=${guestB.data.user.id.slice(0, 8)} C=${guestC.data.user.id.slice(0, 8)}`);

console.log('2) 房主创建好友房（6 位房号 + 邀请链接约定 /?room=CODE）');
const created = await api('/rooms', {
  method: 'POST',
  token: tokenA,
  body: { mode: 'multi', plannedRounds: 2, baseScore: 1, aiLevel: 'skilled', allowVoice: true },
});
assert(created.status === 201, `create=${created.status} ${JSON.stringify(created.data)}`);
const room = created.data;
assert(/^[A-Z0-9]{6}$/.test(room.code), `房号格式 ${room.code}`);
assert(room.minHumans === 2, `minHumans=${room.minHumans}`);
assert(room.seats.filter((s) => s.occupantType === 'human').length === 1, '房主 1 人入座');
console.log(`   code=${room.code} invite=${BASE}/?room=${room.code} status=${room.status}`);

console.log('3) 好友 B 通过房号/邀请链接预览并加入');
const preview = await api(`/rooms/by-code/${room.code}`, { token: tokenB });
assert(preview.status === 200 && preview.data.id === room.id, '邀请码预览');
const joinedB = await api(`/rooms/${room.code}/join`, { method: 'POST', token: tokenB, body: {} });
assert(joinedB.status === 200, `join B=${joinedB.status}`);
const seatB = joinedB.data.seats.find((s) => s.userId === guestB.data.user.id);
assert(seatB && seatB.seatNo === 1, `B 入座 seat=${seatB?.seatNo}`);
const readyB = await api(`/rooms/${room.code}/ready`, { method: 'POST', token: tokenB, body: { ready: true } });
assert(readyB.status === 204, `ready B=${readyB.status}`);
console.log(`   B 已入座 ${seatB.seatNo + 1} 号位并准备`);

console.log('4) 房主用 AI 补位其余 4 个空位');
for (let seat = 2; seat < 6; seat += 1) {
  const filled = await api(`/rooms/${room.code}/seats/${seat}/ai`, {
    method: 'POST',
    token: tokenA,
    body: { action: 'fill' },
  });
  assert(filled.status === 200, `fill seat ${seat}=${filled.status}`);
}
console.log('   4 个 AI 补位完成');

console.log('5) 房主开局（2 真人 + 4 AI）');
const started = await api(`/rooms/${room.code}/start`, { method: 'POST', token: tokenA, body: {} });
assert(started.status === 200, `start=${started.status} ${JSON.stringify(started.data)}`);
assert(started.data.status === 'PLAYING', `status=${started.data.status}`);
const matchId = started.data.currentMatchId;
console.log(`   status=PLAYING match=${matchId?.slice(0, 8)}`);

console.log('6) 两个真人客户端同时连入并校验各自手牌裁剪');
const clientA = await connectPlayer(tokenA, room.code, undefined, 'A');
const clientB = await connectPlayer(tokenB, room.code, undefined, 'B');
const snapA = clientA.resume.t === 'room.snapshot' ? clientA.resume.d : null;
const snapB = clientB.resume.t === 'room.snapshot' ? clientB.resume.d : null;
assert(snapA?.self?.seatNo === 0 && snapA.self.hand.length === 54, `A hand=${snapA?.self?.hand.length}`);
assert(snapB?.self?.seatNo === 1 && snapB.self.hand.length === 54, `B hand=${snapB?.self?.hand.length}`);
assert(snapA.seats.filter((s) => s.occupantType === 'ai').length === 4, 'A 视角 4 个 AI');
console.log(`   A seat0 hand=${snapA.self.hand.length} / B seat1 hand=${snapB.self.hand.length} ✓`);
let lastSeqA = clientA.resume.seq ?? snapA?.seq ?? 0;

console.log('7) 好友 C 对局中进房，接管 AI 座位（下一轮生效）');
const joinedC = await api(`/rooms/${room.code}/join`, { method: 'POST', token: tokenC, body: {} });
assert(joinedC.status === 200, `join C=${joinedC.status}`);
assert(!joinedC.data.seats.some((s) => s.userId === guestC.data.user.id), 'C 未占座（观战）');
const clientC = await connectPlayer(tokenC, room.code, undefined, 'C');
clientC.socket.emit('cmd', { v: 1, t: 'seat.takeover', ts: Date.now(), d: { seatNo: 2 } });
const pending = await waitEvent(
  clientC.socket,
  (e) => e.t === 'room.takeover.pending' && e.d.seatNo === 2,
  8000,
  'room.takeover.pending',
);
assert(pending.d.userId === guestC.data.user.id, 'pending userId');
assert(pending.d.effectiveRound >= 1, `effectiveRound=${pending.d.effectiveRound}`);
const detailAfterTakeover = await api(`/rooms/${room.code}`, { token: tokenC });
const seat2 = detailAfterTakeover.data.seats[2];
assert(seat2.pendingTakeover?.userId === guestC.data.user.id, 'REST 座位带待生效接管');
assert(seat2.occupantType === 'ai', '未生效前仍是 AI');
console.log(`   seat2 pending=${seat2.pendingTakeover.nickname} effectiveRound=${pending.d.effectiveRound} ✓`);

console.log('8) 房主断线 → AI 托管 → 带 lastSeq 重连恢复');
clientA.socket.close();
const offline = await waitEvent(
  clientB.socket,
  (e) => e.t === 'room.seat.updated' && e.d.seatNo === 0 && e.d.online === false,
  10000,
  'seat0 offline',
);
assert(offline.d.occupantType === 'human', '掉线后仍保留真人座位');
const trustee = await waitEvent(
  clientB.socket,
  (e) => e.t === 'room.seat.updated' && e.d.seatNo === 0 && e.d.trustee === true,
  10000,
  'seat0 trustee',
);
assert(trustee.d.trustee === true, '掉线转 AI 托管');
console.log('   掉线广播 ✓ 托管广播 ✓');

const reconnected = await connectPlayer(tokenA, room.code, lastSeqA, 'A-reconnect');
assert(['room.snapshot', 'room.patch'].includes(reconnected.resume.t), `resume=${reconnected.resume.t}`);
let detail = null;
for (let i = 0; i < 20; i += 1) {
  const res = await api(`/rooms/${room.code}`, { token: tokenA });
  detail = res.data;
  if (detail.seats[0].online && !detail.seats[0].trustee) break;
  await new Promise((resolve) => setTimeout(resolve, 200));
}
assert(detail.seats[0].online === true, '重连后在线');
assert(detail.seats[0].trustee === false, '重连后解除托管');
console.log(`   ${reconnected.resume.t} 补差/快照 ✓ 在线且解除托管 ✓`);

console.log('9) 房主移交给好友 B');
const transferred = await api(`/rooms/${room.code}/owner`, {
  method: 'POST',
  token: tokenA,
  body: { seatNo: 1 },
});
assert(transferred.status === 200, `transfer=${transferred.status}`);
assert(transferred.data.ownerId === guestB.data.user.id, 'ownerId=B');
assert(transferred.data.seats[1].isOwner === true, 'seat1 isOwner');
console.log('   房主已移交 seat1 ✓');

console.log('10) 多真人历史/记分查询');
const match = await api(`/matches/${matchId}`, { token: tokenB });
assert(match.status === 200, `match=${match.status}`);
const humans = match.data.players.filter((player) => !player.isAi);
assert(humans.length >= 2, `历史玩家中真人=${humans.length}`);
const scores = await api(`/matches/${matchId}/scores`, { token: tokenB });
assert(scores.status === 200 && scores.data.seats.length === 6, 'scores seats=6');
const mine = await api('/users/me/matches?limit=5', { token: tokenB });
assert(mine.status === 200 && mine.data.items.some((item) => item.id === matchId), 'B 的历史包含本场');
console.log(`   players=${match.data.players.length} 真人=${humans.length} roundsPlayed=${scores.data.roundsPlayed} ✓`);

for (const client of [reconnected, clientB, clientC]) client.socket.close();
console.log('\nFRIEND ROOM E2E PASS');
process.exit(0);
