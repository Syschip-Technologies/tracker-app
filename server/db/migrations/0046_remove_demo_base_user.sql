-- Demo mode is retired. Remove the shared synthetic demo identity's rows.
-- Idempotent: a no-op where demo data was never seeded. The demo identity was
-- read-only (no uploads, billing, exports or deletion), so media/storage and
-- account-operation tables cannot hold its rows. Children precede parents.
DELETE FROM habit_entries WHERE user_id='demo-base-user';
DELETE FROM habit_config_versions WHERE user_id='demo-base-user';
DELETE FROM day_habits WHERE user_id='demo-base-user';
DELETE FROM days WHERE user_id='demo-base-user';
DELETE FROM habits WHERE user_id='demo-base-user';
DELETE FROM home_resurfacing_daily_cache WHERE user_id='demo-base-user';
DELETE FROM home_resurfacing_history WHERE user_id='demo-base-user';
DELETE FROM home_resurfacing_seen WHERE user_id='demo-base-user';
DELETE FROM home_resurfacing_suppressions WHERE user_id='demo-base-user';
DELETE FROM retention_source_exposures WHERE user_id='demo-base-user';
DELETE FROM retention_activity_intents WHERE user_id='demo-base-user';
DELETE FROM retention_activity_state WHERE user_id='demo-base-user';
DELETE FROM user_preferences WHERE user_id='demo-base-user';
DELETE FROM account_lifecycle WHERE user_id='demo-base-user';
