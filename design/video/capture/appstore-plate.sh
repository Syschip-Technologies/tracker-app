#!/usr/bin/env bash
# App Store preview v3 picture plate (Astra-directed after the owner's v2 review, 2026-11-10): every frame of the
# preview's app footage, held frames included, decoded from the original iPhone recordings by one ffmpeg pass, so a
# hold and the video that continues from it match exactly (v2 mixed PNG stills and live video and shifted colour).
# Crops drop the empty status-bar strip and the home-indicator strip: source 1170x2076 windows at one uniform scale
# (886/1170) into the 886x1572 footage window under the 348 px caption panel (AppStorePreview.tsx).
#   0-6 s      My Story: held at story.mp4 6.0, then 1x on (its natural scroll at 7.2-7.9 s)    crop y 144
#   6-10 s     Life Setup recording, life-setup.mp4 41.0-45.0 (0.2 s dissolve in)              crop y 356
#   10-13.5 s  the review list held (108.0), 13.5-16 s on through the Add tap (108.0-110.5)     crop y 356
#   16-20.5 s  "Your story has begun" held (118.5)                                              crop y 144
#   20.5-29.5  Home's year-ago card held, anniversary.mp4 12.0 (0.2 s dissolve in)              crop y 144
# Usage: capture/appstore-plate.sh  (writes <footage>/appstore/plate.mp4; run under a memory cap)
set -euo pipefail
F="$(cd "$(dirname "$0")/../public/footage" && pwd -P)"
STORY="$F/archive/iphone/story.mp4" SETUP="$F/rehearsal-empty/iphone/life-setup.mp4" HOME_="$F/archive/iphone/anniversary.mp4"
OUT="$F/appstore/plate.mp4"
# Encoded beside the plate and swapped in only when complete, so an interrupted rebuild keeps the previous plate.
TMP="$F/appstore/.partial-$$-plate.mp4"
trap 'rm -f "$TMP"' EXIT

# Decoded explicitly as limited-range BT.709 (the recordings' tags) and kept in YUV throughout.
win() { echo "scale=in_range=tv:in_color_matrix=bt709:out_range=tv:out_color_matrix=bt709,crop=1170:2076:0:$1,scale=886:1572:flags=lanczos,setsar=1,format=yuv420p"; }
hold() { echo "[$1:v]trim=end_frame=1,$(win "$2"),tpad=stop_mode=clone:stop=$(($3 - 1)),settb=1/30,setpts=N"; }
play() { echo "[$1:v]fps=30,trim=end_frame=$3,$(win "$2"),settb=1/30,setpts=N"; }

ffmpeg -hide_banner -loglevel error -y \
  -ss 6.0 -t 0.2 -i "$STORY" -ss 6.0 -t 3.4 -i "$STORY" \
  -ss 41.0 -t 4.2 -i "$SETUP" -ss 108.0 -t 0.2 -i "$SETUP" -ss 108.0 -t 2.7 -i "$SETUP" -ss 118.5 -t 0.2 -i "$SETUP" \
  -ss 12.0 -t 0.2 -i "$HOME_" \
  -filter_complex "
    $(hold 0 144 90)[a]; $(play 1 144 96)[b];
    $(play 2 356 120)[c]; $(hold 3 356 105)[d]; $(play 4 356 75)[e]; $(hold 5 144 141)[f];
    $(hold 6 144 270)[g];
    [a][b]concat=n=2,settb=1/30[ab]; [c][d][e][f]concat=n=4,settb=1/30[cf];
    [ab][cf]xfade=transition=fade:duration=0.2:offset=6.0,settb=1/30[af];
    [af][g]xfade=transition=fade:duration=0.2:offset=20.5,trim=end_frame=885[v]" \
  -map '[v]' -an -c:v libx264 -preset slow -crf 14 -g 30 -pix_fmt yuv420p \
  -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart -f mp4 "$TMP"
got="$(ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=width,height,nb_read_frames -of csv=p=0 "$TMP")"
[ "$got" = "886,1572,885" ] || { echo "plate check failed: $got (want 886,1572,885)" >&2; exit 1; }
mv -f "$TMP" "$OUT"
echo "$OUT ($got)"
