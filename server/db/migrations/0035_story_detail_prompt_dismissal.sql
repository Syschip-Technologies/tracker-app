ALTER TABLE story_phases ADD COLUMN detail_prompt_dismissed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE story_events ADD COLUMN detail_prompt_dismissed INTEGER NOT NULL DEFAULT 0;
