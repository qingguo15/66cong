-- 02 文档 §2 补充：BGM 曲库/曲单与可靠异步 outbox。
-- 001_init.sql 落地了账号/房间/对局/事件/语音，这里补齐剩余三张表（只加不删）。

-- BGM 曲目：license 必填（01 文档 §4.6 版权约束）
create table if not exists bgm_tracks (
  id          varchar(32) primary key,
  title       varchar(64) not null,
  url         text not null,
  duration_ms int not null,
  scene       varchar(16) not null check (scene in ('lobby','playing','settle')),
  license     varchar(128) not null,
  enabled     boolean not null default true
);

create table if not exists bgm_presets (
  id             varchar(64) primary key,
  name           varchar(32) not null,
  default_volume numeric(3,2) not null default 0.6,
  track_ids      text[] not null,
  enabled        boolean not null default true,
  updated_at     timestamptz not null default now()
);

-- 可靠异步：事件落库/统计/通知的重试队列
create table if not exists outbox (
  id           bigserial primary key,
  topic        varchar(64) not null,
  payload      jsonb not null,
  retry_count  smallint not null default 0,
  created_at   timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists idx_outbox_pending on outbox(id) where published_at is null;
