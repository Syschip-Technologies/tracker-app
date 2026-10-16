#!/bin/bash
# Runs on the Mac build host for `./agent mobile <slot> ios-device|ios-bundled` (scripts/agent.d/mobile.sh), which
# pushes the slot's HEAD to branch agent-build of ~/rohit/allmydays.git and the gitignored build inputs to
# ~/rohit/amd-build-inputs first. Builds the agent-owned clone ~/rohit/amd-build (the owner's ~/rohit/allmydays
# checkout is never touched) and installs it on the paired iPhone over Wi-Fi.
# Usage: mac-ios-build.sh <live|bundled> <device-id> [dev-server-url]; the signing keychain password arrives on stdin.
set -euo pipefail
kind="$1" device="$2" server_url="${3:-}"
password="$(cat)"
# shellcheck source=/dev/null
source ~/rohit/env.sh
keychain=~/rohit/signing.keychain-db
security unlock-keychain -p "$password" "$keychain"
unset password

repo=~/rohit/amd-build
inputs=~/rohit/amd-build-inputs
log=~/rohit/agent-build.log
[[ -d "$repo/.git" ]] || git clone -q -b agent-build ~/rohit/allmydays.git "$repo"
cd "$repo"
git fetch -q origin agent-build
git reset -q --hard FETCH_HEAD
git clean -qfd
cp "$inputs/.env.local" "$inputs/.env.mobile.preview" .
cp "$inputs/GoogleService-Info.plist" ios/App/App/

{
  pnpm install --frozen-lockfile
  pnpm mobile:sync:preview ios
  if [[ "$kind" == live ]]; then pnpm mobile:dev-shell:ios "$server_url"; fi
} > "$log" 2>&1 || { tail -20 "$log"; exit 1; }

# Live builds are Debug (inspectable, like ⌘R); bundled builds are Release, as TestFlight ships them.
config=Release
[[ "$kind" == live ]] && config=Debug
cd ios/App
xcodebuild -project App.xcodeproj -scheme App -configuration "$config" -destination generic/platform=iOS \
  -derivedDataPath ~/rohit/DerivedData-agent -allowProvisioningUpdates "OTHER_CODE_SIGN_FLAGS=--keychain $keychain" \
  build >> "$log" 2>&1 || { grep -E "error:|BUILD FAILED" "$log" | tail -10; exit 1; }
xcrun devicectl device install app --device "$device" ~/rohit/DerivedData-agent/Build/Products/"$config"-iphoneos/App.app >> "$log" 2>&1 \
  || { tail -5 "$log"; echo "Install failed: is the iPhone unlocked and on the same Wi-Fi as the Mac?"; exit 1; }
xcrun devicectl device process launch --terminate-existing --device "$device" co.allmydays.app >> "$log" 2>&1 || true
echo "Installed $kind build ($config) on the iPhone."
