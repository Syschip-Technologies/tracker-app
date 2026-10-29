ALTER TABLE story_phases ADD COLUMN category_id TEXT;
ALTER TABLE story_events ADD COLUMN category_id TEXT;

UPDATE story_phases
SET category_id = CASE
  WHEN lower(color_key) LIKE 'blue%' THEN 'work'
  WHEN lower(color_key) LIKE 'rose%' THEN 'relationships'
  WHEN lower(color_key) LIKE 'emerald%' THEN 'health'
  WHEN lower(color_key) LIKE 'amber%' THEN 'home'
  WHEN lower(color_key) LIKE 'violet%' THEN 'learning'
  WHEN lower(color_key) LIKE 'cyan%' THEN 'travel'
  WHEN lower(color_key) LIKE 'lime%' THEN 'personal'
  ELSE NULL
END
WHERE category_id IS NULL;

UPDATE story_events
SET category_id = CASE
  WHEN category = 'career' THEN 'work'
  WHEN category = 'relationship' THEN 'relationships'
  WHEN category = 'health' THEN 'health'
  WHEN category = 'milestone' THEN 'home'
  WHEN lower(coalesce(color_key, '')) LIKE 'blue%' THEN 'work'
  WHEN lower(coalesce(color_key, '')) LIKE 'rose%' THEN 'relationships'
  WHEN lower(coalesce(color_key, '')) LIKE 'emerald%' THEN 'health'
  WHEN lower(coalesce(color_key, '')) LIKE 'amber%' THEN 'home'
  WHEN lower(coalesce(color_key, '')) LIKE 'violet%' THEN 'learning'
  WHEN lower(coalesce(color_key, '')) LIKE 'cyan%' THEN 'travel'
  WHEN lower(coalesce(color_key, '')) LIKE 'lime%' THEN 'personal'
  ELSE NULL
END
WHERE category_id IS NULL;
