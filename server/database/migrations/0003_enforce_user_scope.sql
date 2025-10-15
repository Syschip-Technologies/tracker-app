-- Enforce user_id presence using simple triggers (SQLite/D1 friendly)

-- Prevent inserts without user_id
CREATE TRIGGER IF NOT EXISTS habits_require_user_id
BEFORE INSERT ON habits
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id required for habits');
END;

CREATE TRIGGER IF NOT EXISTS days_require_user_id
BEFORE INSERT ON days
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id required for days');
END;

CREATE TRIGGER IF NOT EXISTS day_habits_require_user_id
BEFORE INSERT ON day_habits
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id required for day_habits');
END;

-- Prevent updates that nullify user_id
CREATE TRIGGER IF NOT EXISTS habits_user_id_immutable
BEFORE UPDATE OF user_id ON habits
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id cannot be null');
END;

CREATE TRIGGER IF NOT EXISTS days_user_id_immutable
BEFORE UPDATE OF user_id ON days
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id cannot be null');
END;

CREATE TRIGGER IF NOT EXISTS day_habits_user_id_immutable
BEFORE UPDATE OF user_id ON day_habits
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id cannot be null');
END;

