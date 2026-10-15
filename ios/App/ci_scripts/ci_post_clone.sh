#!/bin/sh
# Xcode Cloud: prepare the bundled web app and Capacitor packages before Xcode resolves dependencies.
# Workflow environment (Xcode Cloud → Workflow → Environment; mark keys/plist as secrets):
#   AMD_MOBILE_ENV                         preview | production (selects the backend origin)
#   AMD_GOOGLE_SERVICE_INFO_PLIST_BASE64   base64 of ios/App/App/GoogleService-Info.plist
#   SUPABASE_URL, SUPABASE_KEY             public Supabase URL and publishable key
#   APPLE_TEAM_ID, NUXT_PUBLIC_BILLING_REVENUECAT_IOS_KEY, optional NUXT_PUBLIC_* flags
#   AMD_DEV_SERVER_URL                     dev-build workflow only: https://<device>.<tailnet>.ts.net (preview; internal testers only)
# The build number is Xcode Cloud's, so every TestFlight upload increases it.
set -eu

: "${AMD_MOBILE_ENV:?Set AMD_MOBILE_ENV to preview or production}"
: "${AMD_GOOGLE_SERVICE_INFO_PLIST_BASE64:?Set AMD_GOOGLE_SERVICE_INFO_PLIST_BASE64}"
cd "${CI_PRIMARY_REPOSITORY_PATH:?}"

export HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1
brew install node@24
export PATH="$(brew --prefix node@24)/bin:$PATH"
npm install --global pnpm@10.12.1
export PATH="$(npm prefix --global)/bin:$PATH"

printf '%s' "$AMD_GOOGLE_SERVICE_INFO_PLIST_BASE64" | base64 --decode > ios/App/App/GoogleService-Info.plist
export MOBILE_BUILD_NUMBER="${MOBILE_BUILD_NUMBER:-${CI_BUILD_NUMBER:?}}"

pnpm install --frozen-lockfile
pnpm "mobile:sync:${AMD_MOBILE_ENV}" ios
if [ -n "${AMD_DEV_SERVER_URL:-}" ]; then
  [ "$AMD_MOBILE_ENV" = preview ] || { echo "AMD_DEV_SERVER_URL is only allowed with AMD_MOBILE_ENV=preview" >&2; exit 1; }
  pnpm mobile:dev-shell:ios "$AMD_DEV_SERVER_URL"
fi
# Xcode Cloud never resolves packages itself; resolve here so plugin updates don't need a committed Package.resolved.
xcodebuild -resolvePackageDependencies -project ios/App/App.xcodeproj -scheme App
