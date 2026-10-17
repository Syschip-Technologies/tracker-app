-- Read-only login for the Supabase auth backup (T0037). Run in the SQL editor of the backed-up project,
-- replacing the password with a generated one (or a SCRAM-SHA-256 verifier, which keeps it out of logs).
-- Auth tables have RLS on, so the role needs BYPASSRLS. `postgres` cannot grant USAGE on the auth
-- schema (supabase_admin owns it), so the role inherits it from `anon`, the narrowest role that has it;
-- app data lives in D1, so anon reaches nothing else of ours here.
create role auth_backup with login bypassrls password 'REPLACE_WITH_A_GENERATED_PASSWORD';
grant anon to auth_backup;
grant select on auth.users, auth.identities, auth.mfa_factors to auth_backup;
-- Session pooler URL: postgresql://auth_backup.<project-ref>:<password>@<pooler host from Connect>:5432/postgres
-- Verified on preview 2026-10-17: reads the three tables, writes refused.
