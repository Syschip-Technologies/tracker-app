#!/usr/bin/env bash
# Backs up the production D1 database and its KV deletion ledger (T0037): a logical export proven by a
# local restore (scripts/d1-backup.mjs), packed and encrypted to the same offline age key and bucket
# as the Supabase auth backup. Run by .github/workflows/d1-backup.yml.
#   CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID   token limited to D1 Edit (export is a POST) and Workers KV Storage Read
#   BACKUP_AGE_RECIPIENT, BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY (read/write, no delete)
#   D1_BACKUP_HEARTBEAT_URL    optional: pinged after a verified upload; an external monitor alerts when pings stop
#   D1_BACKUP_ENVIRONMENT      production (default) or preview
# Restore: docs/backup-recovery.md.
set -euo pipefail
source "$(dirname "$0")/lib/backup-upload.sh"

: "${BACKUP_AGE_RECIPIENT:?}" "${BACKUP_S3_ENDPOINT:?}" "${BACKUP_S3_BUCKET:?}"
environment=${D1_BACKUP_ENVIRONMENT:-production}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
stamp=$(date -u +%Y%m%dT%H%M%SZ)
name="d1-$environment-$stamp"

node scripts/d1-backup.mjs export "$environment" --out "$work/$name"
# Everything, manifest included, goes up encrypted; nothing about the database is readable in the bucket.
tar -C "$work" -czf "$work/$name.tar.gz" "$name"
age --recipient "$BACKUP_AGE_RECIPIENT" --output "$work/$name.tar.gz.age" "$work/$name.tar.gz"
# Retention is the bucket's lifecycle rule and Object Lock (docs/backup-recovery.md).
backup_upload "$work/$name.tar.gz.age" "d1/$environment/$name.tar.gz.age"

echo "[d1-backup] $name uploaded"
if [ -n "${D1_BACKUP_HEARTBEAT_URL:-}" ]; then curl -fsS -m 10 --retry 3 "$D1_BACKUP_HEARTBEAT_URL" > /dev/null; fi
