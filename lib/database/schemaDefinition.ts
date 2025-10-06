export const expectedSchema = {
  habits: {
    columns: ['id', 'title', 'start_date', 'completed_at', 'description', 'created_at', 'updated_at'],
    createSql: `CREATE TABLE habits (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      completed_at TEXT,
      description TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  days: {
    columns: ['date', 'text', 'diary_entry', 'color', 'created_at', 'updated_at'],
    createSql: `CREATE TABLE days (
      date TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      diary_entry TEXT,
      color TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  },
  day_habits: {
    columns: ['day_date', 'habit_id'],
    createSql: `CREATE TABLE day_habits (
      day_date TEXT NOT NULL,
      habit_id TEXT NOT NULL,
      PRIMARY KEY (day_date, habit_id),
      FOREIGN KEY (day_date) REFERENCES days(date) ON DELETE CASCADE,
      FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
    )`
  }
} as const;

export const expectedTables = Object.keys(expectedSchema) as Array<keyof typeof expectedSchema>;

export const dropStatements = [
  'DROP TABLE IF EXISTS day_habits',
  'DROP TABLE IF EXISTS days',
  'DROP TABLE IF EXISTS habits'
];
