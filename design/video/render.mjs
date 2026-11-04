#!/usr/bin/env node
// Renders the launch film compositions with every shot resolved on disk.
//   node render.mjs [--final] [--stills 30,120] [--only FilmWide,FilmTall,AppStorePreview] [--frames 0-149] [--music footage/music/track.mp3]
// Review renders use rehearsal stand-ins where a capture-day file is missing and are marked "REHEARSAL".
// --final refuses any stand-in or slate in the compositions it renders; an optional shot without its final file is omitted. Outputs go to <main checkout>/_ops/video/renders/.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = new URL('.', import.meta.url).pathname;
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const final = flag('--final');
const only = (value('--only') ?? 'FilmWide,FilmTall,AppStorePreview').split(',');
const frames = value('--frames');
const music = value('--music') ?? null;
const outDir = '/home/myuser/projects/tracker-app/_ops/video/renders';
mkdirSync(outDir, { recursive: true });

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

const USE = { FilmWide: 'film', FilmTall: 'film', AppStorePreview: 'appStore' };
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
writeFileSync(propsPath, JSON.stringify({ shots, music }, null, 2));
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
  console.log(`rendered ${out}`);
}
