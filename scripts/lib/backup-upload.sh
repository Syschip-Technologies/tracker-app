# Sourced by scripts/d1-backup.sh and scripts/supabase-auth-backup.sh (T0037).
# backup_upload <file> <key>: one PutObject with Content-MD5, so the bucket rejects a corrupted upload
# (Object Lock buckets also require it), then the stored object's ETag must equal the local MD5.
# Needs BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET and a key with write and read (HeadObject) but no delete.
backup_upload() {
  local file=$1 key=$2 stored
  aws s3api put-object --endpoint-url "$BACKUP_S3_ENDPOINT" --bucket "$BACKUP_S3_BUCKET" --key "$key" \
    --body "$file" --content-md5 "$(openssl dgst -md5 -binary "$file" | base64)" > /dev/null
  stored=$(aws s3api head-object --endpoint-url "$BACKUP_S3_ENDPOINT" --bucket "$BACKUP_S3_BUCKET" \
    --key "$key" --query ETag --output text | tr -d '"')
  [ "$stored" = "$(md5sum "$file" | cut -d' ' -f1)" ] || { echo "Stored $key differs from the local file." >&2; return 1; }
}
