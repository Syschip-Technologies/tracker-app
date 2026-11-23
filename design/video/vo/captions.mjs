// WebVTT captions for the landing film (T0044): the master film's line timings, rebuilt by the film's own
// buildTimeline from the voice-over timings saved with the final render (render.mjs writes <output>.props.json), so
// they match the rendered picture (the landing encode is the master, re-encoded). Spoken numbers are written for
// reading; Clara is named as the speaker.
//   node design/video/vo/captions.mjs <FilmWide-final.props.json> <out.vtt>
// Node runs the TypeScript directly (type stripping); the hook below resolves the source's extensionless imports
// and its JSON import.
import { readFileSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (/^\\.\\.?\\//.test(specifier) && !/\\.[a-z]+$/i.test(specifier)) specifier += '.ts';
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (url.endsWith('.json')) {
    const { readFileSync } = await import('node:fs');
    return { format: 'module', source: 'export default ' + readFileSync(new URL(url), 'utf8'), shortCircuit: true };
  }
  return next(url, context);
}`));

const [propsPath, outPath] = process.argv.slice(2);
if (!propsPath || !outPath) { console.error('usage: captions.mjs <props.json> <out.vtt>'); process.exit(1); }
const { buildTimeline } = await import('../src/filmTimeline.ts');
const { FPS } = await import('../src/theme.ts');
const { vo } = JSON.parse(readFileSync(propsPath, 'utf8'));
const { cues, total } = buildTimeline(vo, 'master');

const READ = { 'twenty twenty-five': '2025' };
const text = (id) => {
  let t = vo[id].text;
  for (const [said, read] of Object.entries(READ)) t = t.replace(said, read);
  return vo[id].who === 'clara' ? `CLARA: ${t}` : t;
};
const stamp = (frames) => {
  const ms = Math.round((frames / FPS) * 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
};
const ordered = Object.values(cues).sort((a, b) => a.from - b.from);
const lines = ['WEBVTT', '']; // the piano score runs under the whole film; the page's transcript notes it
for (const cue of ordered) lines.push(`${stamp(cue.from)} --> ${stamp(cue.from + cue.frames)}`, text(cue.id), '');
writeFileSync(outPath, lines.join('\n'));
console.log(`${outPath}: ${ordered.length} lines, film ${(total / FPS).toFixed(2)} s`);
