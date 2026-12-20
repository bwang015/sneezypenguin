-- Public seed only. Do not insert private labels here.
INSERT OR IGNORE INTO tracks (
  id,
  slug,
  public_label,
  mode,
  difficulty_level,
  active_patterns,
  last_generated_local_date,
  generation_paused,
  created_at,
  updated_at
) VALUES (
  'track-phonics',
  'phonics',
  'Phonics Track',
  'phonics',
  1,
  '[]',
  NULL,
  0,
  datetime('now'),
  datetime('now')
);
