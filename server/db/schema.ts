import { sqliteTable, text, primaryKey, integer, real, index, foreignKey } from 'drizzle-orm/sqlite-core';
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
  habitDateIdx: index('idx_habit_entries_habit_date').on(table.userId, table.habitId, table.entryDate)
}));

export const days = sqliteTable('days', {
  date: text('date').notNull(),
  text: text('summary').notNull(),
  journalEntry: text('journal_entry'),
  color: text('color').notNull(),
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
  originalPathname: text('original_pathname').notNull(),
  thumbPathname: text('thumb_pathname').notNull(),
  originalContentType: text('original_content_type').notNull(),
  thumbContentType: text('thumb_content_type').notNull(),
  originalBytes: integer('original_bytes'),
  thumbBytes: integer('thumb_bytes'),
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

export const milestonePhases = sqliteTable('milestone_phases', {
  id: text('id').notNull(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  colorKey: text('color_key').notNull().default('violet'),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.id] }),
  userStartDateIdx: index('idx_milestone_phases_user_start_date').on(table.userId, table.startDate),
  userSortOrderIdx: index('idx_milestone_phases_user_sort_order').on(table.userId, table.sortOrder)
}));

export const milestoneEvents = sqliteTable('milestone_events', {
  id: text('id').notNull(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  eventDate: text('event_date').notNull(),
  category: text('category').notNull().default('none'),
  colorKey: text('color_key'),
  description: text('description'),
  phaseId: text('phase_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.id] }),
  fkPhase: foreignKey(() => ({
    columns: [table.userId, table.phaseId],
    foreignColumns: [milestonePhases.userId, milestonePhases.id],
    name: 'fk_milestone_events_phase'
  })).onDelete('set null'),
  userEventDateIdx: index('idx_milestone_events_user_event_date').on(table.userId, table.eventDate),
  userPhaseIdx: index('idx_milestone_events_user_phase_id').on(table.userId, table.phaseId)
}));

export const milestoneEventMedia = sqliteTable('milestone_event_media', {
  userId: text('user_id').notNull(),
  eventId: text('event_id').notNull(),
  mediaId: text('media_id').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.eventId, table.mediaId] }),
  fkEvent: foreignKey(() => ({
    columns: [table.userId, table.eventId],
    foreignColumns: [milestoneEvents.userId, milestoneEvents.id],
    name: 'fk_milestone_event_media_event'
  })).onDelete('cascade'),
  fkMedia: foreignKey(() => ({
    columns: [table.userId, table.mediaId],
    foreignColumns: [media.userId, media.id],
    name: 'fk_milestone_event_media_media'
  })).onDelete('cascade'),
  eventSortIdx: index('idx_milestone_event_media_event_sort').on(table.userId, table.eventId, table.sortOrder, table.createdAt),
  mediaIdx: index('idx_milestone_event_media_media').on(table.userId, table.mediaId)
}));

export const milestonePlans = sqliteTable('milestone_plans', {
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
  userTargetDateIdx: index('idx_milestone_plans_user_target_date').on(table.userId, table.targetDate),
  userStatusIdx: index('idx_milestone_plans_user_status').on(table.userId, table.status)
}));

// Backward compatibility: older API endpoints still reference "bucket items".
// TODO: remove once UI + endpoints are fully migrated to plans.
export const milestoneBucketItems = milestonePlans;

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
  milestoneEvents: many(milestoneEventMedia)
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

export const milestoneEventsRelations = relations(milestoneEvents, ({ one, many }) => ({
  phase: one(milestonePhases, {
    fields: [milestoneEvents.userId, milestoneEvents.phaseId],
    references: [milestonePhases.userId, milestonePhases.id]
  }),
  media: many(milestoneEventMedia)
}));

export const milestoneEventMediaRelations = relations(milestoneEventMedia, ({ one }) => ({
  event: one(milestoneEvents, {
    fields: [milestoneEventMedia.userId, milestoneEventMedia.eventId],
    references: [milestoneEvents.userId, milestoneEvents.id]
  }),
  media: one(media, {
    fields: [milestoneEventMedia.userId, milestoneEventMedia.mediaId],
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
