// Node side of lib/media/mp4Faststart.ts for operator scripts (the account move): rewrite a buffer, then prove the
// result with an independent demuxer before it replaces anything. ffmpeg must agree that every packet of every stream
// is unchanged and ffprobe that streams and metadata are identical; otherwise the original is kept.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planMp4Faststart } from '../../lib/media/mp4Faststart.ts';

/** The faststart bytes, or null when the file is already faststart or outside the supported layout. */
export async function faststartBuffer(bytes) {
  const parts = await planMp4Faststart({ size: bytes.length, read: async (start, end) => bytes.subarray(start, end) });
  return parts ? Buffer.concat(parts.map(part => (part instanceof Uint8Array ? part : bytes.subarray(part.start, part.end)))) : null;
}

const run = (command, args) => execFileSync(command, args, { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
// Packet hashes per stream (timestamps, sizes, payloads) without decoding; header comments name the input.
const packets = file => run('ffmpeg', ['-v', 'error', '-i', file, '-map', '0', '-c', 'copy', '-f', 'framemd5', '-'])
  .split('\n').filter(line => line && !line.startsWith('#')).join('\n');
const probe = (file) => {
  const { streams, format } = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
  return JSON.stringify({ streams, tags: format?.tags ?? null, duration: format?.duration ?? null });
};
// The top-level box order, read directly rather than through the rewriter's own parser.
function moovFirst(bytes) {
  for (let offset = 0; offset + 8 <= bytes.length;) {
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    if (type === 'moov') return true;
    if (type === 'mdat') return false;
    const size = bytes.readUInt32BE(offset) === 1 ? Number(bytes.readBigUInt64BE(offset + 8)) : bytes.readUInt32BE(offset);
    if (size < 8) return false;
    offset += size;
  }
  return false;
}

export function ffmpegAvailable() {
  try { run('ffmpeg', ['-version']); run('ffprobe', ['-version']); return true; } catch { return false; }
}

/** Whether `output` is a faststart file carrying exactly the packets, streams and metadata of `source`. */
export function verifyFaststart(source, output) {
  const scratch = mkdtempSync(join(tmpdir(), 'amd-faststart-'));
  try {
    const before = join(scratch, 'source.mp4');
    const after = join(scratch, 'output.mp4');
    writeFileSync(before, source);
    writeFileSync(after, output);
    return source.length === output.length && moovFirst(output) && packets(before) === packets(after) && probe(before) === probe(after);
  } catch {
    return false;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
