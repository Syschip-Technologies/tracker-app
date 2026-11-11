#!/usr/bin/env bash
# Landing page media (T0044, strategy with Astra 2026-11-11; docs/landing-strategy.md "Assets"), all from real
# captures of the fictional Clara demo account, written to public/landing/:
#   hero-story.webp         desktop My Story (archive/web/desktop-story.png) without the sidebar and top bar, 16:9
#   hero-phone.webp         the native My Story whole (stills/story-top.png, status strip filled): the hero's phone,
#                           beside the laptop and alone at phone widths
#   rediscover-card.webp    Home's "1 year ago" card (stills/home.png), cropped to its own edges (x 30-1139, y 368-1643)
#   habit-milestone-card.webp  a "From your journey" habit milestone (stills/habit-milestone.png, the owner's capture
#                           of the card alone, transparent corners kept), behind the Rediscover card
#   begin.mp4 + -poster     native Life Setup: the drafted review list, Add, "Your story has begun" (waits shortened)
#   keep.mp4 + -poster      a journal month, a day opened, its Media and Journal tabs
#   film/a-year-ago-today.mp4 + poster   the approved landing encode of the launch film, unchanged
# Phone clips keep the whole 1170x2532 screen at 640x1386, muted H.264; each recording's status strip is filled with
# its own header row (stretched in YUV, so it matches), removing the app's hairline under the status area. The page
# draws the phone and status bar around them. Run under a memory cap; outputs are swapped in only when complete.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd -P)"
F="$(cd "$HERE/public/footage" && pwd -P)"
OUT="$(cd "$HERE/../.." && pwd -P)/public/landing"
RENDERS="$(cd "$F/../renders" && pwd -P)"
TMP="$(mktemp -d "$OUT/.partial-XXXXXX")"
trap 'rm -rf "$TMP"' EXIT
ff() { ffmpeg -hide_banner -loglevel error -y "$@"; }
webp() { ff -i "$1" -vf "$2" -c:v libwebp -quality "$3" -compression_level 6 "$TMP/$4"; }

# Stills.
webp "$F/archive/web/desktop-story.png" "crop=2440:1372:440:140,scale=2080:1170:flags=lanczos" 80 hero-story.webp
webp "$F/archive/iphone/stills/story-top.png" "split[p][q];[q]crop=1170:2:0:150,scale=1170:148:flags=neighbor[r];[p][r]overlay=0:0,scale=780:1688:flags=lanczos" 82 hero-phone.webp
webp "$F/archive/iphone/stills/home.png" "crop=1110:1276:30:368,scale=880:-2:flags=lanczos" 84 rediscover-card.webp
# The card's flat green gradient bands at ordinary quality, so it gets more pixels and a higher setting.
webp "$F/archive/iphone/stills/habit-milestone.png" "scale=1080:-2:flags=lanczos,format=yuva420p" 94 habit-milestone-card.webp

# Phone clips. seg <input> <from> <to> <speed> <row> <rows> -> one filter chain on input <input>.
fill() { echo "format=yuv420p,split[p$1][q$1];[q$1]crop=1170:2:0:$2,scale=1170:$3:flags=neighbor[r$1];[p$1][r$1]overlay=0:0:format=yuv420"; }
seg() { echo "[$1:v]trim=start=$2:end=$3,setpts=(PTS-STARTPTS)/$4,fps=30,$(fill "$1" "$5" "$6"),scale=in_range=tv:in_color_matrix=bt709:out_range=tv:out_color_matrix=bt709,scale=640:1386:flags=lanczos,setsar=1,format=yuv420p,settb=1/30,setpts=N[s$1]"; }
# enc <output> <ffmpeg input and filter args...>: the encoding options must come before the output path.
# CRF=8 makes the near-lossless intermediate the loop pass reads.
enc() { local out="$1"; shift; ff "$@" -an -c:v libx264 -preset slow -crf "${CRF:-22}" -profile:v high -g 60 -pix_fmt yuv420p -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart "$out"; }
SETUP="$F/rehearsal-empty/iphone/life-setup.mp4" JOURNAL="$F/archive/iphone/journal.mp4"
# loopfade <in> <out>: the clip's last 0.5 s dissolves into its own first frame, so the loop's end meets its start
# (owner, 2026-11-11: a smoother return); the length is unchanged.
loopfade() {
  local n; n="$(ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 "$1")"
  enc "$2" -i "$1" -filter_complex "[0:v]split[m0][f0];[m0]settb=1/30,setpts=N[m];
    [f0]trim=end_frame=1,loop=loop=14:size=1:start=0,settb=1/30,setpts=N[f];
    [m][f]xfade=transition=fade:duration=0.5:offset=$(awk -v n="$n" 'BEGIN { printf "%.4f", (n - 15) / 30 }')[v]" -map '[v]'
}

# Begin, about 12.5 s: the top of the review list ("8/8 selected"), its scroll at 2x (readable), the settled list and the Add
# tap, the button's wait and "Adding to your story" at 6x, then "Your story has begun".
CRF=8 enc "$TMP/begin-cut.mp4" -ss 98 -t 23 -i "$SETUP" -filter_complex "
  [0:v]split=5[i0][i1][i2][i3][i4];
  $(seg i0 0.3 2.0 1 150 144 | sed 's/^\[i0:v\]/[i0]/');
  $(seg i1 2.0 9.7 2 150 144 | sed 's/^\[i1:v\]/[i1]/');
  $(seg i2 9.7 12.8 1 150 144 | sed 's/^\[i2:v\]/[i2]/');
  $(seg i3 12.8 19.3 6 150 144 | sed 's/^\[i3:v\]/[i3]/');
  $(seg i4 19.3 22.0 1 150 144 | sed 's/^\[i4:v\]/[i4]/');
  [si0][si1][si2][si3][si4]concat=n=5[v]" -map '[v]'

# Keep, about 13.4 s: the October month (stats, mood, tags, day cards) and the tap into 31 Oct, its day sheet, then
# its Media and Journal tabs (each from just before its tab is tapped, held long enough to take in), joined by
# 0.2 s dissolves; the written entry holds 1 s at the end.
CRF=8 enc "$TMP/keep-cut.mp4" -ss 2 -t 19.5 -i "$JOURNAL" -filter_complex "
  [0:v]split=3[i0][i1][i2];
  $(seg i0 0.5 6.4 1 150 148 | sed 's/^\[i0:v\]/[i0]/');
  $(seg i1 10.0 13.4 1 150 148 | sed 's/^\[i1:v\]/[i1]/');
  $(seg i2 15.3 18.8 1 150 148 | sed 's/^\[i2:v\]/[i2]/;s/\[si2\]$/,tpad=stop_mode=clone:stop_duration=1[si2]/');
  [si0][si1]xfade=transition=fade:duration=0.2:offset=5.7,settb=1/30[a];
  [a][si2]xfade=transition=fade:duration=0.2:offset=8.9[v]" -map '[v]'

for clip in begin keep; do loopfade "$TMP/$clip-cut.mp4" "$TMP/$clip.mp4"; done

# Posters: each clip's own first frame.
for clip in begin keep; do ff -i "$TMP/$clip.mp4" -frames:v 1 -c:v libwebp -quality 82 -compression_level 6 "$TMP/$clip-poster.webp"; done

# The film, unchanged (owner, 2026-11-09), and its poster.
mkdir -p "$TMP/film"
cp "$RENDERS/landing-film.mp4" "$TMP/film/a-year-ago-today.mp4"
cp "$RENDERS/landing-film-poster.webp" "$TMP/film/a-year-ago-today-poster.webp"

mkdir -p "$OUT/film"
for f in hero-story.webp hero-phone.webp rediscover-card.webp habit-milestone-card.webp begin.mp4 begin-poster.webp keep.mp4 keep-poster.webp film/a-year-ago-today.mp4 film/a-year-ago-today-poster.webp; do
  mv -f "$TMP/$f" "$OUT/$f"
  printf '%-36s %8s B  %s\n' "$f" "$(stat -c %s "$OUT/$f")" "$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height:format=duration -of csv=p=0 "$OUT/$f" | tr '\n' ' ')"
done
