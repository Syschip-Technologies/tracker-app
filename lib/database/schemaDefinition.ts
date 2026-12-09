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
      'current_config_id',
      'archive_periods_json'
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
	      archive_periods_json TEXT NOT NULL DEFAULT '[]',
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
      'end_date',
      'end_date_precision',
      'category_id',
      'color_key',
      'description',
      'sort_order',
      'created_at',
      'updated_at',
      'revision',
      'detail_prompt_dismissed'
    ],
    createSql: `CREATE TABLE story_phases (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      start_date_precision TEXT NOT NULL DEFAULT 'day' CHECK (start_date_precision IN ('day','month')),
      end_date TEXT,
      end_date_precision TEXT CHECK (end_date_precision IS NULL OR end_date_precision IN ('day','month')),
      category_id TEXT,
      color_key TEXT NOT NULL DEFAULT 'violet',
      description TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
      detail_prompt_dismissed INTEGER NOT NULL DEFAULT 0 CHECK (detail_prompt_dismissed IN (0,1)),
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
      'category',
      'category_id',
      'color_key',
      'description',
      'phase_id',
      'created_at',
      'updated_at',
      'revision',
      'detail_prompt_dismissed'
    ],
    createSql: `CREATE TABLE story_events (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      event_date TEXT NOT NULL,
      event_date_precision TEXT NOT NULL DEFAULT 'day' CHECK (event_date_precision IN ('day','month')),
      category TEXT NOT NULL DEFAULT 'none',
      category_id TEXT,
      color_key TEXT,
      description TEXT,
      phase_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
      detail_prompt_dismissed INTEGER NOT NULL DEFAULT 0 CHECK (detail_prompt_dismissed IN (0,1)),
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id, phase_id) REFERENCES story_phases(user_id, id) ON DELETE SET NULL
    )`
  },
  media: {
    columns: [
      'user_id',
      'id',
      'media_kind',
      'original_pathname',
      'thumb_pathname',
      'original_content_type',
      'thumb_content_type',
      'original_bytes',
      'thumb_bytes',
      'original_width',
      'original_height',
      'thumb_width',
      'thumb_height',
      'duration_ms',
      'poster_time_ms',
      'source',
      'original_filename',
      'created_at',
      'updated_at',
      'display_pathname',
      'original_fidelity',
      'display_content_type',
      'display_bytes',
      'display_width',
      'display_height',
      'original_normalization'
    ],
    createSql: `CREATE TABLE media (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      media_kind TEXT NOT NULL DEFAULT 'image',
      original_pathname TEXT NOT NULL,
      thumb_pathname TEXT NOT NULL,
      original_content_type TEXT NOT NULL,
      thumb_content_type TEXT NOT NULL,
      original_bytes INTEGER,
      thumb_bytes INTEGER,
      original_width INTEGER,
      original_height INTEGER,
      thumb_width INTEGER,
      thumb_height INTEGER,
      duration_ms INTEGER,
      poster_time_ms INTEGER,
      source TEXT NOT NULL,
      original_filename TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      display_pathname TEXT,
      original_fidelity TEXT NOT NULL DEFAULT 'legacy-stored' CHECK (original_fidelity IN ('source-preserved','legacy-stored')),
      display_content_type TEXT,
      display_bytes INTEGER,
      display_width INTEGER,
      display_height INTEGER,
      original_normalization TEXT CHECK (original_normalization IS NULL OR original_normalization = 'mp4-faststart'),
      PRIMARY KEY (user_id, id)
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
  home_resurfacing_suppressions: {
    columns: ['user_id','scope','suppression_key','source_kind','source_id','for_date','created_at'],
    createSql: `CREATE TABLE home_resurfacing_suppressions (
      user_id TEXT NOT NULL, scope TEXT NOT NULL, suppression_key TEXT NOT NULL,
      source_kind TEXT, source_id TEXT, for_date TEXT NOT NULL, created_at TEXT NOT NULL,
      PRIMARY KEY (user_id,scope,suppression_key)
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
  day_media: {
    columns: [
      'user_id',
      'day_date',
      'media_id',
      'sort_order',
      'created_at'
    ],
    createSql: `CREATE TABLE day_media (
      user_id TEXT NOT NULL,
      day_date TEXT NOT NULL,
      media_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, day_date, media_id),
      FOREIGN KEY (user_id, day_date) REFERENCES days(user_id, date) ON DELETE CASCADE,
      FOREIGN KEY (user_id, media_id) REFERENCES media(user_id, id) ON DELETE CASCADE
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
  },
  // max_account_schedules / max_habit_schedules: inert legacy columns kept for workers deployed
  // before 0055 (reminders are not a plan limit); unused and dropped by a later migration.
  billing_plan_limits: {
    columns: ['plan', 'policy_version', 'max_active_habits', 'max_story_items', 'max_storage_bytes', 'created_at', 'updated_at', 'max_account_schedules', 'max_habit_schedules'],
    createSql: `CREATE TABLE billing_plan_limits (
      plan TEXT PRIMARY KEY NOT NULL,
      policy_version INTEGER NOT NULL,
      max_active_habits INTEGER NOT NULL,
      max_story_items INTEGER NOT NULL,
      max_storage_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      max_account_schedules INTEGER,
      max_habit_schedules INTEGER
    )`
  },
  billing_runtime_state: {
    columns: ['id', 'environment', 'policy_version', 'quota_enforcement_enabled', 'reminder_dispatch_enabled', 'updated_at'],
    createSql: `CREATE TABLE billing_runtime_state (
      id INTEGER PRIMARY KEY NOT NULL,
      environment TEXT NOT NULL,
      policy_version INTEGER NOT NULL,
      quota_enforcement_enabled INTEGER NOT NULL DEFAULT 0,
      reminder_dispatch_enabled INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    )`
  },
  billing_customers: {
    columns: ['user_id', 'environment', 'app_user_id', 'account_created_at', 'created_at', 'updated_at'],
    createSql: `CREATE TABLE billing_customers (
      user_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      app_user_id TEXT NOT NULL,
      account_created_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (environment, user_id)
    )`
  },
  billing_entitlements: {
    columns: [
      'user_id', 'environment', 'is_pro', 'plan', 'cadence', 'source', 'status', 'product_id', 'subscriptions_json',
      'trial_starts_at', 'trial_ends_at', 'trial_ever_started_at', 'trial_converted_at', 'current_period_starts_at',
      'current_period_ends_at', 'grace_ends_at', 'billing_issue_at', 'last_billing_issue_at',
      'last_billing_recovery_at', 'last_renewal_event_at', 'cancel_at_period_end',
      'pending_sync', 'last_event_at', 'last_verified_at', 'verified_project_id',
      'refresh_generation', 'refresh_lease_token', 'refresh_lease_expires_at', 'last_client_refresh_at', 'created_at', 'updated_at'
    ],
    createSql: `CREATE TABLE billing_entitlements (
      user_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      is_pro INTEGER NOT NULL DEFAULT 0,
      plan TEXT NOT NULL DEFAULT 'free',
      cadence TEXT,
      source TEXT CHECK (source IS NULL OR source IN ('paddle', 'apple', 'google', 'multiple')),
      status TEXT NOT NULL,
      product_id TEXT,
      subscriptions_json TEXT NOT NULL DEFAULT '[]',
      trial_starts_at TEXT,
      trial_ends_at TEXT,
      trial_ever_started_at TEXT,
      trial_converted_at TEXT,
      current_period_starts_at TEXT,
      current_period_ends_at TEXT,
      grace_ends_at TEXT,
      billing_issue_at TEXT,
      last_billing_issue_at TEXT,
      last_billing_recovery_at TEXT,
      last_renewal_event_at TEXT,
      cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
      pending_sync INTEGER NOT NULL DEFAULT 0,
      last_event_at TEXT,
      last_verified_at TEXT NOT NULL,
      verified_project_id TEXT NOT NULL,
      refresh_generation INTEGER NOT NULL DEFAULT 0,
      refresh_lease_token TEXT,
      refresh_lease_expires_at TEXT,
      last_client_refresh_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (environment, user_id)
    )`
  },
  billing_access_projection: {
    columns: ['user_id', 'environment', 'plan', 'valid_until', 'entitlement_generation', 'policy_version', 'media_accounting_state', 'updated_at'],
    createSql: `CREATE TABLE billing_access_projection (
      user_id TEXT PRIMARY KEY NOT NULL,
      environment TEXT NOT NULL,
      plan TEXT NOT NULL,
      valid_until TEXT,
      entitlement_generation INTEGER NOT NULL DEFAULT 0,
      policy_version INTEGER NOT NULL,
      media_accounting_state TEXT NOT NULL DEFAULT 'pending',
      updated_at TEXT NOT NULL
    )`
  },
  billing_webhook_inbox: {
    columns: [
      'id', 'provider', 'project_id', 'environment', 'event_id', 'event_type', 'event_timestamp_at',
      'app_user_id', 'related_app_user_ids', 'user_id', 'product_id', 'metadata_json', 'status',
      'attempts', 'next_attempt_at', 'lease_token', 'lease_expires_at', 'processed_at',
      'diagnostic_code', 'created_at', 'updated_at'
    ],
    createSql: `CREATE TABLE billing_webhook_inbox (
      id TEXT PRIMARY KEY NOT NULL,
      provider TEXT NOT NULL,
      project_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      event_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      event_timestamp_at TEXT NOT NULL,
      app_user_id TEXT,
      related_app_user_ids TEXT NOT NULL DEFAULT '[]',
      user_id TEXT,
      product_id TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TEXT,
      lease_token TEXT,
      lease_expires_at TEXT,
      processed_at TEXT,
      diagnostic_code TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  billing_acquisition_offers: {
    columns: [
      'user_id', 'environment', 'account_created_at', 'first_qualifying_action_at', 'eligible_at', 'claimed_at', 'shown_at', 'dismissed_at',
      'converted_at', 'last_contextual_touch_at', 'last_contextual_resource',
      'created_at', 'updated_at'
    ],
    createSql: `CREATE TABLE billing_acquisition_offers (
      user_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      account_created_at TEXT,
      first_qualifying_action_at TEXT,
      eligible_at TEXT,
      claimed_at TEXT,
      shown_at TEXT,
      dismissed_at TEXT,
      converted_at TEXT,
      last_contextual_touch_at TEXT,
      last_contextual_resource TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (environment, user_id)
    )`
  },
  billing_sandbox_approvals: {
    columns: ['environment', 'user_id', 'reason', 'note', 'approved_at'],
    createSql: `CREATE TABLE billing_sandbox_approvals (
      environment TEXT NOT NULL,
      user_id TEXT NOT NULL,
      reason TEXT NOT NULL CHECK (reason IN ('review', 'owner', 'beta')),
      note TEXT,
      approved_at TEXT NOT NULL,
      PRIMARY KEY (environment, user_id)
    )`
  },
  // Consent-free public funnel totals (0061; lib/domain/publicFunnel.ts). No account identifiers.
  public_funnel_counts: {
    columns: ['day', 'kind', 'entry_page', 'entry_version', 'source', 'medium', 'campaign', 'cta_page', 'cta_placement', 'count'],
    createSql: `CREATE TABLE public_funnel_counts (
      day TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('entry', 'signup')),
      entry_page TEXT NOT NULL,
      entry_version TEXT NOT NULL,
      source TEXT NOT NULL,
      medium TEXT NOT NULL,
      campaign TEXT NOT NULL,
      cta_page TEXT NOT NULL,
      cta_placement TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
      PRIMARY KEY (day, kind, entry_page, entry_version, source, medium, campaign, cta_page, cta_placement)
    )`
  },
  // One counted-once marker per account for the public signup total; no attribution. Deleted with the account.
  public_signup_receipts: {
    columns: ['user_id', 'counted_on'],
    createSql: `CREATE TABLE public_signup_receipts (
      user_id TEXT PRIMARY KEY NOT NULL,
      counted_on TEXT NOT NULL
    )`
  },
  // T0051: the account's one free trial per billing environment. Dates are written once; a verified paid
  // purchase only ever ends a running trial early (ends_at moves to the purchase commit, never later).
  // Reminder/ended stamps make the scheduled notices idempotent. Deleted with the account.
  account_trials: {
    columns: ['user_id', 'environment', 'starts_at', 'ends_at', 'source', 'reminder_sent_at', 'ended_recorded_at', 'created_at'],
    createSql: `CREATE TABLE account_trials (
      user_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL CHECK (ends_at > starts_at),
      source TEXT NOT NULL CHECK (source IN ('signup', 'release')),
      reminder_sent_at TEXT,
      ended_recorded_at TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, environment)
    )`
  },
  billing_analytics_outbox: {
    columns: ['id', 'user_id', 'environment', 'event_name', 'dedupe_key', 'properties_json', 'status', 'attempts', 'next_attempt_at', 'lease_token', 'lease_expires_at', 'delivered_at', 'diagnostic_code', 'occurred_at', 'created_at', 'updated_at'],
    createSql: `CREATE TABLE billing_analytics_outbox (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      event_name TEXT NOT NULL,
      dedupe_key TEXT NOT NULL,
      properties_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','delivered','failed','suppressed','discarded')),
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TEXT,
      lease_token TEXT,
      lease_expires_at TEXT,
      delivered_at TEXT,
      diagnostic_code TEXT,
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  media_storage_objects: {
    columns: [
      'id', 'user_id', 'pathname', 'media_id', 'role', 'byte_size',
      'status', 'reservation_id', 'delete_attempts', 'last_error_code', 'created_at', 'updated_at', 'unattached_expires_at'
    ],
    createSql: `CREATE TABLE media_storage_objects (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      pathname TEXT NOT NULL,
      media_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'original' CHECK (role IN ('original','display','preview')),
      byte_size INTEGER CHECK (byte_size IS NULL OR byte_size >= 0),
      status TEXT NOT NULL CHECK (status IN ('stored','pending_delete','cleanup_pending')),
      reservation_id TEXT,
      delete_attempts INTEGER NOT NULL DEFAULT 0,
      last_error_code TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      unattached_expires_at TEXT
    )`
  },
  media_upload_reservations: {
    columns: [
      'id', 'user_id', 'batch_id', 'media_id', 'pathname', 'expected_bytes', 'accepted_bytes',
      'allowed_pathnames', 'status', 'upload_id', 'content_type', 'parts_json', 'lease_expires_at', 'absolute_expires_at',
      'last_activity_at', 'revision', 'created_at', 'updated_at'
    ],
    createSql: `CREATE TABLE media_upload_reservations (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      batch_id TEXT,
      media_id TEXT NOT NULL,
      pathname TEXT NOT NULL,
      expected_bytes INTEGER NOT NULL,
      accepted_bytes INTEGER NOT NULL DEFAULT 0,
      allowed_pathnames TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      upload_id TEXT,
      content_type TEXT,
      parts_json TEXT NOT NULL DEFAULT '{}',
      lease_expires_at TEXT NOT NULL,
      absolute_expires_at TEXT NOT NULL,
      last_activity_at TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  reminder_account_settings: {
    columns: ['user_id', 'delivery_opt_in', 'timezone', 'legacy_migrated_at', 'created_at', 'updated_at', 'reactivation_enabled', 'contextual_offer_state', 'photo_previews_enabled', 'notification_defaults_version', 'timezone_source'],
    createSql: `CREATE TABLE reminder_account_settings (
      user_id TEXT PRIMARY KEY NOT NULL,
      delivery_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (delivery_opt_in IN (0,1)),
      timezone TEXT NOT NULL,
      legacy_migrated_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      reactivation_enabled INTEGER NOT NULL DEFAULT 0 CHECK (reactivation_enabled IN (0,1)),
      contextual_offer_state TEXT NOT NULL DEFAULT 'unseen' CHECK (contextual_offer_state IN ('unseen','available','shown','dismissed')),
      photo_previews_enabled INTEGER NOT NULL DEFAULT 0 CHECK (photo_previews_enabled IN (0,1)),
      notification_defaults_version INTEGER NOT NULL DEFAULT 0 CHECK (notification_defaults_version IN (0,1)),
      timezone_source TEXT NOT NULL DEFAULT 'device' CHECK (timezone_source IN ('device','user'))
    )`
  },
  reminder_schedules: {
    columns: [
      'id', 'user_id', 'kind', 'habit_id', 'title', 'destination', 'time',
      'days_of_week', 'timezone', 'enabled', 'paused_due_to_downgrade',
      'revision', 'next_due_utc', 'last_delivered_at', 'created_at', 'updated_at', 'habit_reminder_mode'
    ],
    createSql: `CREATE TABLE reminder_schedules (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('checkin','custom','habit','resurfacing')),
      habit_id TEXT,
      title TEXT,
      destination TEXT NOT NULL DEFAULT 'home' CHECK (destination IN ('home','journal','habits','story')),
      time TEXT NOT NULL,
      days_of_week TEXT NOT NULL,
      timezone TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
      paused_due_to_downgrade INTEGER NOT NULL DEFAULT 0 CHECK (paused_due_to_downgrade IN (0,1)),
      revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
      next_due_utc TEXT NOT NULL,
      last_delivered_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      habit_reminder_mode TEXT NOT NULL DEFAULT 'selected_days'
        CHECK (habit_reminder_mode IN ('selected_days','when_due') AND (kind='habit' OR habit_reminder_mode='selected_days'))
    )`
  },
  billing_web_subscriptions: {
    columns: ['id', 'user_id', 'environment', 'provider', 'provider_ref', 'app_user_id', 'customer_email', 'cadence', 'currency', 'amount_minor', 'catalog_version', 'state', 'auto_renew', 'mandate_status', 'checkout_expires_at', 'first_charge_at', 'paid_through_at', 'grace_ends_at', 'retries_in_cycle', 'last_retry_at', 'cancel_requested_at', 'rc_customer_cleanup', 'rc_status', 'rc_gives_access', 'rc_auto_renew', 'rc_period_starts_at', 'rc_period_ends_at', 'rc_updated_at', 'revision', 'next_sync_at', 'sync_lease_token', 'sync_lease_expires_at', 'billing_country', 'billing_state', 'ip_country', 'instrument_country', 'created_at', 'updated_at'],
    createSql: `CREATE TABLE billing_web_subscriptions (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_ref TEXT,
      app_user_id TEXT NOT NULL,
      customer_email TEXT,
      cadence TEXT NOT NULL CHECK (cadence IN ('monthly','annual')),
      currency TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      catalog_version INTEGER NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('checkout','active','grace','on_hold','expired','abandoned')),
      auto_renew INTEGER NOT NULL DEFAULT 1,
      mandate_status TEXT,
      checkout_expires_at TEXT,
      first_charge_at TEXT,
      paid_through_at TEXT,
      grace_ends_at TEXT,
      retries_in_cycle INTEGER NOT NULL DEFAULT 0,
      last_retry_at TEXT,
      cancel_requested_at TEXT,
      rc_customer_cleanup INTEGER NOT NULL DEFAULT 0,
      rc_status TEXT,
      rc_gives_access INTEGER,
      rc_auto_renew INTEGER,
      rc_period_starts_at TEXT,
      rc_period_ends_at TEXT,
      rc_updated_at TEXT,
      revision INTEGER NOT NULL DEFAULT 0,
      next_sync_at TEXT,
      sync_lease_token TEXT,
      sync_lease_expires_at TEXT,
      billing_country TEXT,
      billing_state TEXT,
      ip_country TEXT,
      instrument_country TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  billing_web_payments: {
    columns: ['id', 'subscription_id', 'user_id', 'environment', 'provider', 'provider_payment_id', 'provider_reference', 'kind', 'status', 'amount_minor', 'currency', 'processed_at', 'schedule_at', 'covers_from', 'covers_until', 'rc_posted', 'created_at', 'updated_at'],
    createSql: `CREATE TABLE billing_web_payments (
      id TEXT PRIMARY KEY NOT NULL,
      subscription_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_payment_id TEXT NOT NULL,
      provider_reference TEXT,
      kind TEXT NOT NULL CHECK (kind IN ('auth','charge','refund','chargeback')),
      status TEXT NOT NULL CHECK (status IN ('pending','success','failed','cancelled')),
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      processed_at TEXT,
      schedule_at TEXT,
      covers_from TEXT,
      covers_until TEXT,
      rc_posted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  billing_rc_outbox: {
    columns: ['id', 'subscription_id', 'environment', 'sequence', 'priority', 'kind', 'payload_json', 'status', 'attempts', 'next_attempt_at', 'lease_token', 'lease_expires_at', 'diagnostic_code', 'sent_at', 'created_at', 'updated_at'],
    createSql: `CREATE TABLE billing_rc_outbox (
      id TEXT PRIMARY KEY NOT NULL,
      subscription_id TEXT NOT NULL,
      environment TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      priority INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','blocked')),
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TEXT,
      lease_token TEXT,
      lease_expires_at TEXT,
      diagnostic_code TEXT,
      sent_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  email_outbox: {
    columns: [
      'id', 'user_id', 'category', 'template', 'idempotency_key', 'to_email', 'data_json', 'status', 'attempts',
      'next_attempt_at', 'lease_token', 'lease_expires_at', 'provider_message_id', 'diagnostic_code', 'sent_at',
      'created_at', 'updated_at'
    ],
    createSql: `CREATE TABLE email_outbox (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('billing','account')),
      template TEXT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      to_email TEXT NOT NULL,
      data_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','discarded')),
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TEXT,
      lease_token TEXT,
      lease_expires_at TEXT,
      provider_message_id TEXT,
      diagnostic_code TEXT,
      sent_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  apple_sign_in_credentials: {
    columns: ['user_id', 'client_id', 'apple_sub', 'refresh_token', 'created_at', 'updated_at'],
    createSql: `CREATE TABLE apple_sign_in_credentials (
      user_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      apple_sub TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, client_id)
    )`
  },
  reminder_delivery_outbox: {
    columns: [
      'id', 'occurrence_key', 'schedule_id', 'schedule_revision', 'user_id', 'kind', 'local_day',
      'resurfacing_key', 'category_ref', 'activity_generation', 'due_utc', 'expires_at', 'target_device_id', 'status', 'attempts', 'next_attempt_at',
      'lease_token', 'lease_expires_at', 'diagnostic_code', 'payload', 'submitted_at', 'delivered_at',
      'received_at', 'opened_at', 'created_at', 'updated_at'
    ],
    createSql: `CREATE TABLE reminder_delivery_outbox (
      id TEXT PRIMARY KEY NOT NULL,
      occurrence_key TEXT NOT NULL UNIQUE,
      schedule_id TEXT,
      schedule_revision INTEGER,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('checkin','custom','habit','resurfacing','reactivation')),
      local_day TEXT NOT NULL,
      resurfacing_key TEXT,
      category_ref TEXT,
      activity_generation INTEGER,
      due_utc TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      target_device_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','accepted','delivered','failed','unknown','suppressed')),
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TEXT,
      lease_token TEXT,
      lease_expires_at TEXT,
      diagnostic_code TEXT,
      payload TEXT NOT NULL,
      submitted_at TEXT,
      delivered_at TEXT,
      received_at TEXT,
      opened_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((kind='reactivation' AND schedule_id IS NULL AND schedule_revision IS NULL AND category_ref='reactivation' AND activity_generation IS NOT NULL)
        OR (kind!='reactivation' AND schedule_id IS NOT NULL AND schedule_revision IS NOT NULL AND category_ref IS NULL AND activity_generation IS NULL))
    )`
  },
  retention_activity_state: {
    columns: ['user_id','last_foreground_at','last_today_foreground_at','last_action_at','baseline_at','cycle_generation','completed_stage','next_due_utc','created_at','updated_at','first_native_seen_at','day_zero_handled_at','policy_version'],
    createSql: `CREATE TABLE retention_activity_state (
      user_id TEXT PRIMARY KEY NOT NULL, last_foreground_at TEXT, last_today_foreground_at TEXT, last_action_at TEXT,
      baseline_at TEXT NOT NULL, cycle_generation INTEGER NOT NULL DEFAULT 1 CHECK (cycle_generation > 0),
      completed_stage INTEGER NOT NULL DEFAULT 0 CHECK (completed_stage IN (0,1,3,5,7,14,30)), next_due_utc TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      first_native_seen_at TEXT, day_zero_handled_at TEXT,
      policy_version INTEGER NOT NULL DEFAULT 1 CHECK (policy_version IN (0,1))
    )`
  },
  retention_activity_intents: {
    columns: ['id','user_id','action_kind','foreground','today_surface','occurred_at','attempts','next_attempt_at','lease_token','lease_expires_at','created_at','updated_at'],
    createSql: `CREATE TABLE retention_activity_intents (
      id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL,
      action_kind TEXT CHECK (action_kind IS NULL OR action_kind IN ('journal','habit','story','media')),
      foreground INTEGER NOT NULL DEFAULT 0 CHECK (foreground IN (0,1)),
      today_surface INTEGER NOT NULL DEFAULT 0 CHECK (today_surface IN (0,1)),
      occurred_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      next_attempt_at TEXT NOT NULL, lease_token TEXT, lease_expires_at TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      CHECK (action_kind IS NOT NULL OR foreground=1),
      CHECK (today_surface=0 OR foreground=1)
    )`
  },
  retention_source_exposures: {
    columns: ['user_id','source_identity','surface','exposed_on','exposed_at'],
    createSql: `CREATE TABLE retention_source_exposures (
      user_id TEXT NOT NULL, source_identity TEXT NOT NULL,
      surface TEXT NOT NULL CHECK (surface IN ('home','notification')),
      exposed_on TEXT NOT NULL, exposed_at TEXT NOT NULL, PRIMARY KEY (user_id,source_identity,surface)
    )`
  },
  account_runtime_state: {
    columns: ['id','export_requests_enabled','deletion_acceptance_enabled','updated_at'],
    createSql: `CREATE TABLE account_runtime_state (
      id INTEGER PRIMARY KEY NOT NULL CHECK (id=1),
      export_requests_enabled INTEGER NOT NULL DEFAULT 0 CHECK (export_requests_enabled IN (0,1)),
      deletion_acceptance_enabled INTEGER NOT NULL DEFAULT 0 CHECK (deletion_acceptance_enabled IN (0,1)),
      updated_at TEXT NOT NULL
    )`
  },
  account_lifecycle: {
    columns: ['user_id','state','content_revision','deletion_job_id','deletion_accepted_at','created_at','updated_at'],
    createSql: `CREATE TABLE account_lifecycle (
      user_id TEXT PRIMARY KEY NOT NULL,
      state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','deleting')),
      content_revision INTEGER NOT NULL DEFAULT 0 CHECK (content_revision >= 0),
      deletion_job_id TEXT,
      deletion_accepted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  analytics_consent: {
    columns: ['user_id','state','revision','decided_at','deferral_count','source','created_at','updated_at'],
    createSql: `CREATE TABLE analytics_consent (
      user_id TEXT PRIMARY KEY NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('unknown','allowed','denied')),
      revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
      decided_at TEXT,
      deferral_count INTEGER NOT NULL DEFAULT 0
        CHECK (deferral_count BETWEEN 0 AND 3 AND (state != 'unknown' OR deferral_count < 3)),
      source TEXT NOT NULL CHECK (source IN ('account','anonymous')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  account_analytics_measurement: {
    columns: ['user_id','consent_revision','observed_from_at','verified_signup_at','cohort_eligible','signup_emitted_at','story_threshold_at','qualifying_action_at','story_viewed_at','activated_at','acquisition_source','acquisition_medium','acquisition_campaign','created_at','updated_at'],
    createSql: `CREATE TABLE account_analytics_measurement (
      user_id TEXT PRIMARY KEY NOT NULL,
      consent_revision INTEGER NOT NULL CHECK (consent_revision >= 1),
      observed_from_at TEXT NOT NULL,
      verified_signup_at TEXT,
      cohort_eligible INTEGER NOT NULL DEFAULT 0 CHECK (cohort_eligible IN (0,1)),
      signup_emitted_at TEXT, story_threshold_at TEXT, qualifying_action_at TEXT, story_viewed_at TEXT, activated_at TEXT,
      acquisition_source TEXT, acquisition_medium TEXT, acquisition_campaign TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`
  },
  analytics_erasure_handoffs: {
    columns: ['user_id','requested_at','due_at','status','completed_at','updated_at'],
    createSql: `CREATE TABLE analytics_erasure_handoffs (
      user_id TEXT PRIMARY KEY NOT NULL, requested_at TEXT NOT NULL, due_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','complete','failed')),
      completed_at TEXT, updated_at TEXT NOT NULL
    )`
  },
  account_export_jobs: {
    columns: ['id','user_id','request_key','state','phase','generation','capture_attempts','snapshot_revision','snapshot_at','snapshot_cursor_json','generated_at','ready_at','expires_at','archive_pathname','multipart_upload_id','multipart_part_size','archive_bytes','progress_entries','progress_bytes','total_entries','total_bytes','lease_token','lease_expires_at','attempts','next_attempt_at','error_code','created_at','updated_at'],
    createSql: `CREATE TABLE account_export_jobs (
      id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, request_key TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','preparing','ready','failed','expired','cleanup')),
      phase TEXT NOT NULL DEFAULT 'snapshot' CHECK (phase IN ('snapshot','archive','finalize','cleanup')),
      generation INTEGER NOT NULL DEFAULT 1, capture_attempts INTEGER NOT NULL DEFAULT 0,
      snapshot_revision INTEGER, snapshot_at TEXT, snapshot_cursor_json TEXT, generated_at TEXT NOT NULL, ready_at TEXT,
      expires_at TEXT, archive_pathname TEXT, multipart_upload_id TEXT, multipart_part_size INTEGER, archive_bytes INTEGER,
      progress_entries INTEGER NOT NULL DEFAULT 0, progress_bytes INTEGER NOT NULL DEFAULT 0,
      total_entries INTEGER, total_bytes INTEGER, lease_token TEXT, lease_expires_at TEXT,
      attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at TEXT, error_code TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`
  },
  account_export_artifacts: {
      columns: ['job_id','generation','artifact_key','document_path','sequence','pathname','byte_size','crc32','entry_index','zip_path','local_offset','created_at'],
    createSql: `CREATE TABLE account_export_artifacts (
      job_id TEXT NOT NULL, generation INTEGER NOT NULL, artifact_key TEXT NOT NULL,
      document_path TEXT NOT NULL, sequence INTEGER NOT NULL CHECK (sequence >= 0),
      pathname TEXT NOT NULL, byte_size INTEGER NOT NULL CHECK (byte_size >= 0), crc32 INTEGER, entry_index INTEGER,
      zip_path TEXT, local_offset INTEGER, created_at TEXT NOT NULL,
      PRIMARY KEY (job_id,generation,artifact_key)
    )`
  },
  account_export_parts: {
    columns: ['job_id','generation','part_number','etag','byte_size','created_at'],
    createSql: `CREATE TABLE account_export_parts (
      job_id TEXT NOT NULL, generation INTEGER NOT NULL, part_number INTEGER NOT NULL,
      etag TEXT NOT NULL, byte_size INTEGER NOT NULL CHECK (byte_size > 0), created_at TEXT NOT NULL,
      PRIMARY KEY (job_id,generation,part_number)
    )`
  },
  account_export_media_pins: {
      columns: ['job_id','generation','user_id','media_id','pathname','byte_size','crc32','crc_state','crc_offset','entry_index','zip_path','local_offset','expires_at','created_at'],
    createSql: `CREATE TABLE account_export_media_pins (
      job_id TEXT NOT NULL, generation INTEGER NOT NULL, user_id TEXT NOT NULL,
      media_id TEXT NOT NULL, pathname TEXT NOT NULL, byte_size INTEGER NOT NULL CHECK (byte_size >= 0), crc32 INTEGER,
      crc_state INTEGER NOT NULL DEFAULT 4294967295, crc_offset INTEGER NOT NULL DEFAULT 0 CHECK (crc_offset >= 0),
      entry_index INTEGER, zip_path TEXT, local_offset INTEGER,
      expires_at TEXT NOT NULL, created_at TEXT NOT NULL,
      PRIMARY KEY (job_id,generation,pathname)
    )`
  },
  account_export_generations: {
    columns: ['job_id','generation','snapshot_sealed_at','plan_cursor_json','progress_at','scratch_expires_at','entry_count','central_offset','central_size','created_at'],
    createSql: `CREATE TABLE account_export_generations (
      job_id TEXT NOT NULL REFERENCES account_export_jobs(id) ON DELETE CASCADE, generation INTEGER NOT NULL, snapshot_sealed_at TEXT, plan_cursor_json TEXT,
      progress_at TEXT NOT NULL, scratch_expires_at TEXT NOT NULL,
      entry_count INTEGER CHECK (entry_count IS NULL OR entry_count >= 0),
      central_offset INTEGER CHECK (central_offset IS NULL OR central_offset >= 0),
      central_size INTEGER CHECK (central_size IS NULL OR central_size >= 0), created_at TEXT NOT NULL,
      PRIMARY KEY (job_id,generation)
    )`
  },
  account_export_entries: {
    columns: ['job_id','generation','entry_index','path','byte_size','crc32','local_offset','central_offset','source_kind','source_ref','created_at'],
    createSql: `CREATE TABLE account_export_entries (
      job_id TEXT NOT NULL, generation INTEGER NOT NULL,
      entry_index INTEGER NOT NULL CHECK (entry_index >= 0),
      path TEXT NOT NULL, byte_size INTEGER NOT NULL CHECK (byte_size >= 0), crc32 INTEGER NOT NULL,
      local_offset INTEGER NOT NULL CHECK (local_offset >= 0),
      central_offset INTEGER NOT NULL CHECK (central_offset >= 0),
      source_kind TEXT NOT NULL CHECK (source_kind IN ('artifact','media')),
      source_ref TEXT NOT NULL, created_at TEXT NOT NULL,
      PRIMARY KEY (job_id,generation,entry_index),
      FOREIGN KEY (job_id,generation) REFERENCES account_export_generations(job_id,generation) ON DELETE CASCADE
    )`
  },
  account_storage_producers: {
    columns: ['id','user_id','pathname','operation','upload_id','state','started_at','deadline_at'],
    createSql: `CREATE TABLE account_storage_producers (
      id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, pathname TEXT NOT NULL,
      operation TEXT NOT NULL CHECK (operation IN ('put','create','part','complete')),
      upload_id TEXT, state TEXT NOT NULL CHECK (state IN ('pending','uncertain','multipart')),
      started_at TEXT NOT NULL, deadline_at TEXT NOT NULL
    )`
  },
  account_deletion_challenges: {
    columns: ['id','user_id','session_digest','email_digest','state','verify_attempts','proof_digest','proof_expires_at','expires_at','created_at','updated_at'],
    createSql: `CREATE TABLE account_deletion_challenges (
      id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, session_digest TEXT NOT NULL,
      email_digest TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','verified','consumed','expired')),
      verify_attempts INTEGER NOT NULL DEFAULT 0, proof_digest TEXT, proof_expires_at TEXT,
      expires_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`
  },
  account_deletion_jobs: {
    columns: ['id','user_id','request_key','state','phase','auth_user_deleted','revenuecat_deleted','storage_cursor','storage_sweep','late_storage_sweep','lease_token','lease_expires_at','attempts','next_attempt_at','error_code','provider_refs_json','accepted_at','completed_at','retire_at','created_at','updated_at'],
    createSql: `CREATE TABLE account_deletion_jobs (
      id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL UNIQUE, request_key TEXT NOT NULL UNIQUE,
      state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','processing','retrying','needs_attention','complete')),
      phase TEXT NOT NULL DEFAULT 'revoke' CHECK (phase IN ('revoke','storage','database','providers','verify','complete')),
      auth_user_deleted INTEGER NOT NULL DEFAULT 0 CHECK (auth_user_deleted IN (0,1)),
      revenuecat_deleted INTEGER NOT NULL DEFAULT 0 CHECK (revenuecat_deleted IN (0,1)),
      storage_cursor TEXT, storage_sweep INTEGER NOT NULL DEFAULT 0,
      late_storage_sweep INTEGER NOT NULL DEFAULT 0 CHECK (late_storage_sweep IN (0,1)), lease_token TEXT,
      lease_expires_at TEXT, attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at TEXT,
      error_code TEXT, provider_refs_json TEXT NOT NULL DEFAULT '[]', accepted_at TEXT NOT NULL, completed_at TEXT, retire_at TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`
  },
  push_device_tokens: {
    columns: [
      'user_id', 'device_id', 'fcm_token', 'platform', 'provider',
      'app_version', 'enabled', 'created_at', 'updated_at',
      'last_seen_at', 'revoked_at', 'routing_version', 'notification_media_version'
    ],
    createSql: `CREATE TABLE push_device_tokens (
      user_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      fcm_token TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'unknown',
      provider TEXT NOT NULL DEFAULT 'fcm',
      app_version TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      revoked_at TEXT,
      routing_version INTEGER NOT NULL DEFAULT 1 CHECK (routing_version BETWEEN 1 AND 10),
      notification_media_version INTEGER NOT NULL DEFAULT 0 CHECK (notification_media_version IN (0,1)),
      PRIMARY KEY (user_id, device_id)
    )`
  }
} as const;

export const expectedTables = Object.keys(expectedSchema) as Array<keyof typeof expectedSchema>;

const accountRevisionTables = [
  'days', 'day_habits', 'day_media', 'habits', 'habit_config_versions', 'habit_entries',
  'story_phases', 'story_events', 'story_plans', 'story_event_media', 'story_phase_media',
  'user_preferences', 'reminder_account_settings', 'media'
] as const;

const accountRevisionTriggers = accountRevisionTables.flatMap((table) => [
  `CREATE TRIGGER IF NOT EXISTS ${table}_account_active_insert BEFORE INSERT ON ${table}
   WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS ${table}_account_active_update BEFORE UPDATE ON ${table}
   WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS ${table}_account_revision_insert AFTER INSERT ON ${table}
   BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END`,
  `CREATE TRIGGER IF NOT EXISTS ${table}_account_revision_update AFTER UPDATE ON ${table}
   BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END`,
  `CREATE TRIGGER IF NOT EXISTS ${table}_account_revision_delete AFTER DELETE ON ${table}
   BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END`
]);

const accountProducerInsertGuardTables = [
  'billing_customers', 'billing_entitlements', 'billing_access_projection', 'billing_acquisition_offers',
  'reminder_delivery_outbox', 'story_ingestion_drafts', 'story_ingestion_attempts',
  'story_event_media_drafts', 'story_mutation_versions', 'story_commit_guards',
  'home_resurfacing_daily_cache', 'home_resurfacing_history', 'home_resurfacing_seen', 'home_resurfacing_suppressions',
  'billing_analytics_outbox', 'retention_activity_state', 'retention_activity_intents',
  'retention_source_exposures', 'analytics_consent', 'account_analytics_measurement', 'apple_sign_in_credentials',
  'billing_sandbox_approvals', 'account_trials', 'public_signup_receipts'
] as const;

const accountProducerInsertGuards = accountProducerInsertGuardTables.map((table) => (
  `CREATE TRIGGER IF NOT EXISTS ${table}_account_active_insert BEFORE INSERT ON ${table}
   WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`
));

const accountProducerUpdateGuardTables = [
  'billing_entitlements', 'billing_access_projection', 'billing_acquisition_offers',
  'story_ingestion_drafts', 'story_event_media_drafts', 'story_mutation_versions',
  'home_resurfacing_daily_cache', 'home_resurfacing_seen', 'home_resurfacing_suppressions', 'retention_activity_state',
  'retention_activity_intents',
  'retention_source_exposures', 'analytics_consent', 'account_analytics_measurement', 'apple_sign_in_credentials'
] as const;

const accountProducerUpdateGuards = accountProducerUpdateGuardTables.map((table) => (
  `CREATE TRIGGER IF NOT EXISTS ${table}_account_active_update BEFORE UPDATE ON ${table}
   WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`
));

/** T0051: the plan whose limits a quota trigger applies to the account in NEW.user_id: verified paid Pro,
 * else the archive (zero limits) once the account's trial in the active billing environment has ended,
 * else the trial. An account with no trial row yet counts as in its trial: the app starts the row on the
 * first status read or guarded write, and a worker still on pre-trial code (which never writes rows)
 * keeps working during a deploy (0059). */
export const EFFECTIVE_ACCESS_PLAN_SQL = `(CASE
        WHEN EXISTS (SELECT 1 FROM billing_access_projection p WHERE p.user_id = NEW.user_id AND p.plan = 'pro'
          AND p.valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          AND p.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND p.policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)) THEN 'pro'
        WHEN EXISTS (SELECT 1 FROM account_trials t WHERE t.user_id = NEW.user_id
          AND t.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND t.ends_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) THEN 'archive'
        ELSE 'trial' END)`;

export const expectedTriggersAndIndexes: string[] = [
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_web_subscriptions_provider_ref ON billing_web_subscriptions(environment, provider, provider_ref) WHERE provider_ref IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_web_subscriptions_one_open ON billing_web_subscriptions(environment, user_id) WHERE state IN ('checkout','active','grace','on_hold')`,
  `CREATE INDEX IF NOT EXISTS idx_web_subscriptions_user ON billing_web_subscriptions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_web_subscriptions_due ON billing_web_subscriptions(environment, next_sync_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_web_payments_provider ON billing_web_payments(environment, provider, provider_payment_id, kind)`,
  `CREATE INDEX IF NOT EXISTS idx_web_payments_subscription ON billing_web_payments(subscription_id, processed_at)`,
  `CREATE INDEX IF NOT EXISTS idx_web_payments_user ON billing_web_payments(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_web_payments_reference ON billing_web_payments(environment, provider, provider_reference)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_rc_outbox_sequence ON billing_rc_outbox(subscription_id, sequence)`,
  `CREATE INDEX IF NOT EXISTS idx_rc_outbox_due ON billing_rc_outbox(environment, status, priority, next_attempt_at, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_email_outbox_due ON email_outbox(status, next_attempt_at, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_email_outbox_user ON email_outbox(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_email_outbox_cleanup ON email_outbox(status, updated_at)`,
  `CREATE TRIGGER IF NOT EXISTS habit_entries_no_archived_insert BEFORE INSERT ON habit_entries
   WHEN EXISTS (SELECT 1 FROM habits h WHERE h.user_id=NEW.user_id AND h.id=NEW.habit_id
     AND (h.archived_at IS NOT NULL OR EXISTS (SELECT 1 FROM json_each(h.archive_periods_json) p
       WHERE NEW.entry_date >= json_extract(p.value, '$.startDate')
         AND (json_extract(p.value, '$.endDate') IS NULL OR NEW.entry_date < json_extract(p.value, '$.endDate')))))
   BEGIN SELECT RAISE(ABORT, 'habit_archived'); END`,
  `CREATE TRIGGER IF NOT EXISTS habit_entries_no_archived_update BEFORE UPDATE ON habit_entries
   WHEN EXISTS (SELECT 1 FROM habits h WHERE h.user_id=NEW.user_id AND h.id=NEW.habit_id
     AND (h.archived_at IS NOT NULL OR EXISTS (SELECT 1 FROM json_each(h.archive_periods_json) p
       WHERE NEW.entry_date >= json_extract(p.value, '$.startDate')
         AND (json_extract(p.value, '$.endDate') IS NULL OR NEW.entry_date < json_extract(p.value, '$.endDate')))))
   BEGIN SELECT RAISE(ABORT, 'habit_archived'); END`,
  `CREATE INDEX IF NOT EXISTS idx_account_storage_producers_owner ON account_storage_producers(user_id,state)`,
  `CREATE INDEX IF NOT EXISTS idx_account_storage_producers_upload ON account_storage_producers(pathname,upload_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_account_exports_user_request ON account_export_jobs(user_id,request_key)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_account_exports_one_active ON account_export_jobs(user_id) WHERE state IN ('queued','preparing')`,
  `CREATE INDEX IF NOT EXISTS idx_account_exports_due ON account_export_jobs(state,next_attempt_at,created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_account_exports_expiry ON account_export_jobs(state,expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_account_exports_user_created ON account_export_jobs(user_id,created_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_account_export_artifact_path ON account_export_artifacts(pathname)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_account_export_artifact_sequence ON account_export_artifacts(job_id,generation,document_path,sequence)`,
  `CREATE INDEX IF NOT EXISTS idx_account_export_artifact_local ON account_export_artifacts(job_id,generation,document_path,local_offset)`,
  `CREATE INDEX IF NOT EXISTS idx_account_export_pins_pathname ON account_export_media_pins(pathname,expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_account_export_pins_job_media ON account_export_media_pins(job_id,generation,media_id)`,
  `CREATE INDEX IF NOT EXISTS idx_account_export_generations_progress ON account_export_generations(progress_at,scratch_expires_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_account_export_entries_path ON account_export_entries(job_id,generation,path)`,
  `CREATE INDEX IF NOT EXISTS idx_account_export_entries_local ON account_export_entries(job_id,generation,local_offset)`,
  `CREATE INDEX IF NOT EXISTS idx_account_export_entries_central ON account_export_entries(job_id,generation,central_offset)`,
  `CREATE INDEX IF NOT EXISTS idx_account_deletion_challenges_user ON account_deletion_challenges(user_id,created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_account_deletions_due ON account_deletion_jobs(state,next_attempt_at,accepted_at)`,
  `CREATE INDEX IF NOT EXISTS idx_account_deletions_retire ON account_deletion_jobs(state,retire_at)`,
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

  `CREATE TRIGGER IF NOT EXISTS story_phases_precision_insert BEFORE INSERT ON story_phases
  WHEN NEW.start_date_precision NOT IN ('day','month')
    OR (NEW.end_date_precision IS NOT NULL AND NEW.end_date_precision NOT IN ('day','month'))
  BEGIN
    SELECT RAISE(ABORT, 'story_date_precision_invalid');
  END`,
  `CREATE TRIGGER IF NOT EXISTS story_phases_precision_update
  BEFORE UPDATE OF start_date_precision, end_date_precision ON story_phases
  WHEN NEW.start_date_precision NOT IN ('day','month')
    OR (NEW.end_date_precision IS NOT NULL AND NEW.end_date_precision NOT IN ('day','month'))
  BEGIN
    SELECT RAISE(ABORT, 'story_date_precision_invalid');
  END`,
  `CREATE TRIGGER IF NOT EXISTS story_events_precision_insert BEFORE INSERT ON story_events
  WHEN NEW.event_date_precision NOT IN ('day','month')
  BEGIN
    SELECT RAISE(ABORT, 'story_date_precision_invalid');
  END`,
  `CREATE TRIGGER IF NOT EXISTS story_events_precision_update
  BEFORE UPDATE OF event_date_precision ON story_events
  WHEN NEW.event_date_precision NOT IN ('day','month')
  BEGIN
    SELECT RAISE(ABORT, 'story_date_precision_invalid');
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
      SELECT NEW.start_date AS candidate WHERE NEW.start_date_precision = 'day'
      UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day'
    ) candidates
    WHERE (SELECT COUNT(*) FROM (
      SELECT start_date AS boundary FROM story_phases WHERE user_id = NEW.user_id AND start_date_precision = 'day'
      UNION ALL SELECT end_date FROM story_phases WHERE user_id = NEW.user_id AND end_date IS NOT NULL AND end_date_precision = 'day'
      UNION ALL SELECT NEW.start_date WHERE NEW.start_date_precision = 'day'
      UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day'
    ) boundaries WHERE abs(julianday(boundary) - julianday(candidates.candidate)) <= 45) > 4
  )
  BEGIN
    SELECT RAISE(ABORT, 'story_phase_dense_boundary');
  END`,

  `CREATE TRIGGER IF NOT EXISTS story_phases_dense_boundaries_update
  BEFORE UPDATE OF start_date, start_date_precision, end_date, end_date_precision ON story_phases
  WHEN EXISTS (
    SELECT 1 FROM (
      SELECT NEW.start_date AS candidate WHERE NEW.start_date_precision = 'day'
      UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day'
    ) candidates
    WHERE (SELECT COUNT(*) FROM (
      SELECT start_date AS boundary FROM story_phases WHERE user_id = NEW.user_id AND id != NEW.id AND start_date_precision = 'day'
      UNION ALL SELECT end_date FROM story_phases WHERE user_id = NEW.user_id AND id != NEW.id AND end_date IS NOT NULL AND end_date_precision = 'day'
      UNION ALL SELECT NEW.start_date WHERE NEW.start_date_precision = 'day'
      UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day'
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
  END`,

  `CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_customers_app_user_env ON billing_customers(environment, app_user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_billing_entitlements_pending ON billing_entitlements(environment, pending_sync, updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_billing_entitlements_expiry ON billing_entitlements(environment, is_pro, current_period_ends_at, last_verified_at, updated_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_inbox_identity ON billing_webhook_inbox(provider, project_id, environment, event_id)`,
  `CREATE INDEX IF NOT EXISTS idx_billing_inbox_due ON billing_webhook_inbox(status, next_attempt_at, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_billing_inbox_project_due ON billing_webhook_inbox(environment, project_id, status, next_attempt_at, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_billing_inbox_app_user ON billing_webhook_inbox(environment, app_user_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_analytics_dedupe ON billing_analytics_outbox(environment, dedupe_key)`,
  `CREATE INDEX IF NOT EXISTS idx_billing_analytics_due ON billing_analytics_outbox(status, next_attempt_at, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_account_trials_ends ON account_trials(environment, ends_at)`,
  `CREATE INDEX IF NOT EXISTS idx_billing_analytics_environment_due ON billing_analytics_outbox(environment, status, next_attempt_at, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_billing_analytics_cleanup ON billing_analytics_outbox(status, updated_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_media_storage_pathname ON media_storage_objects(pathname)`,
  `CREATE INDEX IF NOT EXISTS idx_media_storage_user_status ON media_storage_objects(user_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_media_storage_cleanup ON media_storage_objects(status, updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_media_storage_unattached ON media_storage_objects(status, unattached_expires_at)`,
  `CREATE TRIGGER IF NOT EXISTS media_storage_track_unattached AFTER INSERT ON media_storage_objects
    WHEN NEW.status='stored' AND NOT EXISTS (SELECT 1 FROM media WHERE user_id=NEW.user_id AND id=NEW.media_id)
    BEGIN
      UPDATE media_storage_objects SET unattached_expires_at=strftime('%Y-%m-%dT%H:%M:%fZ', NEW.updated_at, '+1 day') WHERE id=NEW.id;
    END`,
  `CREATE TRIGGER IF NOT EXISTS media_storage_clear_unattached AFTER INSERT ON media
    BEGIN
      UPDATE media_storage_objects SET unattached_expires_at=NULL WHERE user_id=NEW.user_id AND media_id=NEW.id AND unattached_expires_at IS NOT NULL;
    END`,
  `CREATE TRIGGER IF NOT EXISTS media_storage_retrack_unattached AFTER DELETE ON media
    BEGIN
      UPDATE media_storage_objects SET unattached_expires_at=strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+1 day')
        WHERE user_id=OLD.user_id AND media_id=OLD.id AND status='stored';
    END`,
  `CREATE INDEX IF NOT EXISTS idx_media_storage_media_id ON media_storage_objects(user_id, media_id)`,
  `CREATE INDEX IF NOT EXISTS idx_media_reservations_user_status ON media_upload_reservations(user_id, status, lease_expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_media_reservations_cleanup ON media_upload_reservations(status, lease_expires_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_media_reservations_pathname ON media_upload_reservations(pathname)`,
  `CREATE INDEX IF NOT EXISTS idx_media_user_created_at ON media(user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_day_media_day_sort ON day_media(user_id, day_date, sort_order, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_day_media_media ON day_media(user_id, media_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_habit_entries_user_habit_date_unique ON habit_entries(user_id, habit_id, entry_date)`,
  `CREATE INDEX IF NOT EXISTS idx_reminder_schedules_user_kind ON reminder_schedules(user_id, kind, enabled)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_reminder_schedules_builtin_unique ON reminder_schedules(user_id,kind) WHERE kind IN ('checkin','resurfacing')`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_reminder_habit_once ON reminder_schedules(user_id, habit_id) WHERE kind = 'habit'`,
  `CREATE INDEX IF NOT EXISTS idx_reminder_schedules_due ON reminder_schedules(enabled, next_due_utc)`,
  `CREATE INDEX IF NOT EXISTS idx_reminder_outbox_due ON reminder_delivery_outbox(status, next_attempt_at, due_utc)`,
  `CREATE INDEX IF NOT EXISTS idx_reminder_outbox_expiry ON reminder_delivery_outbox(status, expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_reminder_outbox_lease ON reminder_delivery_outbox(status, lease_expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_reminder_outbox_cleanup ON reminder_delivery_outbox(status, updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_reminder_outbox_user_day ON reminder_delivery_outbox(user_id, local_day, status)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_reminder_outbox_resurfacing_once ON reminder_delivery_outbox(user_id, resurfacing_key) WHERE resurfacing_key IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_reminder_outbox_occurrence_owner ON reminder_delivery_outbox(user_id, id)`,
  `CREATE INDEX IF NOT EXISTS idx_retention_activity_due ON retention_activity_state(next_due_utc)`,
  `CREATE INDEX IF NOT EXISTS idx_retention_activity_policy ON retention_activity_state(policy_version,next_due_utc)`,
  `CREATE INDEX IF NOT EXISTS idx_retention_activity_intents_due ON retention_activity_intents(next_attempt_at,lease_expires_at,created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_retention_source_exposures_recent ON retention_source_exposures(user_id, exposed_on)`,
  `CREATE INDEX IF NOT EXISTS idx_retention_source_exposures_cleanup ON retention_source_exposures(exposed_at)`,
  `CREATE INDEX IF NOT EXISTS idx_push_device_tokens_user_enabled ON push_device_tokens(user_id,enabled)`,
  `CREATE INDEX IF NOT EXISTS idx_push_device_tokens_token ON push_device_tokens(fcm_token)`,
  `CREATE INDEX IF NOT EXISTS idx_home_resurfacing_suppressions_date ON home_resurfacing_suppressions(user_id,for_date)`,
  `CREATE INDEX IF NOT EXISTS idx_home_resurfacing_suppressions_source ON home_resurfacing_suppressions(user_id,source_kind,source_id)`,

  `CREATE TRIGGER IF NOT EXISTS media_allocation_immutable BEFORE UPDATE OF user_id, original_pathname, display_pathname, thumb_pathname ON media
  WHEN OLD.user_id != NEW.user_id OR OLD.original_pathname != NEW.original_pathname
    OR OLD.display_pathname IS NOT NEW.display_pathname OR OLD.thumb_pathname != NEW.thumb_pathname
  BEGIN SELECT RAISE(ABORT, 'media_allocation_immutable'); END`,

  `CREATE TRIGGER IF NOT EXISTS media_storage_allocation_immutable BEFORE UPDATE OF user_id, pathname, media_id, role ON media_storage_objects
  WHEN OLD.user_id != NEW.user_id OR OLD.pathname != NEW.pathname OR OLD.media_id != NEW.media_id OR OLD.role != NEW.role
  BEGIN SELECT RAISE(ABORT, 'media_allocation_immutable'); END`,

  `CREATE TRIGGER IF NOT EXISTS media_storage_role_unique BEFORE INSERT ON media_storage_objects
  WHEN EXISTS (SELECT 1 FROM media_storage_objects
    WHERE user_id=NEW.user_id AND media_id=NEW.media_id AND role=NEW.role AND pathname!=NEW.pathname)
  BEGIN SELECT RAISE(ABORT, 'media_role_already_allocated'); END`,

  `CREATE TRIGGER IF NOT EXISTS media_reservation_allocation_immutable BEFORE UPDATE OF user_id, media_id, pathname, allowed_pathnames ON media_upload_reservations
  WHEN OLD.user_id != NEW.user_id OR OLD.media_id != NEW.media_id OR OLD.pathname != NEW.pathname OR OLD.allowed_pathnames != NEW.allowed_pathnames
  BEGIN SELECT RAISE(ABORT, 'media_allocation_immutable'); END`,

  `CREATE TRIGGER IF NOT EXISTS day_media_accounting_guard BEFORE INSERT ON day_media
  WHEN NOT EXISTS (
    SELECT 1 FROM media m
    JOIN media_storage_objects original ON original.pathname = m.original_pathname
      AND original.user_id = m.user_id AND original.media_id = m.id AND original.role = 'original' AND original.status = 'stored'
    JOIN media_storage_objects preview ON preview.pathname = m.thumb_pathname
      AND preview.user_id = m.user_id AND preview.media_id = m.id AND preview.role = 'preview' AND preview.status = 'stored'
    WHERE m.user_id = NEW.user_id AND m.id = NEW.media_id
      AND (m.display_pathname IS NULL OR EXISTS (SELECT 1 FROM media_storage_objects display
        WHERE display.pathname=m.display_pathname AND display.user_id=m.user_id
          AND display.media_id=m.id AND display.role='display' AND display.status='stored'))
  )
  BEGIN SELECT RAISE(ABORT, 'upload_reservation_required'); END`,

  `CREATE TRIGGER IF NOT EXISTS story_event_media_accounting_guard BEFORE INSERT ON story_event_media
  WHEN NOT EXISTS (
    SELECT 1 FROM media m
    JOIN media_storage_objects original ON original.pathname = m.original_pathname
      AND original.user_id = m.user_id AND original.media_id = m.id AND original.role = 'original' AND original.status = 'stored'
    JOIN media_storage_objects preview ON preview.pathname = m.thumb_pathname
      AND preview.user_id = m.user_id AND preview.media_id = m.id AND preview.role = 'preview' AND preview.status = 'stored'
    WHERE m.user_id = NEW.user_id AND m.id = NEW.media_id
      AND (m.display_pathname IS NULL OR EXISTS (SELECT 1 FROM media_storage_objects display
        WHERE display.pathname=m.display_pathname AND display.user_id=m.user_id
          AND display.media_id=m.id AND display.role='display' AND display.status='stored'))
  )
  BEGIN SELECT RAISE(ABORT, 'upload_reservation_required'); END`,

  `CREATE TRIGGER IF NOT EXISTS story_phase_media_accounting_guard BEFORE INSERT ON story_phase_media
  WHEN NOT EXISTS (
    SELECT 1 FROM media m
    JOIN media_storage_objects original ON original.pathname = m.original_pathname
      AND original.user_id = m.user_id AND original.media_id = m.id AND original.role = 'original' AND original.status = 'stored'
    JOIN media_storage_objects preview ON preview.pathname = m.thumb_pathname
      AND preview.user_id = m.user_id AND preview.media_id = m.id AND preview.role = 'preview' AND preview.status = 'stored'
    WHERE m.user_id = NEW.user_id AND m.id = NEW.media_id
      AND (m.display_pathname IS NULL OR EXISTS (SELECT 1 FROM media_storage_objects display
        WHERE display.pathname=m.display_pathname AND display.user_id=m.user_id
          AND display.media_id=m.id AND display.role='display' AND display.status='stored'))
  )
  BEGIN SELECT RAISE(ABORT, 'upload_reservation_required'); END`,

  `CREATE TRIGGER IF NOT EXISTS story_event_media_drafts_accounting_guard BEFORE INSERT ON story_event_media_drafts
  WHEN NOT EXISTS (
    SELECT 1 FROM media m
    JOIN media_storage_objects original ON original.pathname = m.original_pathname
      AND original.user_id = m.user_id AND original.media_id = m.id AND original.role = 'original' AND original.status = 'stored'
    JOIN media_storage_objects preview ON preview.pathname = m.thumb_pathname
      AND preview.user_id = m.user_id AND preview.media_id = m.id AND preview.role = 'preview' AND preview.status = 'stored'
    WHERE m.user_id = NEW.user_id AND m.id = NEW.media_id
      AND (m.display_pathname IS NULL OR EXISTS (SELECT 1 FROM media_storage_objects display
        WHERE display.pathname=m.display_pathname AND display.user_id=m.user_id
          AND display.media_id=m.id AND display.role='display' AND display.status='stored'))
  )
  BEGIN SELECT RAISE(ABORT, 'upload_reservation_required'); END`,

  `CREATE TRIGGER IF NOT EXISTS reminder_schedule_allocation_immutable BEFORE UPDATE OF user_id, kind, habit_id ON reminder_schedules
  WHEN OLD.user_id != NEW.user_id OR OLD.kind != NEW.kind OR OLD.habit_id IS NOT NEW.habit_id
  BEGIN SELECT RAISE(ABORT, 'reminder_schedule_allocation_immutable'); END`,

  // Legacy kinds remain readable in historical exports, not available for new delivery.
  `CREATE TRIGGER IF NOT EXISTS reminder_schedule_supported_insert BEFORE INSERT ON reminder_schedules
   WHEN NEW.kind NOT IN ('checkin','habit','resurfacing')
   BEGIN SELECT RAISE(ABORT, 'unsupported_reminder_category'); END`,

  `CREATE TRIGGER IF NOT EXISTS reminder_schedule_supported_enable BEFORE UPDATE OF enabled ON reminder_schedules
   WHEN NEW.enabled=1 AND NEW.kind NOT IN ('checkin','habit','resurfacing')
   BEGIN SELECT RAISE(ABORT, 'unsupported_reminder_category'); END`,

  `CREATE TRIGGER IF NOT EXISTS reminder_schedule_insert_guard BEFORE INSERT ON reminder_schedules
  WHEN NEW.kind IN ('checkin','resurfacing') AND EXISTS (
    SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND kind=NEW.kind
  )
  BEGIN SELECT RAISE(ABORT, 'reminder_already_exists'); END`,

  `CREATE TRIGGER IF NOT EXISTS reminder_schedule_enable_guard BEFORE UPDATE OF enabled ON reminder_schedules
  WHEN OLD.enabled=0 AND NEW.enabled=1 AND NEW.kind='checkin' AND EXISTS (
    SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND id!=NEW.id
      AND kind='checkin' AND enabled=1
  )
  BEGIN SELECT RAISE(ABORT, 'reminder_already_exists'); END`,

  `CREATE TRIGGER IF NOT EXISTS reminder_habit_active_insert BEFORE INSERT ON reminder_schedules
   WHEN NEW.kind='habit' AND NOT EXISTS (SELECT 1 FROM habits
     WHERE user_id=NEW.user_id AND id=NEW.habit_id AND archived_at IS NULL)
   BEGIN SELECT RAISE(ABORT, 'habit_reminder_unavailable'); END`,

  // Account-wide timezone/consent recalculation must retain archived schedules.
  // Individual reminder mutations also write enabled, so remain fenced here.
  `CREATE TRIGGER IF NOT EXISTS reminder_habit_active_update
   BEFORE UPDATE OF enabled,time,days_of_week,habit_reminder_mode ON reminder_schedules
   WHEN NEW.kind='habit' AND NEW.enabled=1 AND NOT EXISTS (SELECT 1 FROM habits
     WHERE user_id=NEW.user_id AND id=NEW.habit_id AND archived_at IS NULL)
   BEGIN SELECT RAISE(ABORT, 'habit_reminder_unavailable'); END`,

  `CREATE TRIGGER IF NOT EXISTS habits_active_quota_insert
  BEFORE INSERT ON habits
  WHEN NEW.archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM habits WHERE user_id = NEW.user_id AND id = NEW.id)
    AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
    AND (
      SELECT COUNT(*) FROM habits
      WHERE user_id = NEW.user_id AND archived_at IS NULL
    ) >= COALESCE((
      SELECT max_active_habits FROM billing_plan_limits
      WHERE plan = ${EFFECTIVE_ACCESS_PLAN_SQL}
    ), 0)
  BEGIN
    SELECT RAISE(ABORT, 'quota_exceeded:active_habits');
  END`,

  `CREATE TRIGGER IF NOT EXISTS habits_active_quota_update
  BEFORE UPDATE OF archived_at ON habits
  WHEN OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL
    AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
    AND (
      SELECT COUNT(*) FROM habits
      WHERE user_id = NEW.user_id AND archived_at IS NULL AND id != NEW.id
    ) >= COALESCE((
      SELECT max_active_habits FROM billing_plan_limits
      WHERE plan = ${EFFECTIVE_ACCESS_PLAN_SQL}
    ), 0)
  BEGIN
    SELECT RAISE(ABORT, 'quota_exceeded:active_habits');
  END`,

  `CREATE TRIGGER IF NOT EXISTS story_events_quota_insert
  BEFORE INSERT ON story_events
  WHEN NOT EXISTS (SELECT 1 FROM story_events WHERE user_id = NEW.user_id AND id = NEW.id)
    AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1 AND (
      (SELECT COUNT(*) FROM story_events WHERE user_id = NEW.user_id) +
      (SELECT COUNT(*) FROM story_phases WHERE user_id = NEW.user_id)
    ) >= COALESCE((
      SELECT max_story_items FROM billing_plan_limits
      WHERE plan = ${EFFECTIVE_ACCESS_PLAN_SQL}
    ), 0)
  BEGIN
    SELECT RAISE(ABORT, 'quota_exceeded:story_items');
  END`,

  `CREATE TRIGGER IF NOT EXISTS story_phases_quota_insert
  BEFORE INSERT ON story_phases
  WHEN NOT EXISTS (SELECT 1 FROM story_phases WHERE user_id = NEW.user_id AND id = NEW.id)
    AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1 AND (
      (SELECT COUNT(*) FROM story_events WHERE user_id = NEW.user_id) +
      (SELECT COUNT(*) FROM story_phases WHERE user_id = NEW.user_id)
    ) >= COALESCE((
      SELECT max_story_items FROM billing_plan_limits
      WHERE plan = ${EFFECTIVE_ACCESS_PLAN_SQL}
    ), 0)
  BEGIN
    SELECT RAISE(ABORT, 'quota_exceeded:story_items');
  END`,

  `CREATE TRIGGER IF NOT EXISTS media_reservation_accounting_guard BEFORE INSERT ON media_upload_reservations
  WHEN COALESCE((SELECT media_accounting_state FROM billing_access_projection WHERE user_id = NEW.user_id), 'pending') != 'ready'
  BEGIN SELECT RAISE(ABORT, 'media_accounting_pending'); END`,

  `CREATE TRIGGER IF NOT EXISTS media_reservation_quota_insert BEFORE INSERT ON media_upload_reservations
  WHEN COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
    AND ((SELECT COALESCE(SUM(byte_size), 0) FROM media_storage_objects WHERE user_id = NEW.user_id AND status IN ('stored', 'pending_delete', 'cleanup_pending')) +
      (SELECT COALESCE(SUM(expected_bytes), 0) FROM media_upload_reservations WHERE user_id = NEW.user_id AND status IN ('active', 'cleanup_pending')) + NEW.expected_bytes) >
      COALESCE((SELECT max_storage_bytes FROM billing_plan_limits WHERE plan = ${EFFECTIVE_ACCESS_PLAN_SQL}), 0)
  BEGIN SELECT RAISE(ABORT, 'quota_exceeded:storage_bytes'); END`,

  `CREATE TRIGGER IF NOT EXISTS media_reservation_quota_complete BEFORE UPDATE OF status ON media_upload_reservations
  WHEN OLD.status = 'active' AND NEW.status = 'completed'
    AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
    AND ((SELECT COALESCE(SUM(byte_size), 0) FROM media_storage_objects WHERE user_id = NEW.user_id AND status IN ('stored', 'pending_delete', 'cleanup_pending')) +
      (SELECT COALESCE(SUM(expected_bytes), 0) FROM media_upload_reservations WHERE user_id = NEW.user_id AND id != NEW.id AND status IN ('active', 'cleanup_pending'))) >
      COALESCE((SELECT max_storage_bytes FROM billing_plan_limits WHERE plan = ${EFFECTIVE_ACCESS_PLAN_SQL}), 0)
  BEGIN SELECT RAISE(ABORT, 'quota_exceeded:storage_bytes'); END`,

  `CREATE TRIGGER IF NOT EXISTS push_device_tokens_single_owner_insert
  BEFORE INSERT ON push_device_tokens
  BEGIN
    UPDATE push_device_tokens
    SET enabled = 0, revoked_at = NEW.created_at, updated_at = NEW.created_at
    WHERE fcm_token = NEW.fcm_token AND user_id != NEW.user_id AND enabled = 1;
  END`,

  `CREATE TRIGGER IF NOT EXISTS push_device_tokens_single_owner_update
  BEFORE UPDATE OF fcm_token, enabled ON push_device_tokens
  WHEN NEW.enabled = 1
  BEGIN
    UPDATE push_device_tokens
    SET enabled = 0, revoked_at = NEW.updated_at, updated_at = NEW.updated_at
    WHERE fcm_token = NEW.fcm_token AND (user_id != NEW.user_id OR device_id != NEW.device_id) AND enabled = 1;
  END`,

  `CREATE TRIGGER IF NOT EXISTS account_export_pin_stored_guard BEFORE INSERT ON account_export_media_pins
   WHEN NOT EXISTS (SELECT 1 FROM account_export_jobs
       WHERE id=NEW.job_id AND generation=NEW.generation AND state='preparing')
     OR NOT EXISTS (SELECT 1 FROM media_storage_objects
     WHERE pathname=NEW.pathname AND user_id=NEW.user_id AND media_id=NEW.media_id
       AND role='original' AND status='stored' AND byte_size=NEW.byte_size)
     OR EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'media_unavailable'); END`,
  `CREATE TRIGGER IF NOT EXISTS account_export_artifact_job_guard BEFORE INSERT ON account_export_artifacts
   WHEN NOT EXISTS (SELECT 1 FROM account_export_jobs
     WHERE id=NEW.job_id AND generation=NEW.generation AND state='preparing')
   BEGIN SELECT RAISE(ABORT, 'export_job_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS account_export_part_job_guard BEFORE INSERT ON account_export_parts
   WHEN NOT EXISTS (SELECT 1 FROM account_export_jobs
     WHERE id=NEW.job_id AND generation=NEW.generation AND state='preparing')
   BEGIN SELECT RAISE(ABORT, 'export_job_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS account_export_generation_job_guard BEFORE INSERT ON account_export_generations
   WHEN NOT EXISTS (SELECT 1 FROM account_export_jobs
     WHERE id=NEW.job_id AND generation=NEW.generation AND state IN ('queued','preparing'))
   BEGIN SELECT RAISE(ABORT, 'export_job_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS account_export_entry_job_guard BEFORE INSERT ON account_export_entries
   WHEN NOT EXISTS (SELECT 1 FROM account_export_jobs
     WHERE id=NEW.job_id AND generation=NEW.generation AND state='preparing')
   BEGIN SELECT RAISE(ABORT, 'export_job_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS media_storage_pin_delete_guard BEFORE DELETE ON media_storage_objects
   WHEN EXISTS (SELECT 1 FROM account_export_media_pins
     WHERE pathname=OLD.pathname AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   BEGIN SELECT RAISE(ABORT, 'export_media_pinned'); END`,
  `CREATE TRIGGER IF NOT EXISTS media_storage_pin_status_guard BEFORE UPDATE OF status ON media_storage_objects
   WHEN OLD.status='stored' AND NEW.status!='stored' AND EXISTS (SELECT 1 FROM account_export_media_pins
     WHERE pathname=OLD.pathname AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   BEGIN SELECT RAISE(ABORT, 'export_media_pinned'); END`,
  `CREATE TRIGGER IF NOT EXISTS media_storage_account_active_insert BEFORE INSERT ON media_storage_objects
   WHEN NEW.status='stored' AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS media_storage_account_active_update BEFORE UPDATE OF status ON media_storage_objects
   WHEN NEW.status='stored' AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS media_reservation_account_active_insert BEFORE INSERT ON media_upload_reservations
   WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS media_reservation_account_active_update BEFORE UPDATE ON media_upload_reservations
   WHEN NEW.status IN ('active','completed') AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS billing_webhook_account_active_insert BEFORE INSERT ON billing_webhook_inbox
   WHEN NEW.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS billing_webhook_account_active_update BEFORE UPDATE OF user_id ON billing_webhook_inbox
   WHEN NEW.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS push_token_account_active_insert BEFORE INSERT ON push_device_tokens
   WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS push_token_account_active_update BEFORE UPDATE OF enabled,fcm_token ON push_device_tokens
   WHEN NEW.enabled=1 AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS reminder_schedules_account_active_insert BEFORE INSERT ON reminder_schedules
   WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS reminder_schedules_account_active_update BEFORE UPDATE ON reminder_schedules
   WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
     AND NOT (OLD.enabled=1 AND NEW.enabled=0
       AND OLD.kind=NEW.kind AND OLD.habit_id IS NEW.habit_id AND OLD.title IS NEW.title
       AND OLD.destination=NEW.destination AND OLD.time=NEW.time AND OLD.days_of_week=NEW.days_of_week
       AND OLD.habit_reminder_mode=NEW.habit_reminder_mode
       AND OLD.timezone=NEW.timezone AND OLD.paused_due_to_downgrade=NEW.paused_due_to_downgrade)
   BEGIN SELECT RAISE(ABORT, 'account_inactive'); END`,
  `CREATE TRIGGER IF NOT EXISTS reminder_schedules_account_revision_insert AFTER INSERT ON reminder_schedules
   BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END`,
  `CREATE TRIGGER IF NOT EXISTS reminder_schedules_account_revision_update
   AFTER UPDATE OF kind,habit_id,title,destination,time,days_of_week,habit_reminder_mode,timezone,enabled,paused_due_to_downgrade ON reminder_schedules
   BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END`,
  `CREATE TRIGGER IF NOT EXISTS reminder_schedules_account_revision_delete AFTER DELETE ON reminder_schedules
   BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END`,
  ...accountRevisionTriggers,
  ...accountProducerInsertGuards,
  ...accountProducerUpdateGuards
];

export const dropStatements = [
  // Retired tables still need cleanup when resetting a pre-removal development database.
  'DROP TABLE IF EXISTS weekly_reviews',
  'DROP TABLE IF EXISTS retention_activity_days',
  'DROP TABLE IF EXISTS analytics_erasure_handoffs',
  'DROP TABLE IF EXISTS account_analytics_measurement',
  'DROP TABLE IF EXISTS analytics_consent',
  'DROP TABLE IF EXISTS account_deletion_challenges',
  'DROP TABLE IF EXISTS account_deletion_jobs',
  'DROP TABLE IF EXISTS account_export_parts',
  'DROP TABLE IF EXISTS account_export_entries',
  'DROP TABLE IF EXISTS account_export_generations',
  'DROP TABLE IF EXISTS account_export_artifacts',
  'DROP TABLE IF EXISTS account_export_media_pins',
  'DROP TABLE IF EXISTS account_export_jobs',
  'DROP TABLE IF EXISTS account_lifecycle',
  'DROP TABLE IF EXISTS account_runtime_state',
  'DROP TABLE IF EXISTS retention_source_exposures',
  'DROP TABLE IF EXISTS retention_activity_intents',
  'DROP TABLE IF EXISTS retention_activity_state',
  'DROP TABLE IF EXISTS billing_rc_outbox',
  'DROP TABLE IF EXISTS billing_web_payments',
  'DROP TABLE IF EXISTS billing_web_subscriptions',
  'DROP TABLE IF EXISTS email_outbox',
  'DROP TABLE IF EXISTS apple_sign_in_credentials',
  'DROP TABLE IF EXISTS reminder_delivery_outbox',
  'DROP TABLE IF EXISTS reminder_schedules',
  'DROP TABLE IF EXISTS push_device_tokens',
  'DROP TABLE IF EXISTS media_upload_reservations',
  'DROP TABLE IF EXISTS media_storage_objects',
  'DROP TABLE IF EXISTS account_trials',
  'DROP TABLE IF EXISTS billing_sandbox_approvals',
  'DROP TABLE IF EXISTS billing_analytics_outbox',
  'DROP TABLE IF EXISTS billing_acquisition_offers',
  'DROP TABLE IF EXISTS billing_webhook_inbox',
  'DROP TABLE IF EXISTS billing_access_projection',
  'DROP TABLE IF EXISTS billing_entitlements',
  'DROP TABLE IF EXISTS billing_customers',
  'DROP TABLE IF EXISTS billing_runtime_state',
  'DROP TABLE IF EXISTS billing_plan_limits',
  'DROP TABLE IF EXISTS story_commit_guards',
  'DROP TABLE IF EXISTS story_ingestion_attempts',
  'DROP TABLE IF EXISTS story_ingestion_drafts',
  'DROP TABLE IF EXISTS story_mutation_versions',
  'DROP TABLE IF EXISTS home_resurfacing_seen',
  'DROP TABLE IF EXISTS home_resurfacing_suppressions',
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
  'DROP TABLE IF EXISTS day_media',
  'DROP TABLE IF EXISTS days',
  'DROP TABLE IF EXISTS media',
  'DROP TABLE IF EXISTS habits'
];
