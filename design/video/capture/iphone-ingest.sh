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
# Run files one at a time when the sources are on /mnt/c: parallel reads there can truncate a transcode.
set -euo pipefail
BAR=144 # status bar height in px at 1170 wide (notch iPhones: 47 pt x 3, above the app's hairline)
COVER="split[m][r];[r]crop=60:${BAR}:555:0,scale=1170:${BAR}:flags=bilinear[band];[m][band]overlay=0:0"
mode=$1; in=$2; out=$3
mkdir -p "$(dirname "$out")"
case $mode in
  video)
    trim=()
    [[ -n ${4:-} ]] && trim+=(-ss "$4")
    [[ -n ${5:-} ]] && trim+=(-to "$5")
    ffmpeg -v error -y "${trim[@]}" -i "$in" -an -filter_complex "[0:v]format=yuv420p,${COVER}:format=yuv420,fps=30,format=yuv420p" \
      -c:v libx264 -preset slow -crf 16 -movflags +faststart "$out" ;;
  still)
    ffmpeg -v error -y -i "$in" -filter_complex "[0:v]format=rgb24,${COVER}:format=rgb" "$out" ;;
  excerpt)
    IFS=, read -ra ranges <<< "$4"; f=""; n=0
    for r in "${ranges[@]}"; do f+="[0:v]trim=${r%-*}:${r#*-},setpts=PTS-STARTPTS[s$n];"; n=$((n+1)); done
    for ((k=0; k<n; k++)); do f+="[s$k]"; done
    ffmpeg -v error -y -i "$in" -an -filter_complex "${f}concat=n=${n}:v=1:a=0,format=yuv420p" \
      -c:v libx264 -preset slow -crf 16 -movflags +faststart "$out" ;;
  *) echo "mode must be video, still or excerpt" >&2; exit 2 ;;
esac
