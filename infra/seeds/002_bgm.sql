-- BGM 曲库/曲单种子（可重复执行）。id 与 apps/server/src/modules/media/media.controller.ts 保持一致。
insert into bgm_tracks (id, title, url, duration_ms, scene, license, enabled)
values
  ('track-night-lounge', '夜航 · 轻松', '', 96000, 'lobby', 'placeholder: 程序化生成，无第三方版权', true),
  ('track-night-focus', '夜航 · 专注', '', 96000, 'playing', 'placeholder: 程序化生成，无第三方版权', true),
  ('track-bamboo-guzheng', '竹影 · 国风', '', 108000, 'playing', 'placeholder: 程序化生成，无第三方版权', true),
  ('track-tension-pulse', '局里 · 紧张', '', 84000, 'playing', 'placeholder: 程序化生成，无第三方版权', true)
on conflict (id) do update set
  title = excluded.title,
  url = excluded.url,
  duration_ms = excluded.duration_ms,
  scene = excluded.scene,
  license = excluded.license,
  enabled = excluded.enabled;

insert into bgm_presets (id, name, default_volume, track_ids, enabled, updated_at)
values
  ('preset-night', '夜航', 0.62, array['track-night-lounge','track-night-focus'], true, now()),
  ('preset-bamboo', '竹影', 0.55, array['track-bamboo-guzheng'], true, now()),
  ('preset-tension', '局里', 0.48, array['track-tension-pulse'], true, now())
on conflict (id) do update set
  name = excluded.name,
  default_volume = excluded.default_volume,
  track_ids = excluded.track_ids,
  enabled = excluded.enabled,
  updated_at = now();
