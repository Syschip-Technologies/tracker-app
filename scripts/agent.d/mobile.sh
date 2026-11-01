# All My Days dev server and Capacitor/Android commands for agent-kit (sourced by config.sh).
# Uses kit core helpers: die, need, slot_port, ensure_slot_env_files, dev_server_running, open_in_new_terminal.

# Nuxt dev servers running from a worktree, whether or not they listen yet (a starting server has not bound its
# port), so a second launch never duplicates one that is still warming up.
dev_server_pids_for_worktree() {
  local wt_path="$1" pid
  for pid in $(pgrep -f '^node .*nuxt/bin/nuxt\.mjs dev' 2>/dev/null || true); do
    [[ "$(readlink "/proc/$pid/cwd" 2>/dev/null)" == "$wt_path" ]] && echo "$pid"
  done
  return 0
}

agent_cmd_dev() {
  need pnpm
  local target=""
  local force=0
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --force|-f) force=1 ;;
      *)
        [[ -z "$target" ]] || die "Usage: ./agent dev <root|${SLOT_RANGE}> [--force]"
        target="$1"
        ;;
    esac
    shift
  done
  [[ -n "$target" ]] || die "Usage: ./agent dev <root|${SLOT_RANGE}> [--force]"

  local wt_path port base_url dev_log_file title
  if [[ "$target" == "root" ]]; then
    wt_path="$REPO_ROOT"
    port="3000"
    base_url="http://127.0.0.1:$port"
    dev_log_file="$OPS_DIR/dev_logs/root.log"
    title="root-dev"
  else
    [[ " ${SLOTS[*]} " == *" $target "* ]] || die "Invalid dev target. Use: root or ${SLOTS[*]}"
    wt_path="$SLOT_BASE/$target"
    [[ -d "$wt_path" ]] || die "Missing slot clone: $wt_path"
    ensure_slot_env_files "$wt_path"
    port="$(slot_port "$target")"
    [[ -n "$port" ]] || die "Invalid slot: $target"
    base_url="http://127.0.0.1:$port"
    dev_log_file="$OPS_DIR/dev_logs/$target.log"
    title="${target}-dev"
  fi
  mkdir -p "$(dirname "$dev_log_file")" >/dev/null 2>&1 || true

  if [[ "$force" -ne 1 ]] && { dev_server_running "$port" "$base_url" || [[ -n "$(dev_server_pids_for_worktree "$wt_path")" ]]; }; then
    echo "Dev server already running (or starting) for $target at $base_url."
    echo "Use './agent dev $target --force' to launch another anyway."
    idle_watch dev "$target" "$port" "$dev_log_file" "$wt_path"
    return 0
  fi

  # Prefer `ts` (timestamps) if installed; otherwise run without it.
  local pipe_ts=""
  if command -v ts >/dev/null 2>&1; then
    pipe_ts="| ts"
  fi

  local cmd
  cmd="cd \"$wt_path\"; \
if [[ -f \"$REPO_ROOT/.env\" ]]; then set -a; source \"$REPO_ROOT/.env\"; set +a; fi; \
if [[ -f \"$REPO_ROOT/.env.local\" ]]; then set -a; source \"$REPO_ROOT/.env.local\"; set +a; fi; \
if [[ -z \"\${NUXT_HUB_CLOUDFLARE_ACCOUNT_ID:-}\" || -z \"\${NUXT_HUB_CLOUDFLARE_API_TOKEN:-}\" || -z \"\${NUXT_HUB_R2_ACCESS_KEY_ID:-}\" || -z \"\${NUXT_HUB_R2_SECRET_ACCESS_KEY:-}\" ]]; then \
  echo \"ERROR: Missing Cloudflare dev credentials in env.\"; \
  echo \"Expected: NUXT_HUB_CLOUDFLARE_ACCOUNT_ID, NUXT_HUB_CLOUDFLARE_API_TOKEN, NUXT_HUB_R2_ACCESS_KEY_ID, NUXT_HUB_R2_SECRET_ACCESS_KEY\"; \
  echo \"Fix: copy .env.example -> .env at repo root and fill values.\"; \
  exit 1; \
fi; \
echo \"== dev ($target) ==\"; echo \"URL: $base_url\"; echo \"LOG: $dev_log_file\"; echo; \
pnpm dev --host 0.0.0.0 --port $port 2>&1 $pipe_ts | tee -a \"$dev_log_file\""

  echo "Launching dev server in new terminal: $target ($base_url)"
  if ! open_in_new_terminal "$title" "$cmd"; then
    echo ""
    echo "Could not auto-open a terminal window."
    echo "Run this in another terminal:"
    echo "  $cmd"
    return 1
  fi
  # Stops it after a stretch with no browser connected and no rebuilds; `./agent pw-open` restarts it.
  idle_watch dev "$target" "$port" "$dev_log_file" "$wt_path"
}


android_adb_has_authorized_device() {
  local adb="$1"
  local devices

  devices="$(android_adb_quick "$adb" devices 2>/dev/null)" || return 1

  printf '%s\n' "$devices" | awk 'NR > 1 && $2 == "device" { found = 1 } END { exit !found }'
}

android_adb_is_windows_exe() {
  [[ "${1,,}" == *.exe ]]
}

android_adb_is_retryable_failure() {
  local status="$1"
  local error_file="$2"
  local output_file="$3"

  [[ "$status" -eq 124 ]] && return 0
  grep -Eqi \
    'UtilAcceptVsock|Wsl/Service/E_UNEXPECTED|Catastrophic failure|device .* not found|device offline|no devices/emulators found|cannot connect to daemon|protocol fault|connection reset' \
    "$error_file" "$output_file" 2>/dev/null
}

android_adb_run() {
  local adb="$1"
  shift

  local call_timeout="${ANDROID_ADB_CALL_TIMEOUT:-${ANDROID_ADB_TIMEOUT:-8s}}"
  local max_attempts="${ANDROID_ADB_RETRIES:-3}"
  [[ "$max_attempts" =~ ^[1-9][0-9]*$ ]] || max_attempts=3

  local output_file error_file
  output_file="$(mktemp -t allmydays-adb-out.XXXXXX)"
  error_file="$(mktemp -t allmydays-adb-err.XXXXXX)"

  local attempt status=1
  local saw_wsl_interop_failure=false
  for ((attempt = 1; attempt <= max_attempts; attempt += 1)); do
    : >"$output_file"
    : >"$error_file"
    if command -v timeout >/dev/null 2>&1; then
      if timeout --foreground --kill-after=2s "$call_timeout" "$adb" "$@" >"$output_file" 2>"$error_file"; then
        cat "$output_file"
        rm -f "$output_file" "$error_file"
        return 0
      else
        status=$?
      fi
    elif "$adb" "$@" >"$output_file" 2>"$error_file"; then
      cat "$output_file"
      rm -f "$output_file" "$error_file"
      return 0
    else
      status=$?
    fi

    if android_adb_is_windows_exe "$adb" \
      && { [[ "$status" -eq 124 ]] || grep -Eqi \
        'UtilAcceptVsock|Wsl/Service/E_UNEXPECTED|Catastrophic failure' \
        "$error_file" "$output_file" 2>/dev/null; }; then
      saw_wsl_interop_failure=true
    fi

    if ! android_adb_is_retryable_failure "$status" "$error_file" "$output_file"; then
      cat "$output_file"
      cat "$error_file" >&2
      rm -f "$output_file" "$error_file"
      return "$status"
    fi

    if [[ "$attempt" -lt "$max_attempts" ]]; then
      sleep $((attempt * 2))
    fi
  done

  cat "$output_file"
  if [[ "$saw_wsl_interop_failure" == true ]]; then
    echo "Windows ADB could not be launched because WSL interop timed out." >&2
    echo "This is a WSL transport failure, not an Android authorization result." >&2
    echo "Close running WSL work, run 'wsl --shutdown' in Windows PowerShell, reopen WSL, then retry." >&2
    rm -f "$output_file" "$error_file"
    return 125
  fi

  cat "$error_file" >&2
  rm -f "$output_file" "$error_file"
  return "$status"
}

android_adb_path() {
  if [[ -n "${ANDROID_ADB_EXE:-}" ]]; then
    [[ -x "$ANDROID_ADB_EXE" ]] || die "ANDROID_ADB_EXE is not executable: $ANDROID_ADB_EXE"
    echo "$ANDROID_ADB_EXE"
    return 0
  fi

  local candidate native_adb
  native_adb="$(command -v adb 2>/dev/null || true)"
  if [[ -n "$native_adb" ]] && android_adb_has_authorized_device "$native_adb"; then
    echo "$native_adb"
    return 0
  fi

  for candidate in \
    /mnt/c/Users/*/Downloads/platform-tools-latest-windows/platform-tools/adb.exe \
    /mnt/c/Users/*/AppData/Local/Android/Sdk/platform-tools/adb.exe
  do
    if [[ -x "$candidate" ]]; then
      echo "$candidate"
      return 0
    fi
  done

  if command -v adb.exe >/dev/null 2>&1; then
    command -v adb.exe
    return 0
  fi
  if [[ -n "$native_adb" ]]; then
    echo "$native_adb"
    return 0
  fi

  die "Could not find adb. Set ANDROID_ADB_EXE=/path/to/adb.exe or install Android platform-tools."
}

android_device_serial() {
  local adb="$1"
  local serial="${ANDROID_SERIAL:-}"
  local listing=""
  local devices=()
  local unauthorized=()
  local offline=()

  local waited=0
  local wait_seconds="${ANDROID_DEVICE_WAIT_SECONDS:-30}"
  [[ "$wait_seconds" =~ ^[0-9]+$ ]] || wait_seconds=30
  while true; do
    if listing="$(android_adb_quick "$adb" devices -l)"; then
      :
    else
      local status=$?
      if [[ "$status" -eq 125 ]]; then
        die "Unable to query Windows ADB because WSL interop is unavailable."
      fi
      die "ADB device query failed (exit $status)."
    fi

    mapfile -t devices < <(printf '%s\n' "$listing" | awk '{ gsub(/\r/, "") } NR > 1 && $2 == "device" { print $1 }')
    mapfile -t unauthorized < <(printf '%s\n' "$listing" | awk '{ gsub(/\r/, "") } NR > 1 && $2 == "unauthorized" { print $1 }')
    mapfile -t offline < <(printf '%s\n' "$listing" | awk '{ gsub(/\r/, "") } NR > 1 && $2 == "offline" { print $1 }')
    local requested_device_ready=false
    if [[ -n "$serial" ]]; then
      local listed_device
      for listed_device in "${devices[@]}"; do
        [[ "$listed_device" == "$serial" ]] && requested_device_ready=true
      done
    fi
    if [[ "$requested_device_ready" == true \
      || (-z "$serial" && "${#devices[@]}" -gt 0) \
      || "$waited" -ge "$wait_seconds" ]]; then
      break
    fi
    sleep 5
    waited=$((waited + 5))
  done

  if [[ -n "$serial" ]]; then
    local device
    for device in "${devices[@]}"; do
      [[ "$device" == "$serial" ]] && {
        echo "$serial"
        return 0
      }
    done
    die "ANDROID_SERIAL=$serial is not connected. Current devices: ${devices[*]:-(none)}"
  fi

  case "${#devices[@]}" in
    0)
      printf '%s\n' "$listing" >&2
      if [[ "${#unauthorized[@]}" -gt 0 ]]; then
        die "Android device ${unauthorized[*]} is connected but unauthorized. Unlock it and accept the USB debugging RSA prompt."
      fi
      if [[ "${#offline[@]}" -gt 0 ]]; then
        die "Android device ${offline[*]} is offline. Reconnect USB or restart ADB, then retry."
      fi
      die "ADB responded successfully, but no Android device became available within ${wait_seconds}s."
      ;;
    1)
      echo "${devices[0]}"
      ;;
    *)
      printf '%s\n' "$listing" >&2
      die "Multiple Android devices found. Set ANDROID_SERIAL=<serial> and rerun."
      ;;
  esac
}

android_adb_quick() {
  android_adb_run "$@"
}

android_device_metadata() {
  local adb="$1"
  local serial="$2"
  local model_var="$3"
  local release_var="$4"
  local metadata=""

  metadata="$(android_adb_quick "$adb" -s "$serial" shell \
    'getprop ro.product.model; getprop ro.build.version.release')"
  local values=()
  mapfile -t values < <(printf '%s\n' "$metadata" | tr -d '\r')
  printf -v "$model_var" '%s' "${values[0]:-}"
  printf -v "$release_var" '%s' "${values[1]:-}"
}

android_install_debug_apk() {
  local adb="$1"
  local serial="$2"
  local apk="$3"
  [[ -s "$apk" ]] || die "Android build did not produce the expected APK: $apk"

  local confirmed_serial
  confirmed_serial="$(ANDROID_SERIAL="$serial" android_device_serial "$adb")"
  [[ "$confirmed_serial" == "$serial" ]] || die "Android device $serial changed before installation."

  local install_path="$apk"
  if android_adb_is_windows_exe "$adb" && command -v wslpath >/dev/null 2>&1; then
    install_path="$(wslpath -w "$apk")"
  fi

  echo "Installing the debug APK through the selected ADB..."
  local install_output
  if ! install_output="$(ANDROID_ADB_CALL_TIMEOUT="${ANDROID_INSTALL_TIMEOUT:-3m}" \
    android_adb_quick "$adb" -s "$serial" install -r -t "$install_path")"; then
    die "ADB failed to install the debug APK on $serial."
  fi
  install_output="$(printf '%s\n' "$install_output" | tr -d '\r')"
  printf '%s\n' "$install_output"
  printf '%s\n' "$install_output" | grep -Eq '^Success$' \
    || die "ADB did not confirm a successful APK installation on $serial."
}

android_launch_package() {
  local adb="$1"
  local serial="$2"
  local package_name="$3"

  echo "Waking Android device and dismissing the keyguard if possible..."
  android_adb_quick "$adb" -s "$serial" shell input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
  android_adb_quick "$adb" -s "$serial" shell wm dismiss-keyguard >/dev/null 2>&1 || true

  local component
  component="$(
    android_adb_quick "$adb" -s "$serial" shell cmd package resolve-activity \
      --brief \
      -a android.intent.action.MAIN \
      -c android.intent.category.LAUNCHER \
      -p "$package_name" 2>/dev/null \
      | tr -d '\r' \
      | tail -n 1
  )"
  [[ "$component" == "$package_name/"* ]] || die "Could not resolve the launcher activity for $package_name after installation."

  local launch_output
  if ! launch_output="$(ANDROID_ADB_CALL_TIMEOUT="${ANDROID_LAUNCH_TIMEOUT:-30s}" \
    android_adb_quick "$adb" -s "$serial" shell am start -W -n "$component")"; then
    printf '%s\n' "$launch_output" >&2
    die "Android failed to start $component within ${ANDROID_LAUNCH_TIMEOUT:-30s}."
  fi
  launch_output="$(printf '%s\n' "$launch_output" | tr -d '\r')"
  printf '%s\n' "$launch_output"
  printf '%s\n' "$launch_output" | grep -Eq '^Status: (ok|timeout)$' || die "Android rejected the launch request for $component."

  local attempt foreground
  for attempt in 1 2 3 4 5; do
    foreground="$(
      android_adb_quick "$adb" -s "$serial" shell dumpsys activity activities 2>/dev/null \
        | tr -d '\r' \
        | sed -n '/ResumedActivity:/p' \
        | head -n 1 \
        || true
    )"
    if [[ "$foreground" == *"$component"* ]]; then
      echo "Confirmed foreground activity: $component"
      return 0
    fi
    sleep 1
  done

  local window_policy
  window_policy="$(android_adb_quick "$adb" -s "$serial" shell dumpsys window policy 2>/dev/null | tr -d '\r' || true)"
  if printf '%s\n' "$window_policy" | grep -q 'showing=true'; then
    die "The app started behind a secure lock screen. Unlock the Android device, then rerun this command."
  fi

  [[ -n "$foreground" ]] && echo "Current foreground state: $foreground" >&2
  die "Android reported launch success, but $component did not reach the foreground."
}

android_device_serial_quick() {
  local adb="$1"
  local serial="${ANDROID_SERIAL:-}"
  local listing
  local devices

  if listing="$(android_adb_quick "$adb" devices -l)"; then
    :
  else
    return $?
  fi
  mapfile -t devices < <(printf '%s\n' "$listing" | awk '{ gsub(/\r/, "") } NR > 1 && $2 == "device" { print $1 }')

  if [[ -n "$serial" ]]; then
    local device
    for device in "${devices[@]}"; do
      [[ "$device" == "$serial" ]] && {
        echo "$serial"
        return 0
      }
    done
    return 1
  fi

  [[ "${#devices[@]}" -eq 1 ]] || return 1
  echo "${devices[0]}"
}

mobile_note_dev_server_status() {
  local port="$1"
  local base_url="$2"
  local dev_log_file="$3"

  if dev_server_running "$port" "$base_url"; then
    echo "Nuxt dev server is reachable at $base_url."
    return 0
  fi

  echo "Nuxt dev server launched but is not reachable yet at $base_url."
  echo "Continuing with Android setup while Nuxt warms up."
  echo "Dev log: $dev_log_file"
  return 0
}

mobile_android_status() {
  local slot="$1"
  local wt_path="$2"
  local port="$3"
  local base_url="$4"
  local phone_base_url="$5"
  local dev_log_file="$6"
  local package_name="co.allmydays.app"

  local adb
  adb="$(android_adb_path)"

  echo "Mobile status"
  echo "  Slot: $slot"
  echo "  Package: $package_name"
  echo "  ADB: $adb"

  local serial
  if serial="$(android_device_serial_quick "$adb")"; then
    :
  else
    local device_status=$?
    if [[ "$device_status" -eq 125 ]]; then
      echo "  State: unavailable"
      echo "  Reason: WSL could not launch Windows ADB; device authorization was not checked."
      return 1
    fi
    echo "  State: off/inactive"
    echo "  Reason: no single authorized Android device was reachable quickly."
    echo "  Hint: connect one USB-debugging device, then run: $adb devices -l"
    return 0
  fi

  local model android_release
  android_device_metadata "$adb" "$serial" model android_release
  echo "  Device: ${model:-unknown} ${android_release:+(Android $android_release)} [$serial]"

  local package_path
  package_path="$(android_adb_quick "$adb" -s "$serial" shell pm path "$package_name" 2>/dev/null | tr -d '\r' | sed -n 's/^package://p' | head -n 1 || true)"
  if [[ -z "$package_path" ]]; then
    echo "  State: off/inactive"
    echo "  Reason: app is not installed on the connected device."
    echo "  Hint: install with ./agent mobile $slot android-live or ./agent mobile $slot android-bundled"
    return 0
  fi

  local pid running_state
  pid="$(android_adb_quick "$adb" -s "$serial" shell pidof "$package_name" 2>/dev/null | tr -d '\r' || true)"
  if [[ -n "$pid" ]]; then
    running_state="running (pid $pid)"
  else
    running_state="not running"
  fi

  local tmp_apk config_json server_url mode
  tmp_apk="$(mktemp -t allmydays-status.XXXXXX.apk)"
  config_json=""
  if android_adb_quick "$adb" -s "$serial" pull "$package_path" "$tmp_apk" >/dev/null 2>&1; then
    config_json="$(unzip -p "$tmp_apk" assets/capacitor.config.json 2>/dev/null || true)"
  fi
  rm -f "$tmp_apk" >/dev/null 2>&1 || true

  server_url="$(printf '%s' "$config_json" | sed -nE 's/.*"url"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' | head -n 1)"
  if [[ -z "$config_json" ]]; then
    mode="unknown"
  elif [[ -n "$server_url" ]]; then
    mode="live"
  else
    mode="bundled"
  fi

  local reverse_list reverse_state
  reverse_list="$(android_adb_quick "$adb" -s "$serial" reverse --list 2>/dev/null | tr -d '\r' || true)"
  if printf '%s\n' "$reverse_list" | grep -q "tcp:$port[[:space:]]\+tcp:$port"; then
    reverse_state="active for tcp:$port"
  else
    reverse_state="not active for tcp:$port"
  fi

  local dev_state="not reachable"
  if dev_server_running "$port" "$base_url"; then
    dev_state="reachable"
  fi

  if [[ "$mode" == "live" && "$server_url" == "$phone_base_url"* ]]; then
    echo "  Mode: live"
  elif [[ "$mode" == "live" ]]; then
    echo "  Mode: live/custom-server"
  elif [[ "$mode" == "bundled" ]]; then
    echo "  Mode: bundled"
  else
    echo "  Mode: unknown"
  fi

  echo "  App: $running_state"
  echo "  APK config: ${server_url:-bundled assets (no server.url)}"
  echo "  ADB reverse: $reverse_state"
  echo "  Dev server: $dev_state at $base_url"
  echo "  Dev log: $dev_log_file"

  if [[ "$mode" == "live" && "$reverse_state" != "active for tcp:$port" ]]; then
    echo "  Warning: live APK is installed but adb reverse is missing; the app may not reach $phone_base_url."
  fi
  if [[ "$mode" == "live" && "$dev_state" != "reachable" ]]; then
    echo "  Warning: live APK is installed but the slot dev server is not reachable."
  fi
  if [[ "$mode" == "bundled" && "$reverse_state" == "active for tcp:$port" ]]; then
    echo "  Note: bundled APK is installed, but adb reverse is still active from an earlier live session."
  fi
}

mobile_android_connect() {
  local slot="$1"
  local port="$2"
  local base_url="$3"
  local phone_base_url="$4"
  local package_name="co.allmydays.app"

  if ! dev_server_running "$port" "$base_url"; then
    die "Nuxt is not reachable at $base_url. Run './agent mobile $slot android-live' to start the server and install the live app."
  fi

  need unzip

  local adb serial model android_release
  adb="$(android_adb_path)"
  serial="$(android_device_serial "$adb")"
  android_device_metadata "$adb" "$serial" model android_release

  local package_path
  package_path="$(android_adb_quick "$adb" -s "$serial" shell pm path "$package_name" 2>/dev/null | tr -d '\r' | sed -n 's/^package://p' | head -n 1 || true)"
  [[ -n "$package_path" ]] || die "The live app is not installed on ${model:-the connected device}. Run './agent mobile $slot android-live' once."

  local tmp_apk config_json server_url
  tmp_apk="$(mktemp -t allmydays-connect.XXXXXX.apk)"
  if ! android_adb_quick "$adb" -s "$serial" pull "$package_path" "$tmp_apk" >/dev/null 2>&1; then
    rm -f "$tmp_apk" >/dev/null 2>&1 || true
    die "Could not inspect the installed app. Run './agent mobile $slot android-live' to refresh it."
  fi
  config_json="$(unzip -p "$tmp_apk" assets/capacitor.config.json 2>/dev/null || true)"
  rm -f "$tmp_apk" >/dev/null 2>&1 || true
  server_url="$(printf '%s' "$config_json" | sed -nE 's/.*"url"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' | head -n 1)"

  if [[ "$server_url" != "$phone_base_url"* ]]; then
    die "Installed app is not the $slot live build (configured URL: ${server_url:-bundled assets}). Run './agent mobile $slot android-live' once."
  fi

  echo "Using Android device: ${model:-unknown} ${android_release:+(Android $android_release)} [$serial]"
  echo "Restoring adb reverse: device tcp:$port -> host tcp:$port"
  android_adb_quick "$adb" -s "$serial" reverse "tcp:$port" "tcp:$port" >/dev/null

  echo "Launching $package_name..."
  android_launch_package "$adb" "$serial" "$package_name"

  echo ""
  echo "Mobile live connection is ready."
  echo "  Slot: $slot"
  echo "  Nuxt: $base_url"
  echo "  Phone URL via adb reverse: $phone_base_url"
}

# adb reverse lives in the USB connection, so a replug drops it. Connect once, then poll the phone's state and
# restore the reverse and relaunch the app each time it comes back. Runs until Ctrl+C.
mobile_android_watch() {
  local slot="$1"
  local port="$2"
  local package_name="co.allmydays.app"
  mobile_android_connect "$@"

  local adb serial state previous="device"
  adb="$(android_adb_path)"
  serial="$(android_device_serial "$adb")"
  echo ""
  echo "Watching $serial for USB replugs; the live app reconnects by itself. Ctrl+C to stop."
  while true; do
    sleep 3
    state="$(timeout --kill-after=2s 5s "$adb" -s "$serial" get-state 2>/dev/null | tr -d '\r' || true)"
    [[ "$state" == "device" ]] || state="gone"
    if [[ "$state" != "$previous" ]]; then
      if [[ "$state" == "device" ]]; then
        echo "$(date +%T) Phone is back: restoring adb reverse tcp:$port and relaunching the app."
        sleep 1
        if ! android_adb_quick "$adb" -s "$serial" reverse "tcp:$port" "tcp:$port" >/dev/null; then
          echo "  adb reverse failed (phone still settling?); retrying."
          continue
        fi
        android_launch_package "$adb" "$serial" "$package_name" >/dev/null 2>&1 || true
      else
        echo "$(date +%T) Phone disconnected; waiting for it."
      fi
      previous="$state"
    fi
  done
}

mobile_start_or_reuse_dev_server() {
  local slot="$1"
  local wt_path="$2"
  local port="$3"
  local base_url="$4"
  local phone_base_url="$5"
  local dev_log_file="$6"

  # Live builds call the origin they were loaded from (nativeApiOrigin in app/utils/capacitorRuntime.ts), so any
  # running server of this worktree serves every phone at once: reuse it, never start a second one.
  if dev_server_running "$port" "$base_url" || [[ -n "$(dev_server_pids_for_worktree "$wt_path")" ]]; then
    echo "Dev server already running (or starting) for $slot at $base_url; shared by every connected phone."
    mobile_wait_for_dev_server "$port" "$base_url" "$dev_log_file"
    return 0
  fi

  mkdir -p "$(dirname "$dev_log_file")" >/dev/null 2>&1 || true

  local pipe_ts=""
  if command -v ts >/dev/null 2>&1; then
    pipe_ts="| ts"
  fi

  local cmd
  cmd="cd \"$wt_path\"; \
if [[ -f \"$REPO_ROOT/.env\" ]]; then set -a; source \"$REPO_ROOT/.env\"; set +a; fi; \
if [[ -f \"$REPO_ROOT/.env.local\" ]]; then set -a; source \"$REPO_ROOT/.env.local\"; set +a; fi; \
export NUXT_PUBLIC_MOBILE_API_ORIGIN=\"$phone_base_url\"; \
if [[ -z \"\${NUXT_HUB_CLOUDFLARE_ACCOUNT_ID:-}\" || -z \"\${NUXT_HUB_CLOUDFLARE_API_TOKEN:-}\" || -z \"\${NUXT_HUB_R2_ACCESS_KEY_ID:-}\" || -z \"\${NUXT_HUB_R2_SECRET_ACCESS_KEY:-}\" ]]; then \
  echo \"ERROR: Missing Cloudflare dev credentials in env.\"; \
  echo \"Expected: NUXT_HUB_CLOUDFLARE_ACCOUNT_ID, NUXT_HUB_CLOUDFLARE_API_TOKEN, NUXT_HUB_R2_ACCESS_KEY_ID, NUXT_HUB_R2_SECRET_ACCESS_KEY\"; \
  echo \"Fix: copy .env.example -> .env at repo root and fill values.\"; \
  exit 1; \
fi; \
echo \"== mobile dev ($slot) ==\"; echo \"Browser URL: $base_url\"; echo \"Phone URL: $phone_base_url\"; echo \"LOG: $dev_log_file\"; echo; \
pnpm dev --host 0.0.0.0 --port $port 2>&1 $pipe_ts | tee -a \"$dev_log_file\""

  # Always its own terminal window, so its output stays visible and closing the window stops it.
  echo "Launching mobile dev server in new terminal: $slot ($base_url)"
  if ! open_in_new_terminal "${slot}-mobile-dev" "$cmd"; then
    echo ""
    echo "Could not auto-open a terminal window."
    echo "Run this in another terminal, then rerun this command:"
    echo "  $cmd"
    return 1
  fi
  mobile_wait_for_dev_server "$port" "$base_url" "$dev_log_file"
}

mobile_wait_for_dev_server() {
  local port="$1" base_url="$2" dev_log_file="$3" waited=0
  while ! dev_server_running "$port" "$base_url" && [[ "$waited" -lt 90 ]]; do
    sleep 2
    waited=$((waited + 2))
  done
  mobile_note_dev_server_status "$port" "$base_url" "$dev_log_file"
}

tailscale_cli() {
  if command -v tailscale >/dev/null 2>&1; then echo tailscale; return 0; fi
  local windows_cli="/mnt/c/Program Files/Tailscale/tailscale.exe"
  [[ -x "$windows_cli" ]] && { echo "$windows_cli"; return 0; }
  return 1
}

# iPhone dev build: `tailscale serve` publishes https://<this-pc>.<tailnet>.ts.net (tailnet-only) to the slot's
# dev server. The dev build bakes that URL, so switching slots only re-points the serve target. The same server
# also serves an Android live build through adb reverse at the same time.
mobile_ios_live() {
  local slot="$1" wt_path="$2" port="$3" base_url="$4" dev_log_file="$5"
  local ts state dns_name phone_base_url adb=""
  ts="$(tailscale_cli)" || die "Tailscale CLI not found. Install Tailscale on Windows (or in WSL) and sign in."
  state="$("$ts" status --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log(`${j.BackendState} ${String(j.Self?.DNSName||"").replace(/\.$/,"")}`)}catch{console.log("unknown -")}})')"
  dns_name="${state#* }"
  state="${state%% *}"
  [[ "$state" == "Running" && "$dns_name" == *.ts.net ]] || die "Tailscale is not signed in (state: $state). Sign in from the Tailscale tray icon, then retry."
  phone_base_url="https://$dns_name"

  mobile_start_or_reuse_dev_server "$slot" "$wt_path" "$port" "$base_url" "$phone_base_url" "$dev_log_file"
  # Windows Tailscale reaches the WSL dev server through WSL localhost forwarding.
  timeout 60 "$ts" serve --bg --yes --https=443 "http://localhost:$port" >/dev/null \
    || die "tailscale serve failed. Enable MagicDNS and HTTPS certificates in the Tailscale admin console (DNS page), then retry."
  echo "iPhone dev build URL: $phone_base_url -> $slot ($base_url)"
  IOS_PHONE_BASE_URL="$phone_base_url"
}

# Stops publishing the dev server to the iPhone dev build; the dev server keeps running for web and Android.
# The dev build stays installed until TestFlight replaces it (same bundle id, data kept); ios-live re-enables it.
mobile_ios_off() {
  local ts
  ts="$(tailscale_cli)" || die "Tailscale CLI not found."
  timeout 60 "$ts" serve reset >/dev/null || die "tailscale serve reset failed."
  echo "iPhone live mode off. To get the TestFlight build back: TestFlight app -> All My Days -> Install."
}

# Mac build host (T0039): builds on the Mac over SSH and installs on the paired iPhone (scripts/mac-ios-build.sh).
# live = dev shell loading this slot's dev server through Tailscale; bundled = the preview app as TestFlight ships it.
MAC_BUILD_HOST="${MAC_BUILD_HOST:-sanju@sanjits-macbook-air}"
MAC_IPHONE_ID="${MAC_IPHONE_ID:-00008101-000A1D4A2EE9001E}"

mobile_ios_device() {
  local wt_path="$1" kind="$2" server_url="${3:-}" inputs password
  inputs="$REPO_ROOT/.env.local"
  password="$(grep '^MAC_SIGNING_KEYCHAIN_PASSWORD=' "$inputs" 2>/dev/null | cut -d= -f2- | tr -d '"')"
  [[ -n "$password" ]] || die "MAC_SIGNING_KEYCHAIN_PASSWORD is missing from $inputs."
  echo "Pushing $(git -C "$wt_path" rev-parse --short HEAD) to the Mac..."
  git -C "$wt_path" push -q -f "$MAC_BUILD_HOST:rohit/allmydays.git" HEAD:refs/heads/agent-build
  # Gitignored build inputs: public Supabase URL/key and team ID, the preview env file, the Firebase plist.
  grep -E '^(SUPABASE_URL|SUPABASE_KEY|APPLE_TEAM_ID)=' "$inputs" \
    | ssh -o BatchMode=yes "$MAC_BUILD_HOST" 'umask 077; mkdir -p ~/rohit/amd-build-inputs; cat > ~/rohit/amd-build-inputs/.env.local'
  scp -q "$REPO_ROOT/.env.mobile.preview" "$REPO_ROOT/ios/App/App/GoogleService-Info.plist" "$REPO_ROOT/scripts/mac-ios-build.sh" \
    "$MAC_BUILD_HOST:rohit/amd-build-inputs/"
  echo "Building the $kind iPhone app on the Mac (a few minutes)..."
  printf '%s' "$password" | timeout 2400 ssh -o BatchMode=yes "$MAC_BUILD_HOST" \
    "bash ~/rohit/amd-build-inputs/mac-ios-build.sh $kind $MAC_IPHONE_ID '$server_url'"
}

agent_cmd_mobile() {
  local slot="${1:-}"
  local mode="${2:-android-live}"
  local bundled_api_origin="${3:-${NUXT_PUBLIC_MOBILE_API_ORIGIN:-https://preview.allmydays.co}}"
  [[ -n "$slot" ]] || die "Usage: ./agent mobile <root|${SLOT_RANGE}> [android-live|android-connect|android-watch|android-bundled|ios-live|ios-off|ios-device|ios-bundled|status] [api-origin]"
  [[ "$mode" == "android-live" || "$mode" == "android-connect" || "$mode" == "android-watch" || "$mode" == "android-bundled" || "$mode" == "ios-live" || "$mode" == "ios-off" || "$mode" == "ios-device" || "$mode" == "ios-bundled" || "$mode" == "status" ]] || die "Unsupported mobile mode: $mode (supported: android-live, android-connect, android-watch, android-bundled, ios-live, ios-off, ios-device, ios-bundled, status)"
  [[ "$slot" == "root" || " ${SLOTS[*]} " == *" $slot "* ]] || die "Invalid mobile target. Use: root or ${SLOTS[*]}"

  # root uses the repo checkout on port 3000 (same as ./agent dev root); slots use their clone and port.
  local wt_path port
  if [[ "$slot" == "root" ]]; then
    wt_path="$REPO_ROOT"
    port="3000"
    [[ "$mode" == "android-live" || "$mode" == "android-bundled" || "$mode" == "ios-live" || "$mode" == "ios-device" ]] && need pnpm
  else
    wt_path="$SLOT_BASE/$slot"
    [[ -d "$wt_path" ]] || die "Missing slot clone: $wt_path"
    if [[ "$mode" == "android-live" || "$mode" == "android-bundled" || "$mode" == "ios-live" || "$mode" == "ios-device" ]]; then
      need pnpm
      ensure_slot_env_files "$wt_path"
    fi
    port="$(slot_port "$slot")"
    [[ -n "$port" ]] || die "Invalid slot: $slot"
  fi

  local base_url phone_base_url dev_log_file
  base_url="http://127.0.0.1:$port"
  phone_base_url="http://localhost:$port"
  dev_log_file="$OPS_DIR/dev_logs/$slot.log"

  if [[ "$mode" == "status" ]]; then
    mobile_android_status "$slot" "$wt_path" "$port" "$base_url" "$phone_base_url" "$dev_log_file"
    return 0
  fi

  if [[ "$mode" == "android-connect" ]]; then
    mobile_android_connect "$slot" "$port" "$base_url" "$phone_base_url"
    return 0
  fi

  if [[ "$mode" == "android-watch" ]]; then
    mobile_android_watch "$slot" "$port" "$base_url" "$phone_base_url"
    return 0
  fi

  if [[ "$mode" == "ios-live" ]]; then
    mobile_ios_live "$slot" "$wt_path" "$port" "$base_url" "$dev_log_file"
    echo "Only when (re)installing the live app: ./agent mobile $slot ios-device"
    return 0
  fi

  if [[ "$mode" == "ios-off" ]]; then
    mobile_ios_off
    return 0
  fi

  if [[ "$mode" == "ios-device" ]]; then
    mobile_ios_live "$slot" "$wt_path" "$port" "$base_url" "$dev_log_file"
    mobile_ios_device "$wt_path" live "$IOS_PHONE_BASE_URL"
    return 0
  fi

  if [[ "$mode" == "ios-bundled" ]]; then
    mobile_ios_device "$wt_path" bundled
    return 0
  fi

  local adb serial model android_release
  adb="$(android_adb_path)"

  echo "Using adb: $adb"
  serial="$(android_device_serial "$adb")"
  android_device_metadata "$adb" "$serial" model android_release
  echo "Using Android device: ${model:-unknown} ${android_release:+(Android $android_release)} [$serial]"

  if [[ "$mode" == "android-live" ]]; then
    mobile_start_or_reuse_dev_server "$slot" "$wt_path" "$port" "$base_url" "$phone_base_url" "$dev_log_file"
  fi

  local android_dev_home java_home android_home
  android_dev_home="${ANDROID_DEV_HOME:-"$HOME/.local/android-dev"}"
  java_home="${JAVA_HOME:-"$android_dev_home/jdk-21"}"
  android_home="${ANDROID_HOME:-"$android_dev_home/android-sdk"}"

  [[ -x "$java_home/bin/java" ]] || die "Missing JDK at $java_home. Set JAVA_HOME or install JDK 21 there."
  [[ -d "$android_home" ]] || die "Missing Android SDK at $android_home. Set ANDROID_HOME or install the SDK there."
  [[ -f "$android_home/platforms/android-36/android.jar" ]] || die "Missing Android platform android-36 in $android_home."

  printf 'sdk.dir=%s\n' "$android_home" > "$wt_path/android/local.properties"

  case "$mode" in
    android-live)
      echo "Setting adb reverse: device tcp:$port -> host tcp:$port"
      android_adb_quick "$adb" -s "$serial" reverse "tcp:$port" "tcp:$port" >/dev/null

      echo "Syncing Capacitor Android config for live reload..."
      (
        cd "$wt_path"
        export JAVA_HOME="$java_home"
        export ANDROID_HOME="$android_home"
        export ANDROID_SDK_ROOT="$android_home"
        export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
        export CAPACITOR_DEV_SERVER_URL="$phone_base_url"
        export NUXT_PUBLIC_MOBILE_API_ORIGIN="$phone_base_url"
        if [[ ! -f .output/public/index.html ]]; then
          echo "Generating the missing Capacitor web shell for this clean slot clone..."
          pnpm mobile:generate
        fi
        pnpm exec cap sync android
        node scripts/normalize-capacitor-android.mjs android
      )
      ;;
    android-bundled)
      bundled_api_origin="${bundled_api_origin%/}"
      [[ -n "$bundled_api_origin" ]] || die "Missing bundled API origin. Pass it as the third arg or set NUXT_PUBLIC_MOBILE_API_ORIGIN."
      local bundled_app_env="${NUXT_PUBLIC_APP_ENV:-production}"

      echo "Removing adb reverse for tcp:$port if present..."
      android_adb_quick "$adb" -s "$serial" reverse --remove "tcp:$port" >/dev/null 2>&1 || true

      echo "Generating and syncing bundled Capacitor Android app..."
      echo "  API origin: $bundled_api_origin"
      echo "  App env: $bundled_app_env"
      (
        cd "$wt_path"
        export JAVA_HOME="$java_home"
        export ANDROID_HOME="$android_home"
        export ANDROID_SDK_ROOT="$android_home"
        export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
        unset CAPACITOR_DEV_SERVER_URL
        export NUXT_PUBLIC_APP_ENV="$bundled_app_env"
        export NUXT_PUBLIC_MOBILE_API_ORIGIN="$bundled_api_origin"
        pnpm mobile:generate
        pnpm exec cap sync android
        node scripts/normalize-capacitor-android.mjs android
      )
      ;;
  esac

  if [[ -d "$wt_path/android/app/src/main/assets/public" ]]; then
    find "$wt_path/android/app/src/main/assets/public" -type f \( -name '*.gz' -o -name '*.br' \) -delete
  fi

  echo "Building Android debug app..."
  (
    cd "$wt_path/android"
    export JAVA_HOME="$java_home"
    export ANDROID_HOME="$android_home"
    export ANDROID_SDK_ROOT="$android_home"
    export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
    if command -v timeout >/dev/null 2>&1; then
      timeout --foreground "${ANDROID_BUILD_TIMEOUT:-15m}" ./gradlew assembleDebug
    else
      ./gradlew assembleDebug
    fi
  )
  android_install_debug_apk "$adb" "$serial" "$wt_path/android/app/build/outputs/apk/debug/app-debug.apk"

  echo "Launching co.allmydays.app on device..."
  android_launch_package "$adb" "$serial" "co.allmydays.app"

  echo ""
  if [[ "$mode" == "android-live" ]]; then
    echo "Mobile live reload is running."
  else
    echo "Mobile bundled app is installed and running."
  fi
  echo "  Slot: $slot"
  echo "  Mode: $mode"
  if [[ "$mode" == "android-live" ]]; then
    echo "  Nuxt: $base_url"
    echo "  Phone URL via adb reverse: $phone_base_url"
    echo "  Dev log: $dev_log_file"
  else
    echo "  API origin: $bundled_api_origin"
  fi
}

agent_cmd_mobile_gate_android() {
  need git
  need node
  need pnpm
  need sha256sum

  local target="${1:-}"
  local api_origin="${2:-${MOBILE_GATE_API_ORIGIN:-https://preview.allmydays.co}}"
  local package_name="co.allmydays.app"
  [[ -n "$target" ]] || die "Usage: ./agent mobile-gate-android <root|${SLOT_RANGE}> [api-origin]"
  [[ "$target" == "root" || " ${SLOTS[*]} " == *" $target "* ]] || die "Invalid target. Use: root or ${SLOTS[*]}"

  api_origin="${api_origin%/}"
  [[ "$api_origin" =~ ^https://[^[:space:]]+$ ]] || die "Mobile gate API origin must be an HTTPS URL: $api_origin"

  local wt_path
  if [[ "$target" == "root" ]]; then
    wt_path="$REPO_ROOT"
  else
    wt_path="$SLOT_BASE/$target"
    [[ -d "$wt_path" ]] || die "Missing slot clone: $wt_path"
    ensure_slot_env_files "$wt_path"
  fi

  local adb serial model android_release
  adb="$(android_adb_path)"
  serial="$(android_device_serial "$adb")"
  android_device_metadata "$adb" "$serial" model android_release

  local android_dev_home java_home android_home
  android_dev_home="${ANDROID_DEV_HOME:-"$HOME/.local/android-dev"}"
  java_home="${JAVA_HOME:-"$android_dev_home/jdk-21"}"
  android_home="${ANDROID_HOME:-"$android_dev_home/android-sdk"}"

  [[ -x "$java_home/bin/java" ]] || die "Missing JDK at $java_home. Set JAVA_HOME or install JDK 21 there."
  [[ -d "$android_home" ]] || die "Missing Android SDK at $android_home. Set ANDROID_HOME or install the SDK there."
  [[ -f "$android_home/platforms/android-36/android.jar" ]] || die "Missing Android platform android-36 in $android_home."

  printf 'sdk.dir=%s\n' "$android_home" > "$wt_path/android/local.properties"

  local native_state_before native_state_after
  native_state_before="$({
    git -C "$wt_path" diff HEAD --binary -- android
    git -C "$wt_path" ls-files --others --exclude-standard -- android | sort
  } | sha256sum | awk '{ print $1 }')"

  echo "Android bundled gate"
  echo "  Target: $target"
  echo "  API origin: $api_origin"
  echo "  Device: ${model:-unknown} ${android_release:+(Android $android_release)} [$serial]"
  echo "  ADB: $adb"

  echo "Generating and syncing production-like Capacitor assets..."
  (
    cd "$wt_path"
    export JAVA_HOME="$java_home"
    export ANDROID_HOME="$android_home"
    export ANDROID_SDK_ROOT="$android_home"
    export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
    unset CAPACITOR_DEV_SERVER_URL
    export NUXT_PUBLIC_APP_ENV="preview"
    export NUXT_PUBLIC_MOBILE_API_ORIGIN="$api_origin"
    pnpm mobile:generate
    pnpm exec cap sync android
    node scripts/normalize-capacitor-android.mjs android
  )

  local web_assets="$wt_path/.output/public"
  local capacitor_config="$wt_path/android/app/src/main/assets/capacitor.config.json"
  [[ -f "$web_assets/index.html" ]] || die "Mobile generation did not produce $web_assets/index.html."
  [[ -f "$capacitor_config" ]] || die "Capacitor sync did not produce $capacitor_config."

  node - "$capacitor_config" <<'NODE'
const { readFileSync } = require('node:fs')

const configPath = process.argv[2]
const config = JSON.parse(readFileSync(configPath, 'utf8'))
if (config.server?.url) {
  throw new Error(`Bundled Android config contains a live-reload server URL: ${config.server.url}`)
}
if (config.server?.cleartext === true) {
  throw new Error('Bundled Android config enables cleartext server traffic.')
}
NODE

  local secret_matches
  secret_matches="$(grep -RIlE \
    -e '-----BEGIN ([A-Z]+ )?PRIVATE KEY-----' \
    -e '"private_key"[[:space:]]*:' \
    "$web_assets" 2>/dev/null | head -n 10 || true)"
  if [[ -n "$secret_matches" ]]; then
    printf '%s\n' "$secret_matches" >&2
    die "Generated mobile web assets contain private-key material."
  fi

  native_state_after="$({
    git -C "$wt_path" diff HEAD --binary -- android
    git -C "$wt_path" ls-files --others --exclude-standard -- android | sort
  } | sha256sum | awk '{ print $1 }')"
  if [[ "$native_state_before" != "$native_state_after" ]]; then
    git -C "$wt_path" status --short -- android >&2
    die "Capacitor sync changed tracked Android files. Review and commit the generated native changes, then rerun the gate."
  fi

  if [[ ! -s "$wt_path/android/app/google-services.json" ]]; then
    echo "WARN: android/app/google-services.json is absent; Firebase-specific Android configuration was not validated." >&2
  fi

  if [[ -d "$wt_path/android/app/src/main/assets/public" ]]; then
    find "$wt_path/android/app/src/main/assets/public" -type f \( -name '*.gz' -o -name '*.br' \) -delete
  fi

  echo "Running Android Lint and building the debug shell..."
  (
    cd "$wt_path/android"
    export JAVA_HOME="$java_home"
    export ANDROID_HOME="$android_home"
    export ANDROID_SDK_ROOT="$android_home"
    export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
    if command -v timeout >/dev/null 2>&1; then
      timeout --foreground "${ANDROID_BUILD_TIMEOUT:-15m}" ./gradlew :app:lintDebug :app:assembleDebug
    else
      ./gradlew :app:lintDebug :app:assembleDebug
    fi
  )
  android_install_debug_apk "$adb" "$serial" "$wt_path/android/app/build/outputs/apk/debug/app-debug.apk"

  local artifact_dir="$OPS_DIR/artifacts/$target/mobile-gate"
  local logcat_file="$artifact_dir/android-startup-logcat.txt"
  mkdir -p "$artifact_dir"

  android_adb_quick "$adb" -s "$serial" logcat -c >/dev/null 2>&1 || true
  android_adb_quick "$adb" -s "$serial" shell am force-stop "$package_name" >/dev/null
  echo "Launching bundled app for startup smoke test..."
  android_launch_package "$adb" "$serial" "$package_name"
  sleep "${MOBILE_GATE_STARTUP_WAIT_SECONDS:-8}"

  local pid
  pid="$(android_adb_quick "$adb" -s "$serial" shell pidof "$package_name" 2>/dev/null | tr -d '\r' || true)"
  android_adb_quick "$adb" -s "$serial" logcat -d -v threadtime > "$logcat_file" 2>/dev/null || true
  if [[ -z "$pid" ]]; then
    tail -n 120 "$logcat_file" >&2 || true
    die "The Android app process exited during the startup smoke test. Log: $logcat_file"
  fi

  if grep -Eq \
    'FATAL EXCEPTION|Unable to start activity|Process: co\.allmydays\.app, PID:|java\.lang\.(ClassNotFoundException|NoSuchMethodError)' \
    "$logcat_file"; then
    grep -nE \
      'FATAL EXCEPTION|Unable to start activity|Process: co\.allmydays\.app, PID:|java\.lang\.(ClassNotFoundException|NoSuchMethodError)' \
      "$logcat_file" >&2 || true
    die "Android reported a fatal startup error. Log: $logcat_file"
  fi

  echo "OK: bundled Android app installed and remained healthy (pid $pid)."
  echo "Startup log: $logcat_file"
}

