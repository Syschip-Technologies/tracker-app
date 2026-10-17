-- Read-only login for the Supabase auth backup (T0037). Run in the SQL editor of the backed-up project,
-- replacing the password with a generated one. Auth tables have RLS on, so the role needs BYPASSRLS;
-- if the project refuses that attribute, back up with the postgres role's session-pooler URL instead.
create role auth_backup with login bypassrls password 'REPLACE_WITH_A_GENERATED_PASSWORD';
grant usage on schema auth to auth_backup;
grant select on auth.users, auth.identities, auth.mfa_factors to auth_backup;
-- Session pooler URL: postgresql://auth_backup.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
