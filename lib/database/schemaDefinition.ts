export const expectedSchema = {
  habits: {
    columns: [
      'id',
      'title',
      'start_date',
      'end_date',
      'completed_at',
      'description',
      'missed_entry_mode',
      'archived_at',
      'sort_order',
      'created_at',
      'updated_at',
      'user_id',
      'current_config_id'
    ],
    createSql: `CREATE TABLE habits (
      id TEXT NOT NULL,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT,
      completed_at TEXT,
	      description TEXT,
	      missed_entry_mode TEXT NOT NULL DEFAULT 'neutral',
	      archived_at TEXT,
	      sort_order INTEGER NOT NULL DEFAULT 0,
	      created_at TEXT NOT NULL,
	      updated_at TEXT NOT NULL,
	      user_id TEXT NOT NULL,
	      current_config_id TEXT,
	      PRIMARY KEY (user_id, id)
	    )`
	  },
  story_phases: {
    columns: [
      'id',
      'user_id',
      'title',
      'start_date',
      'start_date_precision',
      'start_date_approximate',
      'end_date',
      'end_date_precision',
      'end_date_approximate',
      'category_id',
      'color_key',
      'description',
      'sort_order',
      'created_at',
      'updated_at'
    ],
    createSql: `CREATE TABLE story_phases (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      start_date_precision TEXT NOT NULL DEFAULT 'day',
      start_date_approximate INTEGER NOT NULL DEFAULT 0,
      end_date TEXT,
      end_date_precision TEXT,
      end_date_approximate INTEGER NOT NULL DEFAULT 0,
      category_id TEXT,
      color_key TEXT NOT NULL DEFAULT 'violet',
      description TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id)
    )`
  },
  story_events: {
    columns: [
      'id',
      'user_id',
      'title',
      'event_date',
      'event_date_precision',
      'event_date_approximate',
      'category',
      'category_id',
      'color_key',
      'description',
      'phase_id',
      'created_at',
      'updated_at'
    ],
    createSql: `CREATE TABLE story_events (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      event_date TEXT NOT NULL,
      event_date_precision TEXT NOT NULL DEFAULT 'day',
      event_date_approximate INTEGER NOT NULL DEFAULT 0,
      category TEXT NOT NULL DEFAULT 'none',
      category_id TEXT,
      color_key TEXT,
      description TEXT,
      phase_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id, phase_id) REFERENCES story_phases(user_id, id) ON DELETE SET NULL
    )`
  },
  story_event_media: {
    columns: [
      'user_id',
      'event_id',
      'media_id',
      'sort_order',
      'created_at'
    ],
    createSql: `CREATE TABLE story_event_media (
      user_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      media_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, event_id, media_id),
      FOREIGN KEY (user_id, event_id) REFERENCES story_events(user_id, id) ON DELETE CASCADE,
      FOREIGN KEY (user_id, media_id) REFERENCES media(user_id, id) ON DELETE CASCADE
    )`
  },
  story_phase_media: {
    columns: [
      'user_id',
      'phase_id',
      'media_id',
      'sort_order',
      'created_at'
    ],
    createSql: `CREATE TABLE story_phase_media (
      user_id TEXT NOT NULL,
      phase_id TEXT NOT NULL,
      media_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, phase_id, media_id),
      FOREIGN KEY (user_id, phase_id) REFERENCES story_phases(user_id, id) ON DELETE CASCADE,
      FOREIGN KEY (user_id, media_id) REFERENCES media(user_id, id) ON DELETE CASCADE
    )`
  },
  story_event_media_drafts: {
    columns: [
      'user_id',
      'draft_id',
      'media_id',
      'sort_order',
      'created_at'
    ],
    createSql: `CREATE TABLE story_event_media_drafts (
      user_id TEXT NOT NULL,
      draft_id TEXT NOT NULL,
      media_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, draft_id, media_id),
      FOREIGN KEY (user_id, media_id) REFERENCES media(user_id, id) ON DELETE CASCADE
    )`
  },
  story_mutation_versions: {
    columns: ['user_id', 'version'],
    createSql: `CREATE TABLE story_mutation_versions (
      user_id TEXT PRIMARY KEY NOT NULL,
      version INTEGER NOT NULL DEFAULT 0
    )`
  },
  story_ingestion_drafts: {
    columns: ['id', 'user_id', 'request_id', 'state', 'source_kind', 'typed_source', 'draft_json', 'revision', 'processing_attempt_id', 'processing_digest', 'processing_lease_expires_at', 'error_code', 'receipt_json', 'created_at', 'updated_at', 'expires_at', 'receipt_expires_at'],
    createSql: `CREATE TABLE story_ingestion_drafts (
      id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, request_id TEXT NOT NULL,
      state TEXT NOT NULL, source_kind TEXT NOT NULL, typed_source TEXT, draft_json TEXT,
      revision INTEGER NOT NULL DEFAULT 1, processing_attempt_id TEXT, processing_digest TEXT,
      processing_lease_expires_at TEXT, error_code TEXT, receipt_json TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, expires_at TEXT NOT NULL,
      receipt_expires_at TEXT, UNIQUE(user_id, request_id)
    )`
  },
  story_ingestion_attempts: {
    columns: ['attempt_id', 'draft_id', 'user_id', 'usage_day', 'source_kind', 'content_digest', 'draft_revision', 'user_daily_limit', 'global_daily_limit', 'outcome_code', 'created_at', 'completed_at'],
    createSql: `CREATE TABLE story_ingestion_attempts (
      attempt_id TEXT PRIMARY KEY NOT NULL, draft_id TEXT NOT NULL, user_id TEXT NOT NULL,
      usage_day TEXT NOT NULL, source_kind TEXT NOT NULL, content_digest TEXT NOT NULL,
      draft_revision INTEGER NOT NULL, user_daily_limit INTEGER NOT NULL, global_daily_limit INTEGER NOT NULL,
      outcome_code TEXT, created_at TEXT NOT NULL, completed_at TEXT
    )`
  },
  story_commit_guards: {
    columns: ['user_id', 'draft_id', 'expected_story_version', 'expected_preferences', 'expected_draft_revision', 'confirmation_id', 'now_iso'],
    createSql: `CREATE TABLE story_commit_guards (
      user_id TEXT PRIMARY KEY NOT NULL, draft_id TEXT NOT NULL, expected_story_version INTEGER NOT NULL,
      expected_preferences TEXT NOT NULL, expected_draft_revision INTEGER NOT NULL,
      confirmation_id TEXT NOT NULL, now_iso TEXT NOT NULL
    )`
  },
  story_plans: {
    columns: [
      'id',
      'user_id',
      'title',
      'target_date',
      'status',
      'color_key',
      'description',
      'created_at',
      'updated_at'
    ],
    createSql: `CREATE TABLE story_plans (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      target_date TEXT,
      status TEXT NOT NULL DEFAULT 'planned',
      color_key TEXT,
      description TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id)
    )`
  },
  home_resurfacing_daily_cache: {
    columns: [
      'user_id',
      'for_date',
      'source_kind',
      'source_id',
      'candidate_key',
      'lookback_kind',
      'score',
      'payload_json',
      'source_hash',
      'empty',
      'created_at',
      'updated_at'
    ],
    createSql: `CREATE TABLE home_resurfacing_daily_cache (
      user_id TEXT NOT NULL,
      for_date TEXT NOT NULL,
      source_kind TEXT,
      source_id TEXT,
      candidate_key TEXT,
      lookback_kind TEXT,
      score REAL,
      payload_json TEXT,
      source_hash TEXT,
      empty INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, for_date)
    )`
  },
  home_resurfacing_history: {
    columns: [
      'user_id',
      'shown_date',
      'source_kind',
      'source_id',
      'candidate_key',
      'lookback_kind',
      'score',
      'created_at'
    ],
    createSql: `CREATE TABLE home_resurfacing_history (
      user_id TEXT NOT NULL,
      shown_date TEXT NOT NULL,
      source_kind TEXT NOT NULL,
      source_id TEXT NOT NULL,
      candidate_key TEXT NOT NULL,
      lookback_kind TEXT NOT NULL,
      score REAL NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, shown_date)
    )`
  },
  home_resurfacing_seen: {
    columns: [
      'user_id',
      'resurfacing_key',
      'source_kind',
      'source_id',
      'first_seen_date',
      'first_seen_at',
      'last_seen_date',
      'last_seen_at'
    ],
    createSql: `CREATE TABLE home_resurfacing_seen (
      user_id TEXT NOT NULL,
      resurfacing_key TEXT NOT NULL,
      source_kind TEXT NOT NULL,
      source_id TEXT NOT NULL,
      first_seen_date TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      last_seen_date TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      PRIMARY KEY (user_id, resurfacing_key)
    )`
  },
  days: {
    columns: ['date', 'summary', 'journal_entry', 'color', 'status_selections_json', 'tag_ids_json', 'created_at', 'updated_at', 'user_id'],
    createSql: `CREATE TABLE days (
      date TEXT NOT NULL,
      summary TEXT NOT NULL,
      journal_entry TEXT,
      color TEXT NOT NULL,
      status_selections_json TEXT,
      tag_ids_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      user_id TEXT NOT NULL,
      PRIMARY KEY (user_id, date)
    )`
  },
  day_habits: {
    columns: ['day_date', 'habit_id', 'user_id'],
    createSql: `CREATE TABLE day_habits (
      day_date TEXT NOT NULL,
      habit_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      PRIMARY KEY (user_id, day_date, habit_id),
      FOREIGN KEY (user_id, day_date) REFERENCES days(user_id, date) ON DELETE CASCADE,
      FOREIGN KEY (user_id, habit_id) REFERENCES habits(user_id, id) ON DELETE CASCADE
    )`
  },
	  habit_config_versions: {
	    columns: [
	      'id', 'user_id', 'habit_id', 'effective_from', 'tracking_mode', 'direction',
	      'boolean_count', 'boolean_once_per_day', 'boolean_interval', 'boolean_unit',
	      'measurement_category', 'measurement_unit', 'measurement_time_format',
	      'measurement_goal_value', 'measurement_goal_unit', 'measurement_goal_parts',
	      'measurement_every_interval', 'measurement_every_unit', 'measurement_every_count',
	      'measurement_count_label_singular', 'measurement_count_label_plural', 'custom_count_label',
	      'created_at', 'updated_at'
	    ],
	    createSql: `CREATE TABLE habit_config_versions (
	      id TEXT PRIMARY KEY,
	      user_id TEXT NOT NULL,
	      habit_id TEXT NOT NULL,
	      effective_from TEXT NOT NULL,
	      tracking_mode TEXT NOT NULL,
	      direction TEXT NOT NULL DEFAULT 'at-least',
	      boolean_count INTEGER,
	      boolean_once_per_day INTEGER NOT NULL DEFAULT 0,
	      boolean_interval INTEGER,
	      boolean_unit TEXT,
	      measurement_category TEXT,
	      measurement_unit TEXT,
      measurement_time_format TEXT,
      measurement_goal_value REAL,
      measurement_goal_unit TEXT,
      measurement_goal_parts TEXT,
      measurement_every_interval INTEGER,
      measurement_every_unit TEXT,
      measurement_every_count INTEGER,
      measurement_count_label_singular TEXT,
      measurement_count_label_plural TEXT,
      custom_count_label INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id, habit_id) REFERENCES habits(user_id, id) ON DELETE CASCADE
    )`
  },
  habit_entries: {
    columns: ['id', 'user_id', 'habit_id', 'entry_date', 'value_number', 'value_count', 'value_parts', 'note', 'created_at', 'updated_at'],
    createSql: `CREATE TABLE habit_entries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      habit_id TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      value_number REAL,
      value_count INTEGER,
      value_parts TEXT,
      note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id, habit_id) REFERENCES habits(user_id, id) ON DELETE CASCADE
    )`
  }
} as const;

export const expectedTables = Object.keys(expectedSchema) as Array<keyof typeof expectedSchema>;

export const expectedTriggersAndIndexes: string[] = [
  `CREATE UNIQUE INDEX IF NOT EXISTS story_ingestion_drafts_single_active_idx
    ON story_ingestion_drafts(user_id)
    WHERE state IN ('capturing','processing','review','failed')`,
  `CREATE INDEX IF NOT EXISTS idx_story_ingestion_user_state ON story_ingestion_drafts(user_id, state, updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_story_ingestion_expiry ON story_ingestion_drafts(expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_story_ingestion_receipt_expiry ON story_ingestion_drafts(receipt_expires_at) WHERE receipt_expires_at IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_story_ingestion_attempts_user_day ON story_ingestion_attempts(user_id, usage_day)`,
  `CREATE INDEX IF NOT EXISTS idx_story_ingestion_attempts_day ON story_ingestion_attempts(usage_day)`,

  `CREATE TRIGGER IF NOT EXISTS story_phases_version_insert AFTER INSERT ON story_phases BEGIN
    INSERT INTO story_mutation_versions(user_id, version) VALUES (NEW.user_id, 1)
    ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
  END`,
  `CREATE TRIGGER IF NOT EXISTS story_phases_version_update AFTER UPDATE ON story_phases BEGIN
    INSERT INTO story_mutation_versions(user_id, version) VALUES (NEW.user_id, 1)
    ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
  END`,
  `CREATE TRIGGER IF NOT EXISTS story_phases_version_delete AFTER DELETE ON story_phases BEGIN
    INSERT INTO story_mutation_versions(user_id, version) VALUES (OLD.user_id, 1)
    ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
  END`,
  `CREATE TRIGGER IF NOT EXISTS story_events_version_insert AFTER INSERT ON story_events BEGIN
    INSERT INTO story_mutation_versions(user_id, version) VALUES (NEW.user_id, 1)
    ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
  END`,
  `CREATE TRIGGER IF NOT EXISTS story_events_version_update AFTER UPDATE ON story_events BEGIN
    INSERT INTO story_mutation_versions(user_id, version) VALUES (NEW.user_id, 1)
    ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
  END`,
  `CREATE TRIGGER IF NOT EXISTS story_events_version_delete AFTER DELETE ON story_events BEGIN
    INSERT INTO story_mutation_versions(user_id, version) VALUES (OLD.user_id, 1)
    ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
  END`,

  `CREATE TRIGGER IF NOT EXISTS story_phases_overlap_insert BEFORE INSERT ON story_phases
  WHEN EXISTS (
    SELECT 1
    FROM (
      SELECT NEW.start_date AS boundary
      UNION SELECT start_date FROM story_phases WHERE user_id = NEW.user_id
    ) boundaries
    WHERE boundary BETWEEN NEW.start_date AND COALESCE(NEW.end_date, '9999-12-31')
      AND 1 + (
        SELECT COUNT(*) FROM story_phases existing
        WHERE existing.user_id = NEW.user_id
          AND existing.start_date <= boundary
          AND COALESCE(existing.end_date, '9999-12-31') >= boundary
      ) > 3
  )
  BEGIN
    SELECT RAISE(ABORT, 'story_phase_overlap');
  END`,

  `CREATE TRIGGER IF NOT EXISTS story_phases_overlap_update BEFORE UPDATE OF start_date, end_date ON story_phases
  WHEN EXISTS (
    SELECT 1
    FROM (
      SELECT NEW.start_date AS boundary
      UNION SELECT start_date FROM story_phases WHERE user_id = NEW.user_id AND id != NEW.id
    ) boundaries
    WHERE boundary BETWEEN NEW.start_date AND COALESCE(NEW.end_date, '9999-12-31')
      AND 1 + (
        SELECT COUNT(*) FROM story_phases existing
        WHERE existing.user_id = NEW.user_id
          AND existing.id != NEW.id
          AND existing.start_date <= boundary
          AND COALESCE(existing.end_date, '9999-12-31') >= boundary
      ) > 3
  )
  BEGIN
    SELECT RAISE(ABORT, 'story_phase_overlap');
  END`,

  `CREATE TRIGGER IF NOT EXISTS story_phases_dense_boundaries_insert BEFORE INSERT ON story_phases
  WHEN EXISTS (
    SELECT 1 FROM (
      SELECT NEW.start_date AS candidate WHERE NEW.start_date_precision = 'day' AND NEW.start_date_approximate = 0
      UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day' AND NEW.end_date_approximate = 0
    ) candidates
    WHERE (SELECT COUNT(*) FROM (
      SELECT start_date AS boundary FROM story_phases WHERE user_id = NEW.user_id AND start_date_precision = 'day' AND start_date_approximate = 0
      UNION ALL SELECT end_date FROM story_phases WHERE user_id = NEW.user_id AND end_date IS NOT NULL AND end_date_precision = 'day' AND end_date_approximate = 0
      UNION ALL SELECT NEW.start_date WHERE NEW.start_date_precision = 'day' AND NEW.start_date_approximate = 0
      UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day' AND NEW.end_date_approximate = 0
    ) boundaries WHERE abs(julianday(boundary) - julianday(candidates.candidate)) <= 45) > 4
  )
  BEGIN
    SELECT RAISE(ABORT, 'story_phase_dense_boundary');
  END`,

  `CREATE TRIGGER IF NOT EXISTS story_phases_dense_boundaries_update
  BEFORE UPDATE OF start_date, start_date_precision, start_date_approximate, end_date, end_date_precision, end_date_approximate ON story_phases
  WHEN EXISTS (
    SELECT 1 FROM (
      SELECT NEW.start_date AS candidate WHERE NEW.start_date_precision = 'day' AND NEW.start_date_approximate = 0
      UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day' AND NEW.end_date_approximate = 0
    ) candidates
    WHERE (SELECT COUNT(*) FROM (
      SELECT start_date AS boundary FROM story_phases WHERE user_id = NEW.user_id AND id != NEW.id AND start_date_precision = 'day' AND start_date_approximate = 0
      UNION ALL SELECT end_date FROM story_phases WHERE user_id = NEW.user_id AND id != NEW.id AND end_date IS NOT NULL AND end_date_precision = 'day' AND end_date_approximate = 0
      UNION ALL SELECT NEW.start_date WHERE NEW.start_date_precision = 'day' AND NEW.start_date_approximate = 0
      UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day' AND NEW.end_date_approximate = 0
    ) boundaries WHERE abs(julianday(boundary) - julianday(candidates.candidate)) <= 45) > 4
  )
  BEGIN
    SELECT RAISE(ABORT, 'story_phase_dense_boundary');
  END`,

  `CREATE TRIGGER IF NOT EXISTS story_ingestion_attempt_state BEFORE INSERT ON story_ingestion_attempts
  WHEN NOT EXISTS (
      SELECT 1 FROM story_ingestion_drafts
      WHERE id = NEW.draft_id AND user_id = NEW.user_id
        AND state IN ('capturing', 'failed') AND revision = NEW.draft_revision
        AND expires_at > NEW.created_at
    )
  BEGIN
    SELECT RAISE(ABORT, 'story_ingestion_attempt_conflict');
  END`,

  `CREATE TRIGGER IF NOT EXISTS story_ingestion_attempt_quota BEFORE INSERT ON story_ingestion_attempts
  WHEN (SELECT COUNT(*) FROM story_ingestion_attempts WHERE user_id = NEW.user_id AND usage_day = NEW.usage_day) >= NEW.user_daily_limit
    OR (SELECT COUNT(*) FROM story_ingestion_attempts WHERE usage_day = NEW.usage_day) >= NEW.global_daily_limit
  BEGIN
    SELECT RAISE(ABORT, 'story_ingestion_quota');
  END`,

  `CREATE TRIGGER IF NOT EXISTS story_commit_guard_validate BEFORE INSERT ON story_commit_guards
  WHEN COALESCE((SELECT version FROM story_mutation_versions WHERE user_id = NEW.user_id), 0) != NEW.expected_story_version
    OR COALESCE((SELECT prefs FROM user_preferences WHERE user_id = NEW.user_id), '') != NEW.expected_preferences
    OR NOT EXISTS (
      SELECT 1 FROM story_ingestion_drafts
      WHERE id = NEW.draft_id AND user_id = NEW.user_id AND state = 'review'
        AND revision = NEW.expected_draft_revision AND expires_at > NEW.now_iso
    )
  BEGIN
    SELECT RAISE(ABORT, 'story_commit_guard_conflict');
  END`
];

export const dropStatements = [
  'DROP TABLE IF EXISTS story_commit_guards',
  'DROP TABLE IF EXISTS story_ingestion_attempts',
  'DROP TABLE IF EXISTS story_ingestion_drafts',
  'DROP TABLE IF EXISTS story_mutation_versions',
  'DROP TABLE IF EXISTS home_resurfacing_seen',
  'DROP TABLE IF EXISTS home_resurfacing_history',
  'DROP TABLE IF EXISTS home_resurfacing_daily_cache',
  'DROP TABLE IF EXISTS story_plans',
  'DROP TABLE IF EXISTS story_event_media_drafts',
  'DROP TABLE IF EXISTS story_phase_media',
  'DROP TABLE IF EXISTS story_event_media',
  'DROP TABLE IF EXISTS story_events',
  'DROP TABLE IF EXISTS story_phases',
  'DROP TABLE IF EXISTS habit_entries',
  'DROP TABLE IF EXISTS habit_config_versions',
  'DROP TABLE IF EXISTS day_habits',
  'DROP TABLE IF EXISTS days',
  'DROP TABLE IF EXISTS habits'
];
