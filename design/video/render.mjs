#!/usr/bin/env node
// Renders the launch film compositions with every shot resolved on disk.
//   node render.mjs [--final] [--stills 30,120] [--only FilmWide,FilmTall,FilmWideStore,HookA,HookB,HookC,AppStorePreview] [--frames 0-149]
//                   [--music footage/music/track.mp3 [--music-major <s> [--music-lift <s>] [--music-outro <s>] [--music-loops <at>:<s>,...]]] [--landing]
//   node render.mjs --post <render.mp4> [--landing]   (normalize an existing film render, e.g. after a failed run)
// Films take the voice-over from <footage>/vo/timings.json (design/video/vo/generate.py); their audio is normalized to
// -14 LUFS integrated, -1 dBTP after rendering. --landing also encodes FilmWide for the landing page (720p, <=4 MB, poster).
// Review renders use rehearsal stand-ins where a capture-day file is missing and are marked "REHEARSAL".
// --final refuses any stand-in or slate in the compositions it renders; an optional shot without its final file is omitted. Outputs go to <main checkout>/_ops/video/renders/.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = new URL('.', import.meta.url).pathname;
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const final = flag('--final');
const only = (value('--only') ?? 'FilmWide,FilmTall,FilmWideStore').split(',');
const landing = flag('--landing');
const frames = value('--frames');
const music = value('--music') ?? null;
// Film music edit points, seconds into the track (YearAgoFilm Mix, music.json): `lift`, its first lift; `major`, its
// main lift, which lands as the year-ago card settles (and so places the whole take); `outro`, the downbeat of its
// closing bars, crossfaded in on the end card's cut; `loops` (<at>:<seconds>,...) repeat whole chord pairs (bar-aligned jumps
// back) when the film's run-up to `major` is longer than the track's. Levels are matched by measurement, since tracks are mastered
// 5-7 dB apart: `gain` puts the body around `major` at -16.5 LUFS, 11-15 dB under the narrator while ducked;
// `introGain` brings an opening louder than -25 LUFS down to it (never up), so the film starts low.
const musicCues = value('--music-major') ? { lift: Number(value('--music-lift') ?? value('--music-major')), major: Number(value('--music-major')), ...(value('--music-outro') ? { outro: Number(value('--music-outro')) } : {}), ...(value('--music-loops') ? { loops: value('--music-loops').split(',').map((l) => ({ at: Number(l.split(':')[0]), seconds: Number(l.split(':')[1]) })) } : {}) } : null;
function lufsOf(file, from, length) {
  const m = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-ss', String(Math.max(0, from)), '-t', String(length), '-i', join(here, 'public', file), '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec(m.stderr.slice(m.stderr.lastIndexOf('Summary')))?.[1]);
  if (!Number.isFinite(lufs)) { console.error(`Could not measure ${file} at ${from}s`); process.exit(1); }
  return lufs;
}
if (music && musicCues) {
  const body = lufsOf(music, musicCues.major - 4, 12);
  const intro = lufsOf(music, Math.max(0, musicCues.lift - 18), Math.min(18, musicCues.lift));
  musicCues.gain = Number((10 ** ((-16.5 - body) / 20)).toFixed(3));
  musicCues.introGain = Number(Math.min(1, 10 ** ((-25 - intro) / 20) / musicCues.gain).toFixed(3));
  console.log(`music ${music}: body ${body} LUFS, gain ${musicCues.gain}; opening ${intro} LUFS, introGain ${musicCues.introGain}`);
}
const outDir = '/home/myuser/projects/tracker-app/_ops/video/renders';
mkdirSync(outDir, { recursive: true });
const post = value('--post');
if (post) {
  normalizeLoudness(post);
  if (landing) landingEncode(post);
  process.exit(0);
}

// shots.ts is TypeScript; read the SHOTS table with a small parse instead of a build step.
const src = readFileSync(join(here, 'src/shots.ts'), 'utf8');
const table = src.slice(src.indexOf('export const SHOTS = {') + 'export const SHOTS = '.length, src.indexOf('} satisfies'));
const SHOTS = Function(`const R = 'footage/rehearsal-archive/web'; return (${table}});`)();

function probe(path) {
  if (/\.png$/i.test(path)) {
    const head = readFileSync(path).subarray(16, 24);
    return { width: head.readUInt32BE(0), height: head.readUInt32BE(4) };
  }
  const out = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', path], { encoding: 'utf8' }));
  return { width: out.streams[0].width, height: out.streams[0].height, durationInSeconds: Number(out.format.duration) };
}

const USE = { FilmWide: 'film', FilmTall: 'film', FilmWideStore: 'film', HookA: 'film', HookB: 'film', HookC: 'film', AppStorePreview: 'appStore' };
// App Store previews take stereo AAC at 256 kbps (App Store Connect app preview specifications).
const AUDIO_KBPS = { appStore: 256, film: 192 };
const uses = new Set(only.map((id) => USE[id]));
const problems = [];
const shots = Object.fromEntries(Object.entries(SHOTS).map(([role, spec]) => {
  const shown = spec.in.some((use) => uses.has(use));
  // An optional shot is never replaced in a final render: without its final file the composition drops it.
  if (final && spec.optional && !existsSync(join(here, 'public', spec.final))) {
    return [role, { src: null, kind: spec.kind, width: 1170, height: 2532, standIn: false, omitted: true, label: role }];
  }
  const pick = [[spec.final, false], [spec.standIn, true]].find(([p]) => p && existsSync(join(here, 'public', p)));
  if (!pick) { if (shown) problems.push(`${role}: no footage (slate)`); return [role, { src: null, kind: spec.kind, width: 1170, height: 2532, standIn: true, label: role }]; }
  const [path, standIn] = pick;
  if (standIn && shown) problems.push(`${role}: rehearsal stand-in`);
  const kind = /\.(mov|mp4|m4v|webm)$/i.test(path) ? 'video' : 'image';
  return [role, { src: path, kind, ...probe(join(here, 'public', path)), standIn, crop: spec.crop, label: role }];
}));
if (final && problems.length) { console.error(`Refusing --final:\n  ${problems.join('\n  ')}`); process.exit(1); }
if (problems.length) console.log(`Review render:\n  ${problems.join('\n  ')}`);

const propsPath = join(outDir, 'props.json');
const voPath = join(here, 'public/footage/vo/timings.json');
const films = only.filter((id) => USE[id] === 'film');
if (films.length && !existsSync(voPath)) { console.error(`Missing ${voPath}: run design/video/vo/generate.py first.`); process.exit(1); }
const vo = films.length ? JSON.parse(readFileSync(voPath, 'utf8')) : undefined;
writeFileSync(propsPath, JSON.stringify({ shots, music, musicCues, vo }, null, 2));
const stamp = final ? 'final' : 'review';
const stills = value('--stills');
if (stills) {
  for (const id of only) for (const f of stills.split(',')) {
    const out = join(outDir, 'stills', `${id}-${f}.png`);
    execFileSync('npx', ['remotion', 'still', 'src/index.ts', id, out, `--props=${propsPath}`, `--frame=${f}`, '--log=error'], { cwd: here, stdio: 'inherit' });
  }
  console.log(`stills in ${join(outDir, 'stills')}`);
  process.exit(0);
}
for (const id of only) {
  const out = join(outDir, `${id}-${stamp}${frames ? `-f${frames}` : ''}.mp4`);
  const extra = id === 'AppStorePreview' ? ['--codec=h264', '--pixel-format=yuv420p'] : ['--codec=h264', '--crf=18'];
  execFileSync('npx', ['remotion', 'render', 'src/index.ts', id, out, `--props=${propsPath}`, '--concurrency=2', '--log=error', ...extra, ...(frames ? [`--frames=${frames}`] : [])], { cwd: here, stdio: 'inherit' });
  normalizeLoudness(out, AUDIO_KBPS[USE[id]]);
  copyFileSync(propsPath, out.replace(/\.mp4$/, '.props.json')); // the exact inputs, so feedback maps to a reproducible cut
  console.log(`rendered ${out}`);
  if (landing && id === 'FilmWide') landingEncode(out);
}

// Two-pass EBU R128 loudness normalization of the audio; the video stream is copied untouched.
function normalizeLoudness(path, kbps = 192) {
  const target = 'I=-14:TP=-1.5:LRA=11'; // TP aims 0.5 dB under the -1 dBTP limit: the AAC re-encode lands a few tenths hot
  // A silent excerpt (e.g. --frames before the first line) has nothing to normalize: no audio stream, or -inf loudness.
  const streams = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', path], { encoding: 'utf8' }).trim();
  if (!streams) { console.log(`no audio, loudness left as is: ${path}`); return; }
  // loudnorm prints its measurement on stderr.
  const probe = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path, '-af', `loudnorm=${target}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  if (probe.status !== 0) throw new Error(`loudness measurement failed for ${path}:\n${probe.stderr.slice(-800)}`);
  const m = JSON.parse(probe.stderr.slice(probe.stderr.lastIndexOf('{')));
  if (!Number.isFinite(Number(m.input_i))) { console.log(`silent audio, loudness left as is: ${path}`); return; }
  const tmp = `${path}.norm.mp4`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path, '-c:v', 'copy', '-af',
    `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`,
    '-c:a', 'aac', '-b:a', `${kbps}k`, '-ac', '2', '-movflags', '+faststart', tmp]);
  execFileSync('mv', ['-f', tmp, path]);
}

// Landing page: 1280x720 H.264 at a two-pass bitrate that keeps the file under 4 MB, AAC for unmute, and a WebP poster
// from the hook (the question on screen).
function landingEncode(master) {
  const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', master], { encoding: 'utf8' }));
  // Low-bitrate AAC overshoots the master's -1 dBTP, so the landing audio is limited 3 dB below full scale first.
  const audioKbps = 96;
  const videoKbps = Math.floor((3.8 * 8 * 1024) / dur) - audioKbps;
  const out = join(outDir, 'landing-film.mp4');
  const tmp = join(outDir, '.landing-film.tmp.mp4');
  const common = ['-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-b:v', `${videoKbps}k`, '-maxrate', `${Math.round(videoKbps * 1.6)}k`, '-bufsize', `${videoKbps * 2}k`, '-pix_fmt', 'yuv420p'];
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', master, ...common, '-pass', '1', '-passlogfile', join(outDir, '.landing'), '-an', '-f', 'mp4', '/dev/null']);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', master, ...common, '-pass', '2', '-passlogfile', join(outDir, '.landing'), '-af', 'alimiter=limit=0.7:level=false', '-c:a', 'aac', '-b:a', `${audioKbps}k`, '-movflags', '+faststart', tmp]);
  execFileSync('mv', ['-f', tmp, out]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '2.4', '-i', master, '-frames:v', '1', '-vf', 'scale=1280:720', '-c:v', 'libwebp', '-quality', '82', join(outDir, 'landing-film-poster.webp')]);
  console.log(`landing ${out}`);
}
