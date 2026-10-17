#!/usr/bin/env bash
# Backs up the production D1 database and its KV deletion ledger (T0037): a logical export proven by a
# local restore (scripts/d1-backup.mjs), packed and encrypted to the same offline age key and bucket
# as the Supabase auth backup. Run by .github/workflows/d1-backup.yml.
#   CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID   token limited to D1 Edit (export is a POST) and Workers KV Storage Read
#   BACKUP_AGE_RECIPIENT, BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
#   D1_BACKUP_HEARTBEAT_URL    optional: pinged after a verified upload; an external monitor alerts when pings stop
#   D1_BACKUP_ENVIRONMENT      production (default) or preview
# Restore: docs/backup-recovery.md.
set -euo pipefail

: "${BACKUP_AGE_RECIPIENT:?}" "${BACKUP_S3_ENDPOINT:?}" "${BACKUP_S3_BUCKET:?}"
environment=${D1_BACKUP_ENVIRONMENT:-production}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
stamp=$(date -u +%Y%m%dT%H%M%SZ)
name="d1-$environment-$stamp"

node scripts/d1-backup.mjs export "$environment" --out "$work/$name"
tar -C "$work" -cf "$work/$name.tar" "$name"
age --recipient "$BACKUP_AGE_RECIPIENT" --output "$work/$name.tar.age" "$work/$name.tar"
# The manifest (table names, row counts, checksums, ledger head) holds no personal data.
cp "$work/$name/manifest.json" "$work/$name.json"

for file in "$name.tar.age" "$name.json"; do
  aws s3 cp --only-show-errors --endpoint-url "$BACKUP_S3_ENDPOINT" "$work/$file" "s3://$BACKUP_S3_BUCKET/d1/$environment/$file"
done
# Verify the upload by size before reporting success; retention is the bucket's lifecycle rule.
remote=$(aws s3api head-object --endpoint-url "$BACKUP_S3_ENDPOINT" --bucket "$BACKUP_S3_BUCKET" \
  --key "d1/$environment/$name.tar.age" --query ContentLength --output text)
[ "$remote" -eq "$(stat -c %s "$work/$name.tar.age")" ] || { echo 'Uploaded size differs.' >&2; exit 1; }

echo "[d1-backup] $name uploaded"
if [ -n "${D1_BACKUP_HEARTBEAT_URL:-}" ]; then curl -fsS -m 10 --retry 3 "$D1_BACKUP_HEARTBEAT_URL" > /dev/null; fi
