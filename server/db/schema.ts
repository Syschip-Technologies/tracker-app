import { sqliteTable, text, primaryKey, integer, real, index, uniqueIndex, foreignKey, check } from 'drizzle-orm/sqlite-core';
import { relations, sql } from 'drizzle-orm';

export const habits = sqliteTable('habits', {
  id: text('id').notNull(),
  title: text('title').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  completedAt: text('completed_at'),
  description: text('description'),
  missedEntryMode: text('missed_entry_mode').notNull().default('neutral'),
  archivedAt: text('archived_at'),
  archivePeriodsJson: text('archive_periods_json').notNull().default('[]'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  userId: text('user_id').notNull(),
  currentConfigId: text('current_config_id')
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.id] })
}));

export const habitConfigVersions = sqliteTable('habit_config_versions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  habitId: text('habit_id').notNull(),
  effectiveFrom: text('effective_from').notNull(),
  trackingMode: text('tracking_mode').notNull(),
  direction: text('direction').notNull().default('at-least'),
  booleanCount: integer('boolean_count'),
  booleanOncePerDay: integer('boolean_once_per_day').notNull().default(0),
  booleanInterval: integer('boolean_interval'),
  booleanUnit: text('boolean_unit'),
  measurementCategory: text('measurement_category'),
  measurementUnit: text('measurement_unit'),
  measurementTimeFormat: text('measurement_time_format'),
  measurementGoalValue: real('measurement_goal_value'),
  measurementGoalUnit: text('measurement_goal_unit'),
  measurementGoalParts: text('measurement_goal_parts'),
  measurementEveryInterval: integer('measurement_every_interval'),
  measurementEveryUnit: text('measurement_every_unit'),
  measurementEveryCount: integer('measurement_every_count'),
  measurementCountLabelSingular: text('measurement_count_label_singular'),
  measurementCountLabelPlural: text('measurement_count_label_plural'),
  customCountLabel: integer('custom_count_label').default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  fkHabit: foreignKey(() => ({
    columns: [table.userId, table.habitId],
    foreignColumns: [habits.userId, habits.id],
    name: 'fk_habit_config_habit'
  })).onDelete('cascade'),
  habitEffectiveIdx: index('idx_habit_config_habit_date').on(table.userId, table.habitId, table.effectiveFrom)
}));

export const habitEntries = sqliteTable('habit_entries', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  habitId: text('habit_id').notNull(),
  entryDate: text('entry_date').notNull(),
  valueNumber: real('value_number'),
  valueCount: integer('value_count'),
  valueParts: text('value_parts'),
  note: text('note'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  fkHabit: foreignKey(() => ({
    columns: [table.userId, table.habitId],
    foreignColumns: [habits.userId, habits.id],
    name: 'fk_habit_entries_habit'
  })).onDelete('cascade'),
  habitDateUniqueIdx: uniqueIndex('idx_habit_entries_user_habit_date_unique').on(table.userId, table.habitId, table.entryDate)
}));

export const days = sqliteTable('days', {
  date: text('date').notNull(),
  text: text('summary').notNull(),
  journalEntry: text('journal_entry'),
  color: text('color').notNull(),
  statusSelectionsJson: text('status_selections_json'),
  tagIdsJson: text('tag_ids_json'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  userId: text('user_id').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.date] })
}));

export const dayHabits = sqliteTable('day_habits', {
  dayDate: text('day_date').notNull(),
  habitId: text('habit_id').notNull(),
  userId: text('user_id').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.dayDate, table.habitId] })
}));

export const media = sqliteTable('media', {
  userId: text('user_id').notNull(),
  id: text('id').notNull(),
  mediaKind: text('media_kind').notNull().default('image'),
  originalFidelity: text('original_fidelity').notNull().default('legacy-stored'),
  originalNormalization: text('original_normalization'),
  originalPathname: text('original_pathname').notNull(),
  displayPathname: text('display_pathname'),
  thumbPathname: text('thumb_pathname').notNull(),
  originalContentType: text('original_content_type').notNull(),
  displayContentType: text('display_content_type'),
  thumbContentType: text('thumb_content_type').notNull(),
  originalBytes: integer('original_bytes'),
  displayBytes: integer('display_bytes'),
  thumbBytes: integer('thumb_bytes'),
  originalWidth: integer('original_width'),
  originalHeight: integer('original_height'),
  displayWidth: integer('display_width'),
  displayHeight: integer('display_height'),
  thumbWidth: integer('thumb_width'),
  thumbHeight: integer('thumb_height'),
  durationMs: integer('duration_ms'),
  posterTimeMs: integer('poster_time_ms'),
  source: text('source').notNull(),
  originalFilename: text('original_filename'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.id] }),
  userCreatedAtIdx: index('idx_media_user_created_at').on(table.userId, table.createdAt)
}));

export const dayMedia = sqliteTable('day_media', {
  userId: text('user_id').notNull(),
  dayDate: text('day_date').notNull(),
  mediaId: text('media_id').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.dayDate, table.mediaId] }),
  fkDay: foreignKey(() => ({
    columns: [table.userId, table.dayDate],
    foreignColumns: [days.userId, days.date],
    name: 'fk_day_media_day'
  })).onDelete('cascade'),
  fkMedia: foreignKey(() => ({
    columns: [table.userId, table.mediaId],
    foreignColumns: [media.userId, media.id],
    name: 'fk_day_media_media'
  })).onDelete('cascade'),
  daySortIdx: index('idx_day_media_day_sort').on(table.userId, table.dayDate, table.sortOrder, table.createdAt),
  mediaIdx: index('idx_day_media_media').on(table.userId, table.mediaId)
}));

export const storyPhases = sqliteTable('story_phases', {
  id: text('id').notNull(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  startDate: text('start_date').notNull(),
  startDatePrecision: text('start_date_precision').notNull().default('day'),
  endDate: text('end_date'),
  endDatePrecision: text('end_date_precision'),
  categoryId: text('category_id'),
  colorKey: text('color_key').notNull().default('violet'),
  description: text('description'),
  detailPromptDismissed: integer('detail_prompt_dismissed').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
  revision: integer('revision').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.id] }),
  userStartDateIdx: index('idx_story_phases_user_start_date').on(table.userId, table.startDate),
  userSortOrderIdx: index('idx_story_phases_user_sort_order').on(table.userId, table.sortOrder)
}));

export const storyEvents = sqliteTable('story_events', {
  id: text('id').notNull(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  eventDate: text('event_date').notNull(),
  eventDatePrecision: text('event_date_precision').notNull().default('day'),
  category: text('category').notNull().default('none'),
  categoryId: text('category_id'),
  colorKey: text('color_key'),
  description: text('description'),
  detailPromptDismissed: integer('detail_prompt_dismissed').notNull().default(0),
  phaseId: text('phase_id'),
  revision: integer('revision').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.id] }),
  fkPhase: foreignKey(() => ({
    columns: [table.userId, table.phaseId],
    foreignColumns: [storyPhases.userId, storyPhases.id],
    name: 'fk_story_events_phase'
  })).onDelete('set null'),
  userEventDateIdx: index('idx_story_events_user_event_date').on(table.userId, table.eventDate),
  userPhaseIdx: index('idx_story_events_user_phase_id').on(table.userId, table.phaseId)
}));

export const storyEventMedia = sqliteTable('story_event_media', {
  userId: text('user_id').notNull(),
  eventId: text('event_id').notNull(),
  mediaId: text('media_id').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.eventId, table.mediaId] }),
  fkEvent: foreignKey(() => ({
    columns: [table.userId, table.eventId],
    foreignColumns: [storyEvents.userId, storyEvents.id],
    name: 'fk_story_event_media_event'
  })).onDelete('cascade'),
  fkMedia: foreignKey(() => ({
    columns: [table.userId, table.mediaId],
    foreignColumns: [media.userId, media.id],
    name: 'fk_story_event_media_media'
  })).onDelete('cascade'),
  eventSortIdx: index('idx_story_event_media_event_sort').on(table.userId, table.eventId, table.sortOrder, table.createdAt),
  mediaIdx: index('idx_story_event_media_media').on(table.userId, table.mediaId)
}));

export const storyPhaseMedia = sqliteTable('story_phase_media', {
  userId: text('user_id').notNull(),
  phaseId: text('phase_id').notNull(),
  mediaId: text('media_id').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.phaseId, table.mediaId] }),
  fkPhase: foreignKey(() => ({
    columns: [table.userId, table.phaseId],
    foreignColumns: [storyPhases.userId, storyPhases.id],
    name: 'fk_story_phase_media_phase'
  })).onDelete('cascade'),
  fkMedia: foreignKey(() => ({
    columns: [table.userId, table.mediaId],
    foreignColumns: [media.userId, media.id],
    name: 'fk_story_phase_media_media'
  })).onDelete('cascade'),
  phaseSortIdx: index('idx_story_phase_media_phase_sort').on(table.userId, table.phaseId, table.sortOrder, table.createdAt),
  mediaIdx: index('idx_story_phase_media_media').on(table.userId, table.mediaId)
}));

export const storyEventMediaDrafts = sqliteTable('story_event_media_drafts', {
  userId: text('user_id').notNull(),
  draftId: text('draft_id').notNull(),
  mediaId: text('media_id').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.draftId, table.mediaId] }),
  fkMedia: foreignKey(() => ({
    columns: [table.userId, table.mediaId],
    foreignColumns: [media.userId, media.id],
    name: 'fk_story_event_media_drafts_media'
  })).onDelete('cascade'),
  draftSortIdx: index('idx_story_event_media_drafts_sort').on(table.userId, table.draftId, table.sortOrder, table.createdAt),
  mediaIdx: index('idx_story_event_media_drafts_media').on(table.userId, table.mediaId)
}));

export const storyPlans = sqliteTable('story_plans', {
  id: text('id').notNull(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  targetDate: text('target_date'),
  status: text('status').notNull().default('planned'),
  colorKey: text('color_key'),
  description: text('description'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.id] }),
  userTargetDateIdx: index('idx_story_plans_user_target_date').on(table.userId, table.targetDate),
  userStatusIdx: index('idx_story_plans_user_status').on(table.userId, table.status)
}));

export const storyMutationVersions = sqliteTable('story_mutation_versions', {
  userId: text('user_id').primaryKey(),
  version: integer('version').notNull().default(0)
});

export const storyIngestionDrafts = sqliteTable('story_ingestion_drafts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  requestId: text('request_id').notNull(),
  state: text('state').notNull(),
  sourceKind: text('source_kind').notNull(),
  typedSource: text('typed_source'),
  draftJson: text('draft_json'),
  revision: integer('revision').notNull().default(1),
  processingAttemptId: text('processing_attempt_id'),
  processingDigest: text('processing_digest'),
  processingLeaseExpiresAt: text('processing_lease_expires_at'),
  errorCode: text('error_code'),
  receiptJson: text('receipt_json'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  expiresAt: text('expires_at').notNull(),
  receiptExpiresAt: text('receipt_expires_at')
}, (table) => ({
  userRequestIdx: uniqueIndex('idx_story_ingestion_user_request').on(table.userId, table.requestId),
  userStateIdx: index('idx_story_ingestion_user_state').on(table.userId, table.state, table.updatedAt),
  expiryIdx: index('idx_story_ingestion_expiry').on(table.expiresAt),
  receiptExpiryIdx: index('idx_story_ingestion_receipt_expiry').on(table.receiptExpiresAt)
}));

export const storyIngestionAttempts = sqliteTable('story_ingestion_attempts', {
  attemptId: text('attempt_id').primaryKey(),
  draftId: text('draft_id').notNull(),
  userId: text('user_id').notNull(),
  usageDay: text('usage_day').notNull(),
  sourceKind: text('source_kind').notNull(),
  contentDigest: text('content_digest').notNull(),
  draftRevision: integer('draft_revision').notNull(),
  userDailyLimit: integer('user_daily_limit').notNull(),
  globalDailyLimit: integer('global_daily_limit').notNull(),
  outcomeCode: text('outcome_code'),
  createdAt: text('created_at').notNull(),
  completedAt: text('completed_at')
}, (table) => ({
  userDayIdx: index('idx_story_ingestion_attempts_user_day').on(table.userId, table.usageDay),
  dayIdx: index('idx_story_ingestion_attempts_day').on(table.usageDay)
}));

export const homeResurfacingDailyCache = sqliteTable('home_resurfacing_daily_cache', {
  userId: text('user_id').notNull(),
  forDate: text('for_date').notNull(),
  sourceKind: text('source_kind'),
  sourceId: text('source_id'),
  candidateKey: text('candidate_key'),
  lookbackKind: text('lookback_kind'),
  score: real('score'),
  payloadJson: text('payload_json'),
  sourceHash: text('source_hash'),
  empty: integer('empty').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.forDate] }),
  candidateIdx: index('idx_home_resurfacing_daily_cache_candidate').on(table.userId, table.candidateKey)
}));

export const homeResurfacingHistory = sqliteTable('home_resurfacing_history', {
  userId: text('user_id').notNull(),
  shownDate: text('shown_date').notNull(),
  sourceKind: text('source_kind').notNull(),
  sourceId: text('source_id').notNull(),
  candidateKey: text('candidate_key').notNull(),
  lookbackKind: text('lookback_kind').notNull(),
  score: real('score').notNull(),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.shownDate] }),
  candidateIdx: index('idx_home_resurfacing_history_candidate').on(table.userId, table.candidateKey, table.createdAt)
}));

export const homeResurfacingSeen = sqliteTable('home_resurfacing_seen', {
  userId: text('user_id').notNull(),
  resurfacingKey: text('resurfacing_key').notNull(),
  sourceKind: text('source_kind').notNull(),
  sourceId: text('source_id').notNull(),
  firstSeenDate: text('first_seen_date').notNull(),
  firstSeenAt: text('first_seen_at').notNull(),
  lastSeenDate: text('last_seen_date').notNull(),
  lastSeenAt: text('last_seen_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.resurfacingKey] }),
  sourceIdx: index('idx_home_resurfacing_seen_source').on(table.userId, table.sourceKind, table.sourceId)
}));

export const homeResurfacingSuppressions = sqliteTable('home_resurfacing_suppressions', {
  userId: text('user_id').notNull(),
  scope: text('scope').notNull(),
  suppressionKey: text('suppression_key').notNull(),
  sourceKind: text('source_kind'),
  sourceId: text('source_id'),
  forDate: text('for_date').notNull(),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.scope, table.suppressionKey] }),
  dateIdx: index('idx_home_resurfacing_suppressions_date').on(table.userId, table.forDate),
  sourceIdx: index('idx_home_resurfacing_suppressions_source').on(table.userId, table.sourceKind, table.sourceId)
}));

// Backward compatibility: older API endpoints still reference "bucket items".
// TODO: remove once UI + endpoints are fully migrated to plans.
export const storyBucketItems = storyPlans;

export const habitsRelations = relations(habits, ({ many }) => ({
  completedOn: many(dayHabits),
  configs: many(habitConfigVersions),
  entries: many(habitEntries)
}));

export const daysRelations = relations(days, ({ many }) => ({
  completedHabits: many(dayHabits),
  media: many(dayMedia)
}));

export const dayHabitsRelations = relations(dayHabits, ({ one }) => ({
  day: one(days, {
    fields: [dayHabits.dayDate],
    references: [days.date]
  }),
  habit: one(habits, {
    fields: [dayHabits.habitId],
    references: [habits.id]
  })
}));

export const mediaRelations = relations(media, ({ many }) => ({
  days: many(dayMedia),
  storyEvents: many(storyEventMedia),
  storyPhases: many(storyPhaseMedia)
}));

export const dayMediaRelations = relations(dayMedia, ({ one }) => ({
  day: one(days, {
    fields: [dayMedia.userId, dayMedia.dayDate],
    references: [days.userId, days.date]
  }),
  media: one(media, {
    fields: [dayMedia.userId, dayMedia.mediaId],
    references: [media.userId, media.id]
  })
}));

export const storyEventMediaRelations = relations(storyEventMedia, ({ one }) => ({
  event: one(storyEvents, {
    fields: [storyEventMedia.userId, storyEventMedia.eventId],
    references: [storyEvents.userId, storyEvents.id]
  }),
  media: one(media, {
    fields: [storyEventMedia.userId, storyEventMedia.mediaId],
    references: [media.userId, media.id]
  })
}));

export const storyPhaseMediaRelations = relations(storyPhaseMedia, ({ one }) => ({
  phase: one(storyPhases, {
    fields: [storyPhaseMedia.userId, storyPhaseMedia.phaseId],
    references: [storyPhases.userId, storyPhases.id]
  }),
  media: one(media, {
    fields: [storyPhaseMedia.userId, storyPhaseMedia.mediaId],
    references: [media.userId, media.id]
  })
}));

export const habitConfigRelations = relations(habitConfigVersions, ({ one }) => ({
  habit: one(habits, {
    fields: [habitConfigVersions.userId, habitConfigVersions.habitId],
    references: [habits.userId, habits.id]
  })
}));

export const habitEntriesRelations = relations(habitEntries, ({ one }) => ({
  habit: one(habits, {
    fields: [habitEntries.userId, habitEntries.habitId],
    references: [habits.userId, habits.id]
  })
}));

export const userPreferences = sqliteTable('user_preferences', {
  userId: text('user_id').primaryKey(),
  prefs: text('prefs').notNull(),
  updatedAt: text('updated_at').notNull()
});

export const pushDeviceTokens = sqliteTable('push_device_tokens', {
  userId: text('user_id').notNull(),
  deviceId: text('device_id').notNull(),
  fcmToken: text('fcm_token').notNull(),
  platform: text('platform').notNull().default('unknown'),
  provider: text('provider').notNull().default('fcm'),
  appVersion: text('app_version'),
  enabled: integer('enabled').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  lastSeenAt: text('last_seen_at').notNull(),
  revokedAt: text('revoked_at'),
  routingVersion: integer('routing_version').notNull().default(1),
  notificationMediaVersion: integer('notification_media_version').notNull().default(0)
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.deviceId] }),
  userEnabledIdx: index('idx_push_device_tokens_user_enabled').on(table.userId, table.enabled),
  tokenIdx: index('idx_push_device_tokens_token').on(table.fcmToken)
}));

export const billingPlanLimits = sqliteTable('billing_plan_limits', {
  plan: text('plan').primaryKey(),
  policyVersion: integer('policy_version').notNull(),
  maxActiveHabits: integer('max_active_habits').notNull(),
  maxStoryItems: integer('max_story_items').notNull(),
  maxStorageBytes: integer('max_storage_bytes').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
});

export const billingRuntimeState = sqliteTable('billing_runtime_state', {
  id: integer('id').primaryKey(),
  environment: text('environment').notNull(),
  policyVersion: integer('policy_version').notNull(),
  quotaEnforcementEnabled: integer('quota_enforcement_enabled').notNull().default(0),
  reminderDispatchEnabled: integer('reminder_dispatch_enabled').notNull().default(0),
  updatedAt: text('updated_at').notNull()
});

export const billingCustomers = sqliteTable('billing_customers', {
  userId: text('user_id').notNull(),
  environment: text('environment').notNull(),
  appUserId: text('app_user_id').notNull(),
  accountCreatedAt: text('account_created_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.environment, table.userId] }),
  appUserEnvIdx: uniqueIndex('idx_billing_customers_app_user_env').on(table.environment, table.appUserId)
}));

export const billingEntitlements = sqliteTable('billing_entitlements', {
  userId: text('user_id').notNull(),
  environment: text('environment').notNull(),
  isPro: integer('is_pro').notNull().default(0),
  plan: text('plan').notNull().default('free'),
  cadence: text('cadence'),
  source: text('source'),
  status: text('status').notNull(),
  productId: text('product_id'),
  subscriptionsJson: text('subscriptions_json').notNull().default('[]'),
  trialStartsAt: text('trial_starts_at'),
  trialEndsAt: text('trial_ends_at'),
  trialEverStartedAt: text('trial_ever_started_at'),
  trialConvertedAt: text('trial_converted_at'),
  currentPeriodStartsAt: text('current_period_starts_at'),
  currentPeriodEndsAt: text('current_period_ends_at'),
  graceEndsAt: text('grace_ends_at'),
  billingIssueAt: text('billing_issue_at'),
  lastBillingIssueAt: text('last_billing_issue_at'),
  lastBillingRecoveryAt: text('last_billing_recovery_at'),
  lastRenewalEventAt: text('last_renewal_event_at'),
  cancelAtPeriodEnd: integer('cancel_at_period_end').notNull().default(0),
  pendingSync: integer('pending_sync').notNull().default(0),
  lastEventAt: text('last_event_at'),
  lastVerifiedAt: text('last_verified_at').notNull(),
  verifiedProjectId: text('verified_project_id').notNull(),
  refreshGeneration: integer('refresh_generation').notNull().default(0),
  refreshLeaseToken: text('refresh_lease_token'),
  refreshLeaseExpiresAt: text('refresh_lease_expires_at'),
  lastClientRefreshAt: text('last_client_refresh_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.environment, table.userId] }),
  maintenancePendingIdx: index('idx_billing_entitlements_pending').on(table.environment, table.pendingSync, table.updatedAt),
  maintenanceExpiryIdx: index('idx_billing_entitlements_expiry').on(
    table.environment, table.isPro, table.currentPeriodEndsAt, table.lastVerifiedAt, table.updatedAt
  )
}));

export const billingAccessProjection = sqliteTable('billing_access_projection', {
  userId: text('user_id').primaryKey(),
  environment: text('environment').notNull(),
  plan: text('plan').notNull(),
  validUntil: text('valid_until'),
  entitlementGeneration: integer('entitlement_generation').notNull().default(0),
  policyVersion: integer('policy_version').notNull(),
  mediaAccountingState: text('media_accounting_state').notNull().default('pending'),
  updatedAt: text('updated_at').notNull()
});

export const billingWebhookInbox = sqliteTable('billing_webhook_inbox', {
  id: text('id').primaryKey(),
  provider: text('provider').notNull(),
  projectId: text('project_id').notNull(),
  environment: text('environment').notNull(),
  eventId: text('event_id').notNull(),
  eventType: text('event_type').notNull(),
  eventTimestampAt: text('event_timestamp_at').notNull(),
  appUserId: text('app_user_id'),
  relatedAppUserIds: text('related_app_user_ids').notNull().default('[]'),
  userId: text('user_id'),
  productId: text('product_id'),
  metadataJson: text('metadata_json').notNull().default('{}'),
  status: text('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: text('next_attempt_at'),
  leaseToken: text('lease_token'),
  leaseExpiresAt: text('lease_expires_at'),
  processedAt: text('processed_at'),
  diagnosticCode: text('diagnostic_code'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  eventIdentityIdx: uniqueIndex('idx_billing_inbox_identity').on(table.provider, table.projectId, table.environment, table.eventId),
  statusIdx: index('idx_billing_inbox_due').on(table.status, table.nextAttemptAt, table.createdAt),
  projectDueIdx: index('idx_billing_inbox_project_due').on(table.environment, table.projectId, table.status, table.nextAttemptAt, table.createdAt),
  appUserIdx: index('idx_billing_inbox_app_user').on(table.environment, table.appUserId)
}));

export const billingAcquisitionOffers = sqliteTable('billing_acquisition_offers', {
  userId: text('user_id').notNull(),
  environment: text('environment').notNull(),
  accountCreatedAt: text('account_created_at'),
  firstQualifyingActionAt: text('first_qualifying_action_at'),
  eligibleAt: text('eligible_at'),
  claimedAt: text('claimed_at'),
  shownAt: text('shown_at'),
  dismissedAt: text('dismissed_at'),
  convertedAt: text('converted_at'),
  lastContextualTouchAt: text('last_contextual_touch_at'),
  lastContextualResource: text('last_contextual_resource'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.environment, table.userId] })
}));

/** Operator-approved accounts whose verified sandbox purchases count on production (T0034). */
export const billingSandboxApprovals = sqliteTable('billing_sandbox_approvals', {
  environment: text('environment').notNull(),
  userId: text('user_id').notNull(),
  reason: text('reason').notNull(),
  note: text('note'),
  approvedAt: text('approved_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.environment, table.userId] })
}));

export const publicFunnelCounts = sqliteTable('public_funnel_counts', {
  day: text('day').notNull(),
  kind: text('kind').notNull(),
  entryPage: text('entry_page').notNull(),
  entryVersion: text('entry_version').notNull(),
  source: text('source').notNull(),
  medium: text('medium').notNull(),
  campaign: text('campaign').notNull(),
  ctaPage: text('cta_page').notNull(),
  ctaPlacement: text('cta_placement').notNull(),
  count: integer('count').notNull().default(0)
}, (table) => ({
  pk: primaryKey({ columns: [table.day, table.kind, table.entryPage, table.entryVersion, table.source, table.medium,
    table.campaign, table.ctaPage, table.ctaPlacement] })
}));

export const publicSignupReceipts = sqliteTable('public_signup_receipts', {
  userId: text('user_id').primaryKey().notNull(),
  countedOn: text('counted_on').notNull()
});

export const accountTrials = sqliteTable('account_trials', {
  userId: text('user_id').notNull(),
  environment: text('environment').notNull(),
  startsAt: text('starts_at').notNull(),
  endsAt: text('ends_at').notNull(),
  source: text('source').notNull(),
  reminderSentAt: text('reminder_sent_at'),
  endedRecordedAt: text('ended_recorded_at'),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.environment] }),
  endsIdx: index('idx_account_trials_ends').on(table.environment, table.endsAt)
}));

export const billingAnalyticsOutbox = sqliteTable('billing_analytics_outbox', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  environment: text('environment').notNull(),
  eventName: text('event_name').notNull(),
  dedupeKey: text('dedupe_key').notNull(),
  propertiesJson: text('properties_json').notNull(),
  status: text('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: text('next_attempt_at'),
  leaseToken: text('lease_token'),
  leaseExpiresAt: text('lease_expires_at'),
  deliveredAt: text('delivered_at'),
  diagnosticCode: text('diagnostic_code'),
  occurredAt: text('occurred_at').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  statusCheck: check('billing_analytics_outbox_status_check', sql`${table.status} IN ('pending','processing','delivered','failed','suppressed','discarded')`),
  dedupeIdx: uniqueIndex('idx_billing_analytics_dedupe').on(table.environment, table.dedupeKey),
  dueIdx: index('idx_billing_analytics_due').on(table.status, table.nextAttemptAt, table.createdAt),
  environmentDueIdx: index('idx_billing_analytics_environment_due').on(table.environment, table.status, table.nextAttemptAt, table.createdAt),
  cleanupIdx: index('idx_billing_analytics_cleanup').on(table.status, table.updatedAt)
}));

export const billingWebSubscriptions = sqliteTable('billing_web_subscriptions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  environment: text('environment').notNull(),
  provider: text('provider').notNull(),
  providerRef: text('provider_ref'),
  appUserId: text('app_user_id').notNull(),
  /** Receipt/notice recipient; cleared on account deletion. */
  customerEmail: text('customer_email'),
  cadence: text('cadence').notNull(),
  currency: text('currency').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  catalogVersion: integer('catalog_version').notNull(),
  state: text('state').notNull(),
  autoRenew: integer('auto_renew').notNull().default(1),
  mandateStatus: text('mandate_status'),
  checkoutExpiresAt: text('checkout_expires_at'),
  firstChargeAt: text('first_charge_at'),
  paidThroughAt: text('paid_through_at'),
  graceEndsAt: text('grace_ends_at'),
  retriesInCycle: integer('retries_in_cycle').notNull().default(0),
  lastRetryAt: text('last_retry_at'),
  cancelRequestedAt: text('cancel_requested_at'),
  /** 1 when account deletion deferred the RevenueCat customer deletion until this subscription ends. */
  rcCustomerCleanup: integer('rc_customer_cleanup').notNull().default(0),
  rcStatus: text('rc_status'),
  rcGivesAccess: integer('rc_gives_access'),
  rcAutoRenew: integer('rc_auto_renew'),
  rcPeriodStartsAt: text('rc_period_starts_at'),
  rcPeriodEndsAt: text('rc_period_ends_at'),
  rcUpdatedAt: text('rc_updated_at'),
  revision: integer('revision').notNull().default(0),
  nextSyncAt: text('next_sync_at'),
  syncLeaseToken: text('sync_lease_token'),
  syncLeaseExpiresAt: text('sync_lease_expires_at'),
  billingCountry: text('billing_country'),
  billingState: text('billing_state'),
  ipCountry: text('ip_country'),
  instrumentCountry: text('instrument_country'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  cadenceCheck: check('billing_web_subscriptions_cadence_check', sql`${table.cadence} IN ('monthly','annual')`),
  stateCheck: check('billing_web_subscriptions_state_check', sql`${table.state} IN ('checkout','active','grace','on_hold','expired','abandoned')`),
  userIdx: index('idx_web_subscriptions_user').on(table.userId),
  dueIdx: index('idx_web_subscriptions_due').on(table.environment, table.nextSyncAt)
}));

export const billingWebPayments = sqliteTable('billing_web_payments', {
  id: text('id').primaryKey(),
  subscriptionId: text('subscription_id').notNull(),
  userId: text('user_id').notNull(),
  environment: text('environment').notNull(),
  provider: text('provider').notNull(),
  providerPaymentId: text('provider_payment_id').notNull(),
  /** The provider's own payment reference, where it differs from the payment id; disputes are keyed by it. */
  providerReference: text('provider_reference'),
  kind: text('kind').notNull(),
  status: text('status').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  processedAt: text('processed_at'),
  scheduleAt: text('schedule_at'),
  coversFrom: text('covers_from'),
  coversUntil: text('covers_until'),
  rcPosted: integer('rc_posted').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  kindCheck: check('billing_web_payments_kind_check', sql`${table.kind} IN ('auth','charge','refund','chargeback')`),
  statusCheck: check('billing_web_payments_status_check', sql`${table.status} IN ('pending','success','failed','cancelled')`),
  providerIdx: uniqueIndex('idx_web_payments_provider').on(table.environment, table.provider, table.providerPaymentId, table.kind),
  subscriptionIdx: index('idx_web_payments_subscription').on(table.subscriptionId, table.processedAt),
  userIdx: index('idx_web_payments_user').on(table.userId)
}));

export const billingRcOutbox = sqliteTable('billing_rc_outbox', {
  id: text('id').primaryKey(),
  subscriptionId: text('subscription_id').notNull(),
  environment: text('environment').notNull(),
  sequence: integer('sequence').notNull(),
  priority: integer('priority').notNull().default(0),
  kind: text('kind').notNull(),
  payloadJson: text('payload_json').notNull(),
  status: text('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: text('next_attempt_at'),
  leaseToken: text('lease_token'),
  leaseExpiresAt: text('lease_expires_at'),
  diagnosticCode: text('diagnostic_code'),
  sentAt: text('sent_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  statusCheck: check('billing_rc_outbox_status_check', sql`${table.status} IN ('pending','processing','sent','failed','blocked')`),
  sequenceIdx: uniqueIndex('idx_rc_outbox_sequence').on(table.subscriptionId, table.sequence),
  dueIdx: index('idx_rc_outbox_due').on(table.environment, table.status, table.priority, table.nextAttemptAt, table.createdAt)
}));

export const emailOutbox = sqliteTable('email_outbox', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  category: text('category').notNull(),
  template: text('template').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  toEmail: text('to_email').notNull(),
  dataJson: text('data_json').notNull(),
  status: text('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: text('next_attempt_at'),
  leaseToken: text('lease_token'),
  leaseExpiresAt: text('lease_expires_at'),
  providerMessageId: text('provider_message_id'),
  diagnosticCode: text('diagnostic_code'),
  sentAt: text('sent_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  categoryCheck: check('email_outbox_category_check', sql`${table.category} IN ('billing','account')`),
  statusCheck: check('email_outbox_status_check', sql`${table.status} IN ('pending','processing','sent','failed','discarded')`),
  idempotencyIdx: uniqueIndex('email_outbox_idempotency_key_unique').on(table.idempotencyKey),
  dueIdx: index('idx_email_outbox_due').on(table.status, table.nextAttemptAt, table.createdAt),
  userIdx: index('idx_email_outbox_user').on(table.userId),
  cleanupIdx: index('idx_email_outbox_cleanup').on(table.status, table.updatedAt)
}));

export const appleSignInCredentials = sqliteTable('apple_sign_in_credentials', {
  userId: text('user_id').notNull(),
  clientId: text('client_id').notNull(),
  appleSub: text('apple_sub').notNull(),
  refreshToken: text('refresh_token').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.clientId] })
}));

export const mediaStorageObjects = sqliteTable('media_storage_objects', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  pathname: text('pathname').notNull(),
  mediaId: text('media_id').notNull(),
  role: text('role').notNull(),
  byteSize: integer('byte_size'),
  status: text('status').notNull(),
  reservationId: text('reservation_id'),
  deleteAttempts: integer('delete_attempts').notNull().default(0),
  lastErrorCode: text('last_error_code'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  unattachedExpiresAt: text('unattached_expires_at')
}, (table) => ({
  userStatusIdx: index('idx_media_storage_user_status').on(table.userId, table.status),
  cleanupIdx: index('idx_media_storage_cleanup').on(table.status, table.updatedAt),
  unattachedIdx: index('idx_media_storage_unattached').on(table.status, table.unattachedExpiresAt),
  pathnameIdx: uniqueIndex('idx_media_storage_pathname').on(table.pathname),
  mediaIdIdx: index('idx_media_storage_media_id').on(table.userId, table.mediaId)
}));

export const mediaUploadReservations = sqliteTable('media_upload_reservations', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  batchId: text('batch_id'),
  mediaId: text('media_id').notNull(),
  pathname: text('pathname').notNull(),
  expectedBytes: integer('expected_bytes').notNull(),
  acceptedBytes: integer('accepted_bytes').notNull().default(0),
  allowedPathnames: text('allowed_pathnames').notNull(),
  status: text('status').notNull().default('active'),
  uploadId: text('upload_id'),
  contentType: text('content_type'),
  partsJson: text('parts_json').notNull().default('{}'),
  leaseExpiresAt: text('lease_expires_at').notNull(),
  absoluteExpiresAt: text('absolute_expires_at').notNull(),
  lastActivityAt: text('last_activity_at').notNull(),
  revision: integer('revision').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  userStatusIdx: index('idx_media_reservations_user_status').on(table.userId, table.status, table.leaseExpiresAt),
  cleanupIdx: index('idx_media_reservations_cleanup').on(table.status, table.leaseExpiresAt),
  pathnameIdx: uniqueIndex('idx_media_reservations_pathname').on(table.pathname)
}));

export const reminderAccountSettings = sqliteTable('reminder_account_settings', {
  userId: text('user_id').primaryKey(),
  deliveryOptIn: integer('delivery_opt_in').notNull().default(0),
  timezone: text('timezone').notNull(),
  legacyMigratedAt: text('legacy_migrated_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  reactivationEnabled: integer('reactivation_enabled').notNull().default(0),
  photoPreviewsEnabled: integer('photo_previews_enabled').notNull().default(0),
  notificationDefaultsVersion: integer('notification_defaults_version').notNull().default(0),
  contextualOfferState: text('contextual_offer_state').notNull().default('unseen'),
  timezoneSource: text('timezone_source').notNull().default('device')
});

export const reminderSchedules = sqliteTable('reminder_schedules', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  kind: text('kind').notNull(),
  habitId: text('habit_id'),
  title: text('title'),
  destination: text('destination').notNull().default('home'),
  time: text('time').notNull(),
  daysOfWeek: text('days_of_week').notNull(),
  habitReminderMode: text('habit_reminder_mode').notNull().default('selected_days'),
  timezone: text('timezone').notNull(),
  enabled: integer('enabled').notNull().default(0),
  pausedDueToDowngrade: integer('paused_due_to_downgrade').notNull().default(0),
  revision: integer('revision').notNull().default(1),
  nextDueUtc: text('next_due_utc').notNull(),
  lastDeliveredAt: text('last_delivered_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  userKindIdx: index('idx_reminder_schedules_user_kind').on(table.userId, table.kind, table.enabled),
  builtinUniqueIdx: uniqueIndex('idx_reminder_schedules_builtin_unique').on(table.userId, table.kind)
    .where(sql`${table.kind} IN ('checkin','resurfacing')`),
  nextDueIdx: index('idx_reminder_schedules_due').on(table.enabled, table.nextDueUtc)
}));

export const reminderDeliveryOutbox = sqliteTable('reminder_delivery_outbox', {
  id: text('id').primaryKey(),
  occurrenceKey: text('occurrence_key').notNull().unique(),
  scheduleId: text('schedule_id'),
  scheduleRevision: integer('schedule_revision'),
  userId: text('user_id').notNull(),
  kind: text('kind').notNull(),
  localDay: text('local_day').notNull(),
  resurfacingKey: text('resurfacing_key'),
  categoryRef: text('category_ref'),
  activityGeneration: integer('activity_generation'),
  dueUtc: text('due_utc').notNull(),
  expiresAt: text('expires_at').notNull(),
  targetDeviceId: text('target_device_id'),
  status: text('status').notNull().default('pending'),
  nextAttemptAt: text('next_attempt_at'),
  leaseToken: text('lease_token'),
  leaseExpiresAt: text('lease_expires_at'),
  attempts: integer('attempts').notNull().default(0),
  diagnosticCode: text('diagnostic_code'),
  payload: text('payload').notNull(),
  submittedAt: text('submitted_at'),
  deliveredAt: text('delivered_at'),
  receivedAt: text('received_at'),
  openedAt: text('opened_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  statusDueIdx: index('idx_reminder_outbox_due').on(table.status, table.nextAttemptAt, table.dueUtc),
  expiryIdx: index('idx_reminder_outbox_expiry').on(table.status, table.expiresAt),
  leaseIdx: index('idx_reminder_outbox_lease').on(table.status, table.leaseExpiresAt),
  cleanupIdx: index('idx_reminder_outbox_cleanup').on(table.status, table.updatedAt),
  userDayIdx: index('idx_reminder_outbox_user_day').on(table.userId, table.localDay, table.status),
  resurfacingOnceIdx: uniqueIndex('idx_reminder_outbox_resurfacing_once').on(table.userId, table.resurfacingKey)
}));

export const retentionActivityState = sqliteTable('retention_activity_state', {
  userId: text('user_id').primaryKey(),
  lastForegroundAt: text('last_foreground_at'),
  lastTodayForegroundAt: text('last_today_foreground_at'),
  lastActionAt: text('last_action_at'),
  baselineAt: text('baseline_at').notNull(),
  cycleGeneration: integer('cycle_generation').notNull().default(1),
  completedStage: integer('completed_stage').notNull().default(0),
  firstNativeSeenAt: text('first_native_seen_at'),
  dayZeroHandledAt: text('day_zero_handled_at'),
  policyVersion: integer('policy_version').notNull().default(1),
  nextDueUtc: text('next_due_utc'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  dueIdx: index('idx_retention_activity_due').on(table.nextDueUtc),
  policyIdx: index('idx_retention_activity_policy').on(table.policyVersion, table.nextDueUtc)
}));

export const retentionActivityIntents = sqliteTable('retention_activity_intents', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  actionKind: text('action_kind'),
  foreground: integer('foreground', { mode: 'boolean' }).notNull().default(false),
  todaySurface: integer('today_surface', { mode: 'boolean' }).notNull().default(false),
  occurredAt: text('occurred_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: text('next_attempt_at').notNull(),
  leaseToken: text('lease_token'),
  leaseExpiresAt: text('lease_expires_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  dueIdx: index('idx_retention_activity_intents_due').on(table.nextAttemptAt, table.leaseExpiresAt, table.createdAt)
}));


export const retentionSourceExposures = sqliteTable('retention_source_exposures', {
  userId: text('user_id').notNull(),
  sourceIdentity: text('source_identity').notNull(),
  surface: text('surface').notNull(),
  exposedOn: text('exposed_on').notNull(),
  exposedAt: text('exposed_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.sourceIdentity, table.surface] }),
  recentIdx: index('idx_retention_source_exposures_recent').on(table.userId, table.exposedOn),
  cleanupIdx: index('idx_retention_source_exposures_cleanup').on(table.exposedAt)
}));

export const accountRuntimeState = sqliteTable('account_runtime_state', {
  id: integer('id').primaryKey(),
  exportRequestsEnabled: integer('export_requests_enabled').notNull().default(0),
  deletionAcceptanceEnabled: integer('deletion_acceptance_enabled').notNull().default(0),
  updatedAt: text('updated_at').notNull()
});

export const accountLifecycle = sqliteTable('account_lifecycle', {
  userId: text('user_id').primaryKey(),
  state: text('state').notNull().default('active'),
  contentRevision: integer('content_revision').notNull().default(0),
  deletionJobId: text('deletion_job_id'),
  deletionAcceptedAt: text('deletion_accepted_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
});

export const analyticsConsent = sqliteTable('analytics_consent', {
  userId: text('user_id').primaryKey(),
  state: text('state').notNull(),
  revision: integer('revision').notNull().default(1),
  decidedAt: text('decided_at'),
  deferralCount: integer('deferral_count').notNull().default(0),
  source: text('source').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  stateCheck: check('analytics_consent_state_check', sql`${table.state} IN ('unknown','allowed','denied')`),
  deferralCountCheck: check('analytics_consent_deferral_count_check', sql`${table.deferralCount} BETWEEN 0 AND 3 AND (${table.state} != 'unknown' OR ${table.deferralCount} < 3)`),
  sourceCheck: check('analytics_consent_source_check', sql`${table.source} IN ('account','anonymous')`)
}));

export const accountAnalyticsMeasurement = sqliteTable('account_analytics_measurement', {
  userId: text('user_id').primaryKey(),
  consentRevision: integer('consent_revision').notNull(),
  observedFromAt: text('observed_from_at').notNull(),
  verifiedSignupAt: text('verified_signup_at'),
  cohortEligible: integer('cohort_eligible').notNull().default(0),
  signupEmittedAt: text('signup_emitted_at'),
  storyThresholdAt: text('story_threshold_at'),
  qualifyingActionAt: text('qualifying_action_at'),
  storyViewedAt: text('story_viewed_at'),
  activatedAt: text('activated_at'),
  acquisitionSource: text('acquisition_source'),
  acquisitionMedium: text('acquisition_medium'),
  acquisitionCampaign: text('acquisition_campaign'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
});

export const analyticsErasureHandoffs = sqliteTable('analytics_erasure_handoffs', {
  userId: text('user_id').primaryKey(),
  requestedAt: text('requested_at').notNull(),
  dueAt: text('due_at').notNull(),
  status: text('status').notNull().default('pending'),
  completedAt: text('completed_at'),
  updatedAt: text('updated_at').notNull()
});

export const accountExportJobs = sqliteTable('account_export_jobs', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  requestKey: text('request_key').notNull(),
  state: text('state').notNull().default('queued'),
  phase: text('phase').notNull().default('snapshot'),
  generation: integer('generation').notNull().default(1),
  captureAttempts: integer('capture_attempts').notNull().default(0),
  snapshotRevision: integer('snapshot_revision'),
  snapshotAt: text('snapshot_at'),
  snapshotCursorJson: text('snapshot_cursor_json'),
  generatedAt: text('generated_at').notNull(),
  readyAt: text('ready_at'),
  expiresAt: text('expires_at'),
  archivePathname: text('archive_pathname'),
  multipartUploadId: text('multipart_upload_id'),
  multipartPartSize: integer('multipart_part_size'),
  archiveBytes: integer('archive_bytes'),
  progressEntries: integer('progress_entries').notNull().default(0),
  progressBytes: integer('progress_bytes').notNull().default(0),
  totalEntries: integer('total_entries'),
  totalBytes: integer('total_bytes'),
  leaseToken: text('lease_token'),
  leaseExpiresAt: text('lease_expires_at'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: text('next_attempt_at'),
  errorCode: text('error_code'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  userRequestIdx: uniqueIndex('idx_account_exports_user_request').on(table.userId, table.requestKey),
  dueIdx: index('idx_account_exports_due').on(table.state, table.nextAttemptAt, table.createdAt),
  expiryIdx: index('idx_account_exports_expiry').on(table.state, table.expiresAt),
  userCreatedIdx: index('idx_account_exports_user_created').on(table.userId, table.createdAt)
}));

export const accountExportArtifacts = sqliteTable('account_export_artifacts', {
  jobId: text('job_id').notNull(),
  generation: integer('generation').notNull(),
  artifactKey: text('artifact_key').notNull(),
  documentPath: text('document_path').notNull(),
  sequence: integer('sequence').notNull(),
  pathname: text('pathname').notNull(),
  byteSize: integer('byte_size').notNull(),
  crc32: integer('crc32'),
  entryIndex: integer('entry_index'),
  zipPath: text('zip_path'),
  localOffset: integer('local_offset'),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.jobId, table.generation, table.artifactKey] }),
  localOffsetIdx: index('idx_account_export_artifact_local')
    .on(table.jobId, table.generation, table.documentPath, table.localOffset)
}));

export const accountExportParts = sqliteTable('account_export_parts', {
  jobId: text('job_id').notNull(),
  generation: integer('generation').notNull(),
  partNumber: integer('part_number').notNull(),
  etag: text('etag').notNull(),
  byteSize: integer('byte_size').notNull(),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.jobId, table.generation, table.partNumber] })
}));

export const accountExportMediaPins = sqliteTable('account_export_media_pins', {
  jobId: text('job_id').notNull(),
  generation: integer('generation').notNull(),
  userId: text('user_id').notNull(),
  mediaId: text('media_id').notNull(),
  pathname: text('pathname').notNull(),
  byteSize: integer('byte_size').notNull(),
  crc32: integer('crc32'),
  crcState: integer('crc_state').notNull().default(4294967295),
  crcOffset: integer('crc_offset').notNull().default(0),
  entryIndex: integer('entry_index'),
  zipPath: text('zip_path'),
  localOffset: integer('local_offset'),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.jobId, table.generation, table.pathname] }),
  pathnameIdx: index('idx_account_export_pins_pathname').on(table.pathname, table.expiresAt)
}));

export const accountStorageProducers = sqliteTable('account_storage_producers', {
  id: text('id').primaryKey().notNull(),
  userId: text('user_id').notNull(),
  pathname: text('pathname').notNull(),
  operation: text('operation').notNull(),
  uploadId: text('upload_id'),
  state: text('state').notNull(),
  startedAt: text('started_at').notNull(),
  deadlineAt: text('deadline_at').notNull()
}, table => ({
  ownerIdx: index('idx_account_storage_producers_owner').on(table.userId, table.state),
  uploadIdx: index('idx_account_storage_producers_upload').on(table.pathname, table.uploadId),
  operationCheck: check('account_storage_producers_operation_check', sql`${table.operation} IN ('put','create','part','complete')`),
  stateCheck: check('account_storage_producers_state_check', sql`${table.state} IN ('pending','uncertain','multipart')`)
}));

export const accountExportGenerations = sqliteTable('account_export_generations', {
  jobId: text('job_id').notNull().references(() => accountExportJobs.id, { onDelete: 'cascade' }),
  generation: integer('generation').notNull(),
  snapshotSealedAt: text('snapshot_sealed_at'),
  planCursorJson: text('plan_cursor_json'),
  progressAt: text('progress_at').notNull(),
  scratchExpiresAt: text('scratch_expires_at').notNull(),
  entryCount: integer('entry_count'),
  centralOffset: integer('central_offset'),
  centralSize: integer('central_size'),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.jobId, table.generation] }),
  progressIdx: index('idx_account_export_generations_progress').on(table.progressAt, table.scratchExpiresAt),
  entryCountCheck: check('account_export_generations_entry_count_check', sql`${table.entryCount} IS NULL OR ${table.entryCount} >= 0`),
  centralOffsetCheck: check('account_export_generations_central_offset_check', sql`${table.centralOffset} IS NULL OR ${table.centralOffset} >= 0`),
  centralSizeCheck: check('account_export_generations_central_size_check', sql`${table.centralSize} IS NULL OR ${table.centralSize} >= 0`)
}));

export const accountExportEntries = sqliteTable('account_export_entries', {
  jobId: text('job_id').notNull(),
  generation: integer('generation').notNull(),
  entryIndex: integer('entry_index').notNull(),
  path: text('path').notNull(),
  byteSize: integer('byte_size').notNull(),
  crc32: integer('crc32').notNull(),
  localOffset: integer('local_offset').notNull(),
  centralOffset: integer('central_offset').notNull(),
  sourceKind: text('source_kind').notNull(),
  sourceRef: text('source_ref').notNull(),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.jobId, table.generation, table.entryIndex] }),
  generationFk: foreignKey({
    columns: [table.jobId, table.generation],
    foreignColumns: [accountExportGenerations.jobId, accountExportGenerations.generation]
  }).onDelete('cascade'),
  pathIdx: uniqueIndex('idx_account_export_entries_path').on(table.jobId, table.generation, table.path),
  localOffsetIdx: index('idx_account_export_entries_local').on(table.jobId, table.generation, table.localOffset),
  centralOffsetIdx: index('idx_account_export_entries_central').on(table.jobId, table.generation, table.centralOffset),
  entryIndexCheck: check('account_export_entries_entry_index_check', sql`${table.entryIndex} >= 0`),
  byteSizeCheck: check('account_export_entries_byte_size_check', sql`${table.byteSize} >= 0`),
  localOffsetCheck: check('account_export_entries_local_offset_check', sql`${table.localOffset} >= 0`),
  centralOffsetCheck: check('account_export_entries_central_offset_check', sql`${table.centralOffset} >= 0`),
  sourceKindCheck: check('account_export_entries_source_kind_check', sql`${table.sourceKind} IN ('artifact','media')`)
}));

export const accountDeletionChallenges = sqliteTable('account_deletion_challenges', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  sessionDigest: text('session_digest').notNull(),
  emailDigest: text('email_digest').notNull(),
  state: text('state').notNull().default('pending'),
  verifyAttempts: integer('verify_attempts').notNull().default(0),
  proofDigest: text('proof_digest'),
  proofExpiresAt: text('proof_expires_at'),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  userCreatedIdx: index('idx_account_deletion_challenges_user').on(table.userId, table.createdAt)
}));

export const accountDeletionJobs = sqliteTable('account_deletion_jobs', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().unique(),
  requestKey: text('request_key').notNull().unique(),
  state: text('state').notNull().default('queued'),
  phase: text('phase').notNull().default('revoke'),
  authUserDeleted: integer('auth_user_deleted').notNull().default(0),
  revenueCatDeleted: integer('revenuecat_deleted').notNull().default(0),
  storageCursor: text('storage_cursor'),
  storageSweep: integer('storage_sweep').notNull().default(0),
  lateStorageSweep: integer('late_storage_sweep').notNull().default(0),
  leaseToken: text('lease_token'),
  leaseExpiresAt: text('lease_expires_at'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: text('next_attempt_at'),
  errorCode: text('error_code'),
  providerRefsJson: text('provider_refs_json').notNull().default('[]'),
  acceptedAt: text('accepted_at').notNull(),
  completedAt: text('completed_at'),
  retireAt: text('retire_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  dueIdx: index('idx_account_deletions_due').on(table.state, table.nextAttemptAt, table.acceptedAt),
  retireIdx: index('idx_account_deletions_retire').on(table.state, table.retireAt)
}));
