import { sqliteTable, text, primaryKey, integer, real, index, uniqueIndex, foreignKey } from 'drizzle-orm/sqlite-core';
import { relations } from 'drizzle-orm';

export const habits = sqliteTable('habits', {
  id: text('id').notNull(),
  title: text('title').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  completedAt: text('completed_at'),
  description: text('description'),
  missedEntryMode: text('missed_entry_mode').notNull().default('neutral'),
  archivedAt: text('archived_at'),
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
  habitDateIdx: index('idx_habit_entries_habit_date').on(table.userId, table.habitId, table.entryDate),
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
  originalPathname: text('original_pathname').notNull(),
  thumbPathname: text('thumb_pathname').notNull(),
  originalContentType: text('original_content_type').notNull(),
  thumbContentType: text('thumb_content_type').notNull(),
  originalBytes: integer('original_bytes'),
  thumbBytes: integer('thumb_bytes'),
  originalWidth: integer('original_width'),
  originalHeight: integer('original_height'),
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
  daySortIdx: index('idx_day_media_day_sort').on(table.userId, table.dayDate, table.sortOrder, table.createdAt)
}));

export const storyPhases = sqliteTable('story_phases', {
  id: text('id').notNull(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  startDate: text('start_date').notNull(),
  startDatePrecision: text('start_date_precision').notNull().default('day'),
  startDateApproximate: integer('start_date_approximate', { mode: 'boolean' }).notNull().default(false),
  endDate: text('end_date'),
  endDatePrecision: text('end_date_precision'),
  endDateApproximate: integer('end_date_approximate', { mode: 'boolean' }).notNull().default(false),
  categoryId: text('category_id'),
  colorKey: text('color_key').notNull().default('violet'),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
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
  eventDateApproximate: integer('event_date_approximate', { mode: 'boolean' }).notNull().default(false),
  category: text('category').notNull().default('none'),
  categoryId: text('category_id'),
  colorKey: text('color_key'),
  description: text('description'),
  phaseId: text('phase_id'),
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
  revokedAt: text('revoked_at')
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.deviceId] }),
  userEnabledIdx: index('idx_push_device_tokens_user_enabled').on(table.userId, table.enabled),
  tokenIdx: index('idx_push_device_tokens_token').on(table.fcmToken)
}));

export const billingPlanLimits = sqliteTable('billing_plan_limits', {
  plan: text('plan').primaryKey(),
  maxActiveHabits: integer('max_active_habits').notNull(),
  maxStoryItems: integer('max_story_items').notNull(),
  maxStorageBytes: integer('max_storage_bytes').notNull(),
  maxAccountSchedules: integer('max_account_schedules').notNull(),
  maxHabitSchedules: integer('max_habit_schedules').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
});

export const billingCustomers = sqliteTable('billing_customers', {
  userId: text('user_id').primaryKey(),
  environment: text('environment').notNull(),
  appUserId: text('app_user_id').notNull(),
  revenueCatId: text('revenue_cat_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  appUserEnvIdx: uniqueIndex('idx_billing_customers_app_user_env').on(table.environment, table.appUserId)
}));

export const billingEntitlements = sqliteTable('billing_entitlements', {
  userId: text('user_id').primaryKey(),
  isPro: integer('is_pro').notNull().default(0),
  plan: text('plan').notNull().default('free'),
  cadence: text('cadence'),
  source: text('source'),
  status: text('status').notNull().default('active'),
  trialStartsAt: text('trial_starts_at'),
  trialEndsAt: text('trial_ends_at'),
  currentPeriodStartsAt: text('current_period_starts_at'),
  currentPeriodEndsAt: text('current_period_ends_at'),
  cancelAtPeriodEnd: integer('cancel_at_period_end').notNull().default(0),
  lastVerifiedAt: text('last_verified_at').notNull(),
  fencingGeneration: integer('fencing_generation').notNull().default(1),
  rawSnapshot: text('raw_snapshot'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
});

export const billingWebhookInbox = sqliteTable('billing_webhook_inbox', {
  id: text('id').primaryKey(),
  provider: text('provider').notNull().default('revenuecat'),
  environment: text('environment').notNull(),
  eventType: text('event_type').notNull(),
  appUserId: text('app_user_id').notNull(),
  userId: text('user_id'),
  payload: text('payload').notNull(),
  status: text('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  leaseToken: text('lease_token'),
  leaseExpiresAt: text('lease_expires_at'),
  processedAt: text('processed_at'),
  lastError: text('last_error'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  statusIdx: index('idx_billing_inbox_status').on(table.status, table.createdAt),
  appUserIdx: index('idx_billing_inbox_app_user').on(table.appUserId)
}));

export const billingAcquisitionOffers = sqliteTable('billing_acquisition_offers', {
  userId: text('user_id').primaryKey(),
  firstQualifyingActionAt: text('first_qualifying_action_at'),
  shownAt: text('shown_at'),
  dismissedAt: text('dismissed_at'),
  convertedAt: text('converted_at'),
  lastContextualTouchAt: text('last_contextual_touch_at'),
  lastContextualResource: text('last_contextual_resource'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
});

export const mediaStorageObjects = sqliteTable('media_storage_objects', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  pathname: text('pathname').notNull(),
  mediaId: text('media_id').notNull(),
  role: text('role').notNull().default('original'),
  byteSize: integer('byte_size').notNull().default(0),
  status: text('status').notNull().default('stored'),
  reservationId: text('reservation_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  userStatusIdx: index('idx_media_storage_user_status').on(table.userId, table.status),
  pathnameIdx: uniqueIndex('idx_media_storage_pathname').on(table.pathname),
  mediaIdIdx: index('idx_media_storage_media_id').on(table.userId, table.mediaId)
}));

export const mediaUploadReservations = sqliteTable('media_upload_reservations', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  batchId: text('batch_id'),
  mediaId: text('media_id').notNull(),
  expectedBytes: integer('expected_bytes').notNull(),
  allowedPathnames: text('allowed_pathnames').notNull(),
  status: text('status').notNull().default('active'),
  leaseExpiresAt: text('lease_expires_at').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  userStatusIdx: index('idx_media_reservations_user_status').on(table.userId, table.status, table.leaseExpiresAt)
}));

export const reminderSchedules = sqliteTable('reminder_schedules', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  kind: text('kind').notNull(),
  habitId: text('habit_id'),
  title: text('title'),
  time: text('time').notNull(),
  daysOfWeek: text('days_of_week').notNull(),
  timezone: text('timezone').notNull(),
  enabled: integer('enabled').notNull().default(1),
  pausedDueToDowngrade: integer('paused_due_to_downgrade').notNull().default(0),
  nextDueUtc: text('next_due_utc').notNull(),
  lastDeliveredAt: text('last_delivered_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  userKindIdx: index('idx_reminder_schedules_user_kind').on(table.userId, table.kind, table.enabled),
  nextDueIdx: index('idx_reminder_schedules_due').on(table.enabled, table.nextDueUtc)
}));

export const reminderDeliveryOutbox = sqliteTable('reminder_delivery_outbox', {
  id: text('id').primaryKey(),
  scheduleId: text('schedule_id').notNull(),
  userId: text('user_id').notNull(),
  dueUtc: text('due_utc').notNull(),
  targetDeviceTokenId: text('target_device_token_id'),
  status: text('status').notNull().default('pending'),
  leaseToken: text('lease_token'),
  leaseExpiresAt: text('lease_expires_at'),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  payload: text('payload').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  statusDueIdx: index('idx_reminder_outbox_status_due').on(table.status, table.dueUtc)
}));

