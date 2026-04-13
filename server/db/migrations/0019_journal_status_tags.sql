-- Journal metadata: add compact JSON columns for status selections and reusable tags.

ALTER TABLE days ADD COLUMN status_selections_json TEXT;
ALTER TABLE days ADD COLUMN tag_ids_json TEXT;
