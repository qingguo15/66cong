-- 访客身份（PRD F1-1）：游客登录需要 provider='guest' 与 users.is_guest 标记。
-- 这是对 02 文档 DDL 的**扩展**（只加不删），不改变已有约束语义。
alter table users add column if not exists is_guest boolean not null default false;

alter table auth_identities drop constraint if exists auth_identities_provider_check;
alter table auth_identities
  add constraint auth_identities_provider_check
  check (provider in ('phone','wechat','guest'));
