#!/usr/bin/env bash
# Music auditions (T0044): lays each candidate track under a finished film render so the owner can pick by ear before
# the real mix (render.mjs --music, which ducks with frame curves). Here the music is ducked under the film's own audio
# by a sidechain compressor, which is close enough to judge fit, tempo and the lift. Video is copied, so it takes
# seconds. Outputs <renders>/audition/<track>.mp4.
# Usage: music-audition.sh <film.mp4> <track> [<track>...]   (MUSIC_FROM=seconds into each track, default 0)
set -euo pipefail
film=$1; shift
out="$(dirname "$film")/audition"
mkdir -p "$out"
for track in "$@"; do
  name=$(basename "${track%.*}")
  tmp="$out/.partial-$$-$name.mp4"
  systemd-run --user --scope --quiet -p MemoryMax=2G -p MemorySwapMax=512M ffmpeg -v error -y -i "$film" \
    -ss "${MUSIC_FROM:-0}" -i "$track" -filter_complex \
    "[0:a]asplit[v][key];[1:a]volume=0.3,afade=t=in:d=1.5[m];[m][key]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=400[duck];[v][duck]amix=inputs=2:duration=first:normalize=0,afade=t=out:st=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$film" | awk '{print $1-1.2}'):d=1.2[a]" \
    -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k -movflags +faststart "$tmp"
  mv -f "$tmp" "$out/$name.mp4"
  echo "$out/$name.mp4"
done
