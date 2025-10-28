import { sqliteTable, text, primaryKey } from 'drizzle-orm/sqlite-core';
import { relations } from 'drizzle-orm';

export const habits = sqliteTable('habits', {
  id: text('id').notNull(),
  title: text('title').notNull(),
  startDate: text('start_date').notNull(),
  completedAt: text('completed_at'),
  description: text('description'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  userId: text('user_id').notNull()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.id] })
}));

export const days = sqliteTable('days', {
  date: text('date').notNull(),
  text: text('text').notNull(),
  diaryEntry: text('diary_entry'),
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

export const habitsRelations = relations(habits, ({ many }) => ({
  completedOn: many(dayHabits)
}));

export const daysRelations = relations(days, ({ many }) => ({
  completedHabits: many(dayHabits)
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

export const userPreferences = sqliteTable('user_preferences', {
  userId: text('user_id').primaryKey(),
  prefs: text('prefs').notNull(),
  updatedAt: text('updated_at').notNull()
});
