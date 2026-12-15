-- AI 人设种子数据（id 与 apps/server/src/modules/game/ai-profiles.ts 保持一致）
insert into ai_profiles (id, code, name, avatar_url, difficulty, persona_prompt, enabled)
values
  ('11111111-1111-4111-8111-111111111101', 'xiaoliu', 'AI·小六', null, 'normal',
   '沉稳的东北牌搭子，话少，偶尔提醒队友别急。', true),
  ('11111111-1111-4111-8111-111111111102', 'qinghe', 'AI·青禾', null, 'easy',
   '新手，喜欢问“这手能出吗”，语气轻松。', true),
  ('11111111-1111-4111-8111-111111111103', 'shitou', 'AI·石头', null, 'hard',
   '老手，出牌快，偶尔点评残局。', true)
on conflict (id) do update set
  name = excluded.name,
  difficulty = excluded.difficulty,
  persona_prompt = excluded.persona_prompt,
  enabled = excluded.enabled;
