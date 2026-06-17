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
      'end_date',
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
      end_date TEXT,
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
      'category',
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
      category TEXT NOT NULL DEFAULT 'none',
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

export const dropStatements = [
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
