#!/usr/bin/env node
/**
 * 端到端冒烟：游客登录 → 单人对局 → WS 入房 → 快照/出牌幂等 → 断线重连 → 历史查询。
 * 用法：node scripts/smoke.mjs   （默认 http://localhost:3000，可用 API_BASE 覆盖）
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

const stamp = Date.now().toString(36);
const deviceId = `smoke-device-${stamp}`;

console.log('1) 游客登录');
const guest = await api('/auth/guest', { method: 'POST', body: { deviceId, nickname: '冒烟君' } });
assert(guest.status === 200, `guest status=${guest.status}`);
const token = guest.data.accessToken;
assert(token, 'accessToken');
console.log(`   user=${guest.data.user.id.slice(0, 8)} guest=${guest.data.user.isGuest}`);

console.log('2) 创建单人房（1 真人 + 5 AI，自动发牌）');
const created = await api('/rooms', {
  method: 'POST',
  token,
  body: { mode: 'solo', plannedRounds: 2, baseScore: 1, aiLevel: 'skilled', allowVoice: true },
});
assert(created.status === 201, `create status=${created.status} ${JSON.stringify(created.data)}`);
const room = created.data;
assert(room.seats.length === 6, '6 个座位');
assert(room.seats.filter((s) => s.occupantType === 'human').length === 1, '1 个真人');
assert(room.seats.filter((s) => s.occupantType === 'ai').length === 5, '5 个 AI');
assert(room.status === 'PLAYING', `room.status=${room.status}`);
console.log(`   code=${room.code} match=${room.currentMatchId?.slice(0, 8)} status=${room.status}`);

console.log('3) 座位占用校验（REST 错误码）');
const conflict = await api(`/rooms/${room.code}/seats/1/sit`, { method: 'POST', token, body: {} });
assert(
  conflict.status === 409 && ['SEAT_OCCUPIED', 'ROOM_STARTED'].includes(conflict.data.error.code),
  `sit conflict=${JSON.stringify(conflict.data)}`,
);
console.log(`   ${conflict.data.error.code} ✓`);

console.log('4) WS 入房并校验快照裁剪');
const ticket = await api('/ws/ticket', { method: 'POST', token });
assert(ticket.status === 200, 'ws ticket');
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

const envelope = (t, d, seq) => ({ v: 1, t, ts: Date.now(), ...(seq ? { seq } : {}), d });
socket.emit('cmd', envelope('room.join', { roomId: room.code }));

const snapshotEvent = await waitEvent(socket, (e) => e.t === 'room.snapshot', 8000, 'room.snapshot');
const snapshot = snapshotEvent.d;
assert(snapshot.seats.length === 6, 'snapshot seats=6');
assert(snapshot.self && snapshot.self.seatNo === 0, `self.seat=${snapshot.self?.seatNo}`);
assert(snapshot.self.hand.length === 54, `hand=${snapshot.self.hand.length}`);
assert(snapshot.round && snapshot.round.phase === 'PLAYING', 'round playing');
assert(snapshot.round.seedCommit.length === 64, 'seedCommit');
assert(snapshot.round.markedCard, 'markedCard 亮牌');
assert(Array.isArray(snapshot.round.passedSeats), 'passedSeats 字段存在');
console.log(`   hand=54 markedCard=seat${snapshot.round.markedCard.seat} turn=${snapshot.round.turnSeat} seq=${snapshot.seq}`);
let lastSeq = snapshot.seq;

console.log('5) 等待本家回合，按提示出牌（含幂等重放）');
if (snapshot.round.turnSeat !== 0) {
  await waitEvent(socket, (e) => e.t === 'game.turn' && e.d.seatNo === 0, 45000, 'my turn');
}
socket.emit('cmd', envelope('game.hint', {}));
const hint = await waitEvent(socket, (e) => e.t === 'game.hint', 8000, 'game.hint');
const suggested = hint.d.combos[0];
const cmdId = `smoke-${stamp}-1`;
let actionCount = 0;
socket.on('event', (e) => {
  if ((e.t === 'game.played' || e.t === 'game.passed') && e.d.seatNo === 0) actionCount += 1;
});
if (suggested) {
  socket.emit('cmd', envelope('game.play', { cards: suggested.cards, cmdId }));
  socket.emit('cmd', envelope('game.play', { cards: suggested.cards, cmdId }));
  const played = await waitEvent(socket, (e) => e.t === 'game.played' && e.d.seatNo === 0, 8000, 'game.played');
  await new Promise((r) => setTimeout(r, 600));
  assert(actionCount === 1, `幂等失败：同一 cmdId 产生了 ${actionCount} 次动作`);
  console.log(`   出牌 ${played.d.combo.count} 张 ${played.d.combo.rank}，剩余 ${played.d.remaining}，幂等=1 ✓`);
  lastSeq = played.seq;
} else {
  socket.emit('cmd', envelope('game.pass', { cmdId }));
  socket.emit('cmd', envelope('game.pass', { cmdId }));
  const passed = await waitEvent(socket, (e) => e.t === 'game.passed' && e.d.seatNo === 0, 8000, 'game.passed');
  await new Promise((r) => setTimeout(r, 600));
  assert(actionCount === 1, `幂等失败：同一 cmdId 产生了 ${actionCount} 次动作`);
  console.log('   无牌可出 → 过牌，幂等=1 ✓');
  lastSeq = passed.seq;
}

console.log('6) 断线重连（lastSeq 补差）');
socket.close();
const ticket2 = await api('/ws/ticket', { method: 'POST', token });
const socket2 = io(`${BASE}/ws/game`, {
  auth: { ticket: ticket2.data.ticket },
  transports: ['websocket'],
  reconnection: false,
});
await new Promise((resolve, reject) => {
  socket2.on('connect', resolve);
  socket2.on('connect_error', reject);
  setTimeout(() => reject(new Error('WS 重连超时')), 8000);
});
socket2.emit('cmd', envelope('room.join', { roomId: room.code, lastSeq }));
const resumed = await waitEvent(
  socket2,
  (e) => e.t === 'room.snapshot' || e.t === 'room.patch',
  8000,
  'resume',
);
const resumedSeat = resumed.t === 'room.snapshot'
  ? resumed.d.self?.seatNo
  : resumed.d.events.at(-1)?.t;
assert(resumedSeat !== undefined, '重连后有状态');
console.log(`   ${resumed.t} ✓`);

console.log('7) 历史与记分接口');
const matchId = room.currentMatchId;
const match = await api(`/matches/${matchId}`, { token });
assert(match.status === 200, `match status=${match.status}`);
assert(match.data.players.length === 6, `players=${match.data.players.length}`);
const scores = await api(`/matches/${matchId}/scores`, { token });
assert(scores.status === 200, 'scores');
const mine = await api('/users/me/matches?limit=5', { token });
assert(mine.status === 200 && mine.data.items.length >= 1, 'my matches');
console.log(`   match=${match.data.status} players=6 roundsPlayed=${scores.data.roundsPlayed} history=${mine.data.items.length}`);

console.log('8) 只读接口');
const bgm = await api('/bgm/presets');
assert(bgm.status === 200 && bgm.data.items.length >= 3, 'bgm presets');
const ai = await api('/ai/profiles');
assert(ai.status === 200 && ai.data.items.length === 3, 'ai profiles');
console.log('   bgm/ai ✓');

socket2.close();
console.log('\nSMOKE PASS');
process.exit(0);
