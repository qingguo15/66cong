-- 6冲 数据模型基线（02 文档 §2 DDL，v0.1）
-- 注：本文件保持与文档一致；guest 身份、is_guest 字段见 002。

create extension if not exists pgcrypto;

-- 账号
create table users (
  id              uuid primary key default gen_random_uuid(),
  nickname        varchar(32)  not null,
  avatar_url      text,
  status          smallint     not null default 1,
  realname_status smallint     not null default 0,
  created_at      timestamptz  not null default now(),
  updated_at      timestamptz  not null default now()
);

create table auth_identities (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references users(id) on delete cascade,
  provider     varchar(16) not null check (provider in ('phone','wechat')),
  external_id  varchar(128) not null,
  union_id     varchar(128),
  created_at   timestamptz not null default now(),
  unique (provider, external_id)
);
create index idx_auth_user on auth_identities(user_id);

-- 房间
create table rooms (
  id               uuid primary key default gen_random_uuid(),
  code             char(6) not null unique,
  owner_id         uuid not null references users(id),
  status           varchar(16) not null default 'WAITING'
                   check (status in ('WAITING','READY','PLAYING','SETTLING','ROUND_END','MATCH_END','CLOSED')),
  rule_set_id      varchar(64) not null,
  rule_version     varchar(16) not null,
  max_seats        smallint not null default 6 check (max_seats = 6),
  is_private       boolean not null default true,
  bgm_preset_id    varchar(64),
  config           jsonb not null default '{}'::jsonb,
  current_match_id uuid,
  created_at       timestamptz not null default now(),
  closed_at        timestamptz
);
create index idx_rooms_status on rooms(status) where status <> 'CLOSED';

-- AI 人设（先于座位建表，供 room_seats 外键引用）
create table ai_profiles (
  id             uuid primary key default gen_random_uuid(),
  code           varchar(32) not null unique,
  name           varchar(24) not null,
  avatar_url     text,
  difficulty     varchar(8) not null check (difficulty in ('easy','normal','hard')),
  persona_prompt text,
  voice_id       varchar(64),
  enabled        boolean not null default true
);

-- 虚拟座位（6 座固定，team = seat_no % 2）
create table room_seats (
  room_id        uuid not null references rooms(id) on delete cascade,
  seat_no        smallint not null check (seat_no between 0 and 5),
  team           smallint not null check (team in (0,1)),
  occupant_type  varchar(8) not null default 'empty' check (occupant_type in ('empty','human','ai')),
  user_id        uuid references users(id),
  ai_profile_id  uuid references ai_profiles(id),
  ready          boolean not null default false,
  online         boolean not null default false,
  trustee        boolean not null default false,
  joined_at      timestamptz,
  left_at        timestamptz,
  primary key (room_id, seat_no),
  check (team = seat_no % 2),
  check ((occupant_type = 'human' and user_id is not null) or (occupant_type <> 'human' and user_id is null)),
  check ((occupant_type = 'ai'    and ai_profile_id is not null) or (occupant_type <> 'ai' and ai_profile_id is null))
);
create unique index uq_seat_user on room_seats(room_id, user_id) where user_id is not null;
create index idx_seat_user on room_seats(user_id) where occupant_type = 'human';

-- 多轮对局
create table matches (
  id             uuid primary key default gen_random_uuid(),
  room_id        uuid not null references rooms(id),
  seq_no         int  not null,
  rule_set_id    varchar(64) not null,
  rule_version   varchar(16) not null,
  planned_rounds smallint not null default 8,
  status         varchar(16) not null default 'PLAYING' check (status in ('PLAYING','FINISHED','ABORTED')),
  seed_commit    char(64) not null,
  seed_reveal    char(64),
  winner_team    smallint,
  started_at     timestamptz not null default now(),
  ended_at       timestamptz,
  unique (room_id, seq_no)
);
create index idx_matches_room on matches(room_id, started_at desc);

-- 单轮
create table rounds (
  id           uuid primary key default gen_random_uuid(),
  match_id     uuid not null references matches(id) on delete cascade,
  round_no     smallint not null,
  dealer_seat  smallint not null check (dealer_seat between 0 and 5),
  status       varchar(16) not null default 'DEALING' check (status in ('DEALING','PLAYING','SETTLED','ABORTED')),
  seed_commit  char(64) not null,
  seed_reveal  char(64),
  finish_order smallint[] not null default '{}',
  started_at   timestamptz not null default now(),
  ended_at     timestamptz,
  unique (match_id, round_no)
);

-- 每座单轮结果
create table round_results (
  round_id     uuid not null references rounds(id) on delete cascade,
  seat_no      smallint not null check (seat_no between 0 and 5),
  team         smallint not null,
  user_id      uuid,
  is_ai        boolean not null default false,
  finish_rank  smallint,
  is_dazhong   boolean not null default false,
  is_caught    boolean not null default false,
  delta_points smallint not null,
  reasons      jsonb not null default '[]'::jsonb,
  primary key (round_id, seat_no),
  check (team = seat_no % 2)
);

-- 累计分（物化，便于查询；可由 round_results 重算）
create table match_scores (
  match_id     uuid not null references matches(id) on delete cascade,
  seat_no      smallint not null check (seat_no between 0 and 5),
  team         smallint not null,
  user_id      uuid,
  total_points int not null default 0,
  rounds_played smallint not null default 0,
  updated_at   timestamptz not null default now(),
  primary key (match_id, seat_no)
);
create index idx_scores_user on match_scores(user_id) where user_id is not null;

-- 追加事件流（回放/审计/重算的唯一事实源）
create table game_events (
  id           bigserial primary key,
  room_id      uuid not null,
  match_id     uuid,
  round_id     uuid,
  seq          bigint not null,
  type         varchar(48) not null,
  actor_seat   smallint,
  payload      jsonb not null,
  rule_version varchar(16),
  created_at   timestamptz not null default now(),
  unique (room_id, seq)
);
create index idx_events_match on game_events(match_id, seq);
create index idx_events_created on game_events(created_at);

-- 语音（默认不存原始音频）
create table voice_sessions (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null,
  user_id     uuid not null,
  provider    varchar(24) not null,
  mode        varchar(8) not null check (mode in ('ptt','vad','chat')),
  status      varchar(16) not null default 'OK' check (status in ('OK','ERROR','TIMEOUT')),
  audio_ms    int not null default 0,
  error_code  varchar(48),
  started_at  timestamptz not null default now(),
  ended_at    timestamptz
);

create table asr_utterances (
  id             bigserial primary key,
  session_id     uuid not null references voice_sessions(id) on delete cascade,
  user_id        uuid not null,
  text           text not null,
  confidence     numeric(4,3),
  is_final       boolean not null default true,
  intent_type    varchar(24),
  intent_payload jsonb,
  created_at     timestamptz not null default now()
);
create index idx_utterances_created on asr_utterances(created_at);
