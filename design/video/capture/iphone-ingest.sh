#!/usr/bin/env bash
# Owner iPhone captures -> film footage (T0044). Screen recordings are HEVC, variable frame rate, with the red
# recording pill in the status bar; screenshots carry the real clock and battery. Both get the status bar replaced by
# its own empty middle (the notch columns, never anything but background), stretched across, so every screen keeps
# its own bar colour, including Story while scrolling, where the header hides and content passes under the bar.
# Sampling below the bar is wrong for that reason. The 1170x2532 frame the film's phone mock expects is kept. Both
# branches work in one pixel format, or the band's colour drifts. Videos become 30 fps constant-rate H.264 without
# audio. Originals are never modified. `excerpt` joins source ranges of an ingested video into a beat-length clip.
# Usage: iphone-ingest.sh video <in.MP4> <out.mp4> [start_s] [end_s]
#        iphone-ingest.sh still <in.PNG> <out.png>
#        iphone-ingest.sh excerpt <in.mp4> <out.mp4> <from-to>[,<from-to>...]   e.g. 10.6-13.2,16.3-19.7
# Memory: full-size frames are ~4.4 MB raw, and the dev machine has 7 GB, so every ffmpeg runs in a capped scope and
# `excerpt` streams one select (several trim branches into concat buffered every frame between the ranges and took
# WSL down). Output is written to a temporary file and renamed only on success, so a killed run leaves no half clip.
# Run files one at a time when the sources are on /mnt/c: parallel reads there can truncate a transcode.
set -euo pipefail
BAR=144 # status bar height in px at 1170 wide (notch iPhones: 47 pt x 3, above the app's hairline)
COVER="split[m][r];[r]crop=60:${BAR}:555:0,scale=1170:${BAR}:flags=bilinear[band];[m][band]overlay=0:0"
mode=$1; in=$2; out=$3
mkdir -p "$(dirname "$out")"
tmp="$(dirname "$out")/.partial-$$-$(basename "$out")"
trap 'rm -f "$tmp"' EXIT
ff() { systemd-run --user --scope --quiet -p MemoryMax=3G -p MemorySwapMax=512M ffmpeg -v error -y "$@"; }
case $mode in
  video)
    trim=()
    [[ -n ${4:-} ]] && trim+=(-ss "$4")
    [[ -n ${5:-} ]] && trim+=(-to "$5")
    ff "${trim[@]}" -i "$in" -an -filter_complex "[0:v]format=yuv420p,${COVER}:format=yuv420,fps=30,format=yuv420p" \
      -c:v libx264 -preset slow -crf 16 -movflags +faststart "$tmp" ;;
  still)
    ff -i "$in" -filter_complex "[0:v]format=rgb24,${COVER}:format=rgb" "$tmp" ;;
  excerpt)
    # Ranges must be ascending and non-overlapping. Each keeps a <= t < b, trim's end rule (between() would add a
    # frame per range); timestamps are renumbered from the 30 fps input, so the joins have no gaps.
    expr=$(awk -v spec="$4" 'BEGIN {
      n = split(spec, parts, ","); prev = -1
      if (n == 0) { print "no ranges given" > "/dev/stderr"; exit 1 }
      for (i = 1; i <= n; i++) {
        if (split(parts[i], r, "-") != 2 || r[1] !~ /^[0-9]+(\.[0-9]+)?$/ || r[2] !~ /^[0-9]+(\.[0-9]+)?$/) { print "bad range: " parts[i] > "/dev/stderr"; exit 1 }
        a = r[1] + 0; b = r[2] + 0
        if (a >= b) { print "empty range: " parts[i] > "/dev/stderr"; exit 1 }
        if (a < prev) { print "ranges must be in time order without overlap: " parts[i] > "/dev/stderr"; exit 1 }
        prev = b; e = e (i > 1 ? "+" : "") "gte(t," a ")*lt(t," b ")"
      }
      print e }')
    ff -i "$in" -an -vf "select='${expr}',setpts=N/FRAME_RATE/TB,format=yuv420p" \
      -c:v libx264 -preset slow -crf 16 -movflags +faststart "$tmp" ;;
  *) echo "mode must be video, still or excerpt" >&2; exit 2 ;;
esac
mv -f "$tmp" "$out"
