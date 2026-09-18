UPDATE story_phases
SET start_date_precision = 'month'
WHERE start_date_precision = 'year';

UPDATE story_phases
SET end_date_precision = 'month'
WHERE end_date_precision = 'year';

UPDATE story_events
SET event_date_precision = 'month'
WHERE event_date_precision = 'year';

UPDATE story_ingestion_drafts
SET draft_json = (
  SELECT json_set(
    story_ingestion_drafts.draft_json,
    '$.items',
    json_group_array(json(
      CASE
        WHEN json_extract(item.value, '$.endDate.precision') = 'year' THEN json_set(
          CASE
            WHEN json_extract(item.value, '$.startDate.precision') = 'year' THEN json_set(
              CASE
                WHEN json_extract(item.value, '$.eventDate.precision') = 'year' THEN json_set(
                  item.value,
                  '$.eventDate.value', json_extract(item.value, '$.eventDate.value') || '-01',
                  '$.eventDate.precision', 'month'
                )
                ELSE item.value
              END,
              '$.startDate.value', json_extract(item.value, '$.startDate.value') || '-01',
              '$.startDate.precision', 'month'
            )
            WHEN json_extract(item.value, '$.eventDate.precision') = 'year' THEN json_set(
              item.value,
              '$.eventDate.value', json_extract(item.value, '$.eventDate.value') || '-01',
              '$.eventDate.precision', 'month'
            )
            ELSE item.value
          END,
          '$.endDate.value', json_extract(item.value, '$.endDate.value') || '-12',
          '$.endDate.precision', 'month'
        )
        WHEN json_extract(item.value, '$.startDate.precision') = 'year' THEN json_set(
          CASE
            WHEN json_extract(item.value, '$.eventDate.precision') = 'year' THEN json_set(
              item.value,
              '$.eventDate.value', json_extract(item.value, '$.eventDate.value') || '-01',
              '$.eventDate.precision', 'month'
            )
            ELSE item.value
          END,
          '$.startDate.value', json_extract(item.value, '$.startDate.value') || '-01',
          '$.startDate.precision', 'month'
        )
        WHEN json_extract(item.value, '$.eventDate.precision') = 'year' THEN json_set(
          item.value,
          '$.eventDate.value', json_extract(item.value, '$.eventDate.value') || '-01',
          '$.eventDate.precision', 'month'
        )
        ELSE item.value
      END
    ))
  )
  FROM json_each(story_ingestion_drafts.draft_json, '$.items') AS item
)
WHERE draft_json IS NOT NULL
  AND json_valid(draft_json)
  AND draft_json LIKE '%"precision":"year"%';

CREATE TRIGGER story_phases_precision_insert BEFORE INSERT ON story_phases
WHEN NEW.start_date_precision NOT IN ('day','month')
  OR (NEW.end_date_precision IS NOT NULL AND NEW.end_date_precision NOT IN ('day','month'))
BEGIN
  SELECT RAISE(ABORT, 'story_date_precision_invalid');
END;

CREATE TRIGGER story_phases_precision_update
BEFORE UPDATE OF start_date_precision, end_date_precision ON story_phases
WHEN NEW.start_date_precision NOT IN ('day','month')
  OR (NEW.end_date_precision IS NOT NULL AND NEW.end_date_precision NOT IN ('day','month'))
BEGIN
  SELECT RAISE(ABORT, 'story_date_precision_invalid');
END;

CREATE TRIGGER story_events_precision_insert BEFORE INSERT ON story_events
WHEN NEW.event_date_precision NOT IN ('day','month')
BEGIN
  SELECT RAISE(ABORT, 'story_date_precision_invalid');
END;

CREATE TRIGGER story_events_precision_update
BEFORE UPDATE OF event_date_precision ON story_events
WHEN NEW.event_date_precision NOT IN ('day','month')
BEGIN
  SELECT RAISE(ABORT, 'story_date_precision_invalid');
END;
