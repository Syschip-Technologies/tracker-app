#!/bin/sh
set -eu

[ "$CONFIGURATION" = "Release" ] || exit 0
mobile_config="$PROJECT_DIR/App/capacitor.config.json"
mobile_metadata="$PROJECT_DIR/App/public/mobile-build.json"
fail() { echo "error: $1" >&2; exit 1; }

[ -f "$mobile_config" ] && [ -f "$mobile_metadata" ] || fail 'Run pnpm mobile:sync:preview ios or mobile:sync:production ios before archiving.'
dev_url=$(/usr/bin/plutil -extract server.url raw -o - "$mobile_config" 2>/dev/null) || dev_url=''
if [ -n "$dev_url" ]; then
  # Only the internal dev build (pnpm mobile:dev-shell:ios) may point at a dev server: preview, over tailnet HTTPS.
  case "$dev_url" in https://*.ts.net) ;; *) fail 'Release archives cannot use a development server URL.' ;; esac
  [ "$(/usr/bin/plutil -extract environment raw -o - "$mobile_metadata")" = preview ] || fail 'Only preview builds may use a development server.'
fi
cleartext=$(/usr/bin/plutil -extract server.cleartext raw -o - "$mobile_config" 2>/dev/null) || cleartext=''
[ "$cleartext" != "true" ] || fail 'Release archives cannot use a cleartext override.'
version=$(/usr/bin/plutil -extract version raw -o - "$mobile_metadata")
build=$(/usr/bin/plutil -extract buildNumber raw -o - "$mobile_metadata")
origin=$(/usr/bin/plutil -extract apiOrigin raw -o - "$mobile_metadata")
[ "$version" = "$MARKETING_VERSION" ] && [ "$build" = "$CURRENT_PROJECT_VERSION" ] || fail 'Native version and bundled assets differ. Run the environment-specific mobile sync again.'
[ "$origin" = "$REMINDER_PREVIEW_ORIGIN" ] || fail 'The notification extension and bundled app must use the same backend origin.'
[ -f "$PROJECT_DIR/App/GoogleService-Info.plist" ] || fail 'Firebase configuration is missing.'
