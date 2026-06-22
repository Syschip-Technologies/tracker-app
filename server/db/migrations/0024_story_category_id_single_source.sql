UPDATE story_phases
SET category_id = NULL
WHERE category_id IS NOT NULL
  AND trim(category_id) = '';

UPDATE story_events
SET category_id = NULL
WHERE category_id IS NOT NULL
  AND trim(category_id) = '';

UPDATE story_events
SET category = 'none'
WHERE category IS NULL
  OR category != 'none';
