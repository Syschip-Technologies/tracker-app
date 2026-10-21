-- Read-only login for the Supabase auth backup (T0037). Run in the SQL editor of the backed-up project,
-- replacing the password with a generated one (or a SCRAM-SHA-256 verifier, which keeps it out of logs).
-- Auth tables have RLS on, so the role needs BYPASSRLS. `postgres` cannot grant USAGE on the auth schema
-- (supabase_admin owns it); pg_read_all_data supplies it and is read-only by construction. Never use
-- `anon` for this: with BYPASSRLS its Storage and Realtime grants become writes.
create role auth_backup with login bypassrls password 'REPLACE_WITH_A_GENERATED_PASSWORD';
grant pg_read_all_data to auth_backup;
-- Session pooler URL: postgresql://auth_backup.<project-ref>:<password>@<pooler host from Connect>:5432/postgres
-- Verified on preview and production 2026-10-17: no writable table; reads the three auth tables.
