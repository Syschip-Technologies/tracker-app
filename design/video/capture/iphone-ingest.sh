#!/usr/bin/env bash
# Owner iPhone captures -> film footage (T0044). Screen recordings are HEVC, variable frame rate, with the red
# recording pill in the status bar; screenshots carry the real clock and battery. Both get the status bar covered
# with the app's own header colour (the 2 px row just below it, stretched over it), keeping the 1170x2532 frame the
# film's phone mock expects. Both branches work in one pixel format, or the band's colour drifts from the header. Videos become 30 fps constant-rate H.264 without audio. Originals are never modified.
# Usage: iphone-ingest.sh video <in.MP4> <out.mp4> [start_s] [end_s]
#        iphone-ingest.sh still <in.PNG> <out.png>
# Run files one at a time when the sources are on /mnt/c: parallel reads there can truncate a transcode.
set -euo pipefail
BAR=150 # status bar height in px at 1170 wide (notch iPhones: 47 pt x 3, plus the app's hairline below it)
COVER="split[m][r];[r]crop=1170:2:0:${BAR}+2,scale=1170:${BAR}:flags=neighbor[band];[m][band]overlay=0:0"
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
  *) echo "mode must be video or still" >&2; exit 2 ;;
esac
