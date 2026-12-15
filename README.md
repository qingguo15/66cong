# 6冲 · 沈阳六冲 H5（monorepo）

React H5 + NestJS + Socket.IO 的六冲棋牌游戏第一版。规则以《沈阳六冲规则说明》v1.0 为准，
牌型/算分全部收敛到 `rule_config`，页面不绑定具体规则。

## 目录

```
apps/
  server/            NestJS + Fastify + Socket.IO（REST /api/v1，WS /ws/game）
  web/               React 18 + TS + Vite（H5，桌面预览为 390×844 手机框）
packages/
  game-core/         规则与状态机（纯函数，无 IO，可同构复用）
  protocol/          REST / WS 消息类型与 zod 校验
  shared/            常量、ID、Result 等跨端基础
infra/
  migrations/        PostgreSQL DDL（按 02 文档）+ 访客身份扩展 + BGM/outbox
  seeds/             AI 人设、BGM 曲库/曲单种子
scripts/             db-migrate / db-seed / smoke / persistence-check
```

## 快速开始

要求：Node ≥ 20.11，pnpm 10。

```bash
pnpm install
pnpm build:libs        # 先构建 shared/protocol/game-core（server 与 web 依赖 dist）
pnpm dev               # 同时起 server(3000) 与 web(5173)
```

- Web：http://localhost:5173
- API：http://localhost:3000/api/v1
- 健康检查：`/healthz`、`/readyz`、`/version`

`pnpm dev` 会先构建一次 libs；改了 `packages/**` 后重新执行 `pnpm build:libs`（或重启 dev）。

默认不配置数据库即可运行：`PersistenceService` 与 `SnapshotService` 会回落到内存实现，
`/readyz` 返回 `degraded` 如实反映。

## 数据库迁移

```bash
docker compose up -d                 # 本地 PostgreSQL 16 + Redis 7
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/liuchong
export REDIS_URL=redis://localhost:6379
pnpm db:migrate                      # infra/migrations/*.sql，记录在 schema_migrations
pnpm db:seed                         # AI 人设 + BGM 曲库/曲单（可重复执行）
```

迁移文件：

- `001_init.sql`：02 文档 DDL 基线（users/auth_identities/rooms/room_seats/matches/
  rounds/round_results/match_scores/game_events/voice_sessions/asr_utterances/ai_profiles）
- `002_guest_auth.sql`：访客登录所需扩展（`users.is_guest`、provider 增加 `guest`）
- `003_bgm_outbox.sql`：02 文档剩余表（bgm_tracks/bgm_presets/outbox）

## 持久化与重启恢复

- **PostgreSQL**：开局写 `rooms`/`matches`，每轮发牌写 `rounds`，每轮结算写
  `round_results` + `match_scores`（队伍分，队内三座同值），关键事件追加 `game_events`。
  DB 写按 `rooms → matches → rounds → round_results` 串行成链，外键顺序不会乱；
  `(match_id, round_no)`、`(round_id, seat_no)`、`(room_id, seq)` 唯一约束保证重复消费不重复累加。
- **Redis**：`room:{id}:state`（TTL 2h，含 seq/座位/比分/当前轮手牌/幂等表）与
  `room:{id}:events`（Stream，MAXLEN 2000，供断线补差）。服务启动时 `RoomManager`
  扫描快照重建 Actor 并重排计时器，进行中的房间无需重开。
- **查询口径**：进行中（`matches.status=PLAYING`）的对局概览读内存 Actor，保证最新比分；
  已结束/已中止的对局与轮次明细、回放一律读 PostgreSQL。

```bash
# 整局打完并核对 PG 落库（对局/轮次/每座结果/累计分/事件 + 查询接口）
DATABASE_URL=... pnpm check:persistence match
# 重启恢复：记录现场 → 重启服务 → 校验快照恢复
pnpm check:persistence restore-before
# （重启 API 进程）
pnpm check:persistence restore-after
```

## 测试与自测

```bash
pnpm lint
pnpm typecheck
pnpm build:libs && pnpm test     # game-core 34 项；server 8 项（含 PG 集成测试，无 DATABASE_URL 时跳过）
pnpm build                       # server tsc + web tsc/vite build
node scripts/smoke.mjs           # 端到端：游客登录 → 单人开局 → WS 快照/出牌幂等 → 重连 → 历史
```

`smoke` 需要先启动服务端（`pnpm dev:server` 或 `node apps/server/dist/main.js`），
默认访问 `http://localhost:3000`，可用 `API_BASE` 覆盖。

带数据库跑 server 单测（含 PostgreSQL 集成用例）：

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/liuchong pnpm --filter @6chong/server test
```

## 规则实现状态（rule_config）

默认规则包：`shenyang-liuchong@1.0.0`（`packages/game-core/src/rules.ts`）。

已确认并实现：

| 项 | 实现 | 配置 |
| --- | --- | --- |
| 6 人 3v3、隔位同队、6 副牌 324 张、每人 54 张 | ✅ | `table.*` / `deck.*` |
| 牌序 大王>小王>3>2>A>K>…>4，不分花色 | ✅ | `ranks.order` |
| 唯一牌型：同有效点数 1~24 张（无顺子/炸弹） | ✅ | `pattern.*` |
| 活牌：王/3/2 可向下顶替，整手按最小牌计值 | ✅ | `ranks.wildRanks` / `wildRule` |
| 轮转、过牌锁定本手、全员过牌重置、接风（队友→兜底下家） | ✅ | `turn.*` |
| 一队 3 人出完即结束 | ✅ | `finish.*` |
| 首局洗牌→翻一张→插回→按序发牌，持牌者首出 | ✅ | `turn.firstLead=marked_card` |
| 第 2 局起由上局大贡（第一名）首出 | ✅ | `turn.firstLeadNextRounds=last_dazhong` |
| 道表 20 种走位（10 归一化 × 正反）、扣帽/赖道/肥条/平道/反牵 | ✅ | `score.daoTable` |
| 多轮累计、零和（队伍分） | ✅ | `match.rounds` / `score.zeroSum` |
| 不做进贡/回贡 | ✅（关闭） | `tribute.enabled=false` |

计分备选口径 `score.mode=catch_count`（抓人数）已实现，方便对比口径，不改变页面结构。

尚未实现 / 明确留给后续：

- 中途退出扣 3 道（`match.abandonPenaltyDao` 已入配置，Actor 目前是「托管」而非判负）；
- 进贡阶段（按产品确认不做；`tribute.enabled=true` 会被规则包拒绝）；
- 净手报牌、支招/亮牌、明牌暗牌等地区变体（配置项未展开）。

## 前端视觉与设计 token

视觉基线为产品新版深色原型 `product-v2`（墨绿 / 黑金），结构沿用原型类名。
所有视觉常量集中在 `apps/web/src/styles/tokens.css`，`app.css` 只消费变量：

| 类别 | Token | 说明 |
| --- | --- | --- |
| 主题色 | `--rgb-*` + `--ink/--gold/--pos/--neg/...` | 通道值配合 `rgb(var(--rgb-x) / <alpha>)`，换肤改这一层 |
| 装饰色阶 | `--rgb-emerald-NN` / `--rgb-gold-NN` 等 | 纹理与渐变专用，按明度排序 |
| 间距 | `--space-N` / `--space-neg-N` | 按 px 值命名，换肤不改布局 |
| 圆角 | `--radius-Npx` / `--radius-50pct` | 复合圆角整体一个 token |
| 阴影 | `--shadow-eN` + `--shadow-1/2/3` | 含 v2 语义阴影别名 |
| 动效 | `--dur-N`（毫秒）/ `--ease-N` | 时长与缓动曲线 |
| 字体 | `--sans` / `--serif` | 正文与标题字族 |
| 头像/BGM | `--avatar-N-a/b`、`--bgm-N-a/b` | 供 TS 内联样式引用 |

约定：`app.css` 不再出现十六进制颜色、裸 `px` 间距、裸 `box-shadow` 与裸时长；
新增视觉值先在 `tokens.css` 定义。`tokens.css` 顶部的语义色是换肤入口，
`*-NN` 色阶是原型纹理用的精确色，重做主题时可整体替换。

## 关键设计

- **RoomActor 单房间串行队列**：所有写命令（入座/准备/出牌/超时/AI）走同一 Promise 队列，
  `seq` 单调递增；快照 + 增量事件用于重连补差。
- **发牌可复算**：`seed = crypto.randomBytes(32)`，`HMAC-SHA256` 计数器 DRBG 洗牌；
  开局广播 `seedCommit = sha256(seed)`，每轮结束 `seedReveal`，任何人可离线复算。
- **信息隔离**：`PlayerView` 不含他人手牌；Gateway 对 `game.dealt` / `room.snapshot` 按连接座位裁剪。
- **幂等**：`game.play` / `game.pass` 携带 `cmdId`，每座缓存最近 64 条，重放不产生重复事件。
- **AI 只读 PlayerView**：决策走 `RuleSet.enumerateMoves`，规则改动自动跟随；断线 20s 进入托管。
- **状态持久化**：Actor 每次 emit 都写 Redis 运行时快照（含手牌、seq、幂等表）并追加事件流；
  DB 写走串行链，`rooms → matches → rounds → settled` 顺序固定，重启后从快照恢复继续对局。

## 已验证 / 未覆盖

已验证（本机 Node 22；PostgreSQL 17 + Redis 7；本沙箱无 Docker，用本机服务等价验证）：

- `pnpm lint`、`pnpm typecheck`、`pnpm build` 通过；
- game-core 34 项单测通过（含 AC-R1~R20 核心用例、整局 AI 自对弈、发牌 324/54 与可复算）；
- server 8 项单测通过（开局校验、快照裁剪、非房主拒绝、幂等、断线/重连、
  快照恢复、跨进程幂等、PostgreSQL 落库与历史查询）；
- `pnpm db:migrate`（001~003）+ `pnpm db:seed`（AI 人设、BGM）在 PostgreSQL 17 执行成功；
- `scripts/smoke.mjs` 在 `persistence=postgres · snapshots=redis` 下全流程 PASS，
  `/readyz` 返回 `ok`；
- `scripts/persistence-check.mjs match`：整局打完后 `matches.status=FINISHED`、
  `rounds.status=SETTLED`、`round_results=6`、`match_scores=6`、`game_events=254`，
  概览/记分/轮次/回放/我的历史五个接口均返回库内数据；
- `scripts/persistence-check.mjs restore-before → 重启服务 → restore-after`：
  启动日志「从 redis 快照恢复 N 个房间」，重连拿到同一房间快照
  （seq 由 24 推进到 103、手牌 54→38，期间托管 AI 继续出牌），数据库仍有该对局轮次；
- 服务端在无 PG/Redis 时可零依赖启动，`/readyz` 返回 degraded；
- 前端在桌面浏览器实测首页、建房页、牌桌页、记分历史页渲染正常，
  54 张手牌按 3 行折叠显示，对手条与左侧功能栏不再重叠。

未覆盖 / 风险：

- 本沙箱无 Docker，`docker compose up -d` 未实跑（compose 内为 PG16/Redis7 镜像，
  本次用本机 PostgreSQL 17 + Redis 7 验证同一条迁移/冒烟链路）；
- 多实例部署未实现：`room:{id}:owner` 实例租约、共享 WS 广播、WS 票据跨实例校验仍缺；
- 快照按 02 文档应为 MessagePack，当前用 JSON（键与 TTL 一致），体积与序列化成本待压测；
- 快照每事件全量写入，未做合并/节流，高频出牌下 Redis 写放大会在压测中评估；
- 语音识别依赖浏览器 `webkitSpeechRecognition`，服务端只做意图解析；无浏览器支持时降级为文字/快捷短语；
- 前端视觉已按 product-v2 在桌面浏览器对齐，真机安全区（刘海/底部手势条）与小屏适配仍需实机验收；
  BGM 为 WebAudio 程序化生成，无版权曲库；
- 未接账号实名、支付、防沉迷、管理后台（E3 及以后）；
- 对局中途退出判负未实现（当前进托管）。

## 环境变量

见 `.env.example`。生产环境缺少 `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` 会直接启动失败；
`DATABASE_URL` / `REDIS_URL` 缺省时分别回落内存存储。
