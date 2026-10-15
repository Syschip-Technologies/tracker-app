#!/usr/bin/env bash
# Backs up Supabase Auth (Free plan has no managed backups; T0037): auth.users, auth.identities and
# auth.mfa_factors, with password hashes, in one consistent dump, encrypted to an age public key whose
# private key the owner keeps offline, then uploaded to S3-compatible storage. Every D1/R2 key depends
# on these user UUIDs. Run by .github/workflows/supabase-auth-backup.yml.
#   SUPABASE_AUTH_BACKUP_DB_URL   session-pooler URL (port 5432) of a role that can read the three tables past RLS
#   AUTH_BACKUP_AGE_RECIPIENT     age public key (age1...)
#   AUTH_BACKUP_S3_ENDPOINT, AUTH_BACKUP_S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY (write-only key preferred)
#   AUTH_BACKUP_HEARTBEAT_URL     optional: pinged after a verified upload; an external monitor alerts when pings stop
# Restore (rehearse on a disposable project first; unverified until T0037's rehearsal): age -d -i key.txt dump.age > auth.dump,
# then into a fresh project with no users yet: pg_restore --data-only --no-owner -d "$TARGET_DB_URL" auth.dump
set -euo pipefail

: "${SUPABASE_AUTH_BACKUP_DB_URL:?}" "${AUTH_BACKUP_AGE_RECIPIENT:?}" "${AUTH_BACKUP_S3_ENDPOINT:?}" "${AUTH_BACKUP_S3_BUCKET:?}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
stamp=$(date -u +%Y%m%dT%H%M%SZ)
tables=(auth.users auth.identities auth.mfa_factors)

# pg_dump runs with row security off, so it fails rather than silently dumping a filtered subset.
pg_dump "$SUPABASE_AUTH_BACKUP_DB_URL" --format=custom --data-only --no-owner --no-privileges \
  "${tables[@]/#/--table=}" --file="$work/auth.dump"

# The manifest proves what the dump holds without decrypting it: server version, row counts, checksum.
counts=$(psql "$SUPABASE_AUTH_BACKUP_DB_URL" -At -v ON_ERROR_STOP=1 -c "select json_build_object(
  'server_version', current_setting('server_version'),
  'users', (select count(*) from auth.users),
  'identities', (select count(*) from auth.identities),
  'mfa_factors', (select count(*) from auth.mfa_factors))")
listed=$(pg_restore --list "$work/auth.dump" | grep -c 'TABLE DATA auth ')
[ "$listed" -eq "${#tables[@]}" ] || { echo "Dump lists $listed of ${#tables[@]} tables." >&2; exit 1; }

age --recipient "$AUTH_BACKUP_AGE_RECIPIENT" --output "$work/auth-$stamp.dump.age" "$work/auth.dump"
printf '{"created_at":"%s","revision":"%s","counts":%s,"plaintext_sha256":"%s"}\n' "$stamp" "${GITHUB_SHA:-local}" "$counts" \
  "$(sha256sum "$work/auth.dump" | cut -d' ' -f1)" > "$work/auth-$stamp.json"

for file in "auth-$stamp.dump.age" "auth-$stamp.json"; do
  aws s3 cp --only-show-errors --endpoint-url "$AUTH_BACKUP_S3_ENDPOINT" "$work/$file" "s3://$AUTH_BACKUP_S3_BUCKET/supabase-auth/$file"
done
# Verify the upload by size before reporting success; retention is the bucket's lifecycle rule.
remote=$(aws s3api head-object --endpoint-url "$AUTH_BACKUP_S3_ENDPOINT" --bucket "$AUTH_BACKUP_S3_BUCKET" \
  --key "supabase-auth/auth-$stamp.dump.age" --query ContentLength --output text)
[ "$remote" -eq "$(stat -c %s "$work/auth-$stamp.dump.age")" ] || { echo 'Uploaded size differs.' >&2; exit 1; }

echo "[auth-backup] auth-$stamp: $counts"
if [ -n "${AUTH_BACKUP_HEARTBEAT_URL:-}" ]; then curl -fsS -m 10 --retry 3 "$AUTH_BACKUP_HEARTBEAT_URL" > /dev/null; fi
