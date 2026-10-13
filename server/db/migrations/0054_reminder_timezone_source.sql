-- Account time zone follows the device until the user explicitly picks one.
-- 'device': updated from the device zone the app reports; 'user': chosen in Settings, kept as-is.
-- Existing rows start as 'device' (rows seeded before this fell back to UTC; nothing recorded a choice).
ALTER TABLE reminder_account_settings ADD COLUMN timezone_source TEXT NOT NULL DEFAULT 'device' CHECK (timezone_source IN ('device','user'));
