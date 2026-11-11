"""Voice-over for the launch film (T0044): one WAV per script line plus word timings, from Kokoro-82M (Apache 2.0,
local). Run: uv run --python 3.12 --with kokoro --with soundfile python -I generate.py <script.json> <out_dir>
Writes <out_dir>/<id>.wav (24 kHz mono, leading/trailing silence trimmed to 80 ms) and <out_dir>/timings.json:
{ id: { duration, words: [{ text, start, end }], envelope } }: seconds from the start of that line's file, and a
30 fps loudness envelope (0-1). Clara's line gets a phone-speaker EQ."""
import json, os, subprocess, sys
import numpy as np, soundfile as sf
from kokoro import KPipeline

SR = 24000
script_path, out_dir = sys.argv[1], sys.argv[2]
script = json.load(open(script_path))
pipe = KPipeline(lang_code='a')
timings = {}
for line in script['lines']:
    cast = script[line['who']]
    chunks, words, offset = [], [], 0.0
    for result in pipe(line['text'], voice=cast['voice'], speed=cast['speed']):
        audio = result.audio.numpy() if hasattr(result.audio, 'numpy') else np.asarray(result.audio)
        for t in result.tokens or []:
            if not t.text.strip():
                continue
            if not any(c.isalnum() for c in t.text):
                if words: words[-1]['text'] += t.text  # punctuation rides on the word before it (captions)
                continue
            if t.start_ts is None or t.end_ts is None:
                continue
            words.append({'text': t.text, 'start': offset + t.start_ts, 'end': offset + t.end_ts})
        chunks.append(audio)
        offset += len(audio) / SR
    audio = np.concatenate(chunks)
    # Trim silence to a short pad so scene timing is the speech itself; the threshold is low enough to keep soft
    # word endings.
    loud = np.flatnonzero(np.abs(audio) > 0.002)
    pad = int(0.08 * SR)
    a, b = max(loud[0] - pad, 0), min(loud[-1] + pad, len(audio))
    audio = audio[a:b]
    shift = a / SR
    for w in words:
        w['start'] = round(max(w['start'] - shift, 0), 3)
        w['end'] = round(min(max(w['end'] - shift, 0), (b - a) / SR), 3)
    # Captions show the written form where it differs from the spoken one ("twenty twenty-five," -> "2025,"): the
    # matching run of words becomes one word spanning their times.
    for spoken, written in line.get('display', []):
        n = len(spoken.split())
        for i in range(len(words) - n + 1):
            if ' '.join(w['text'] for w in words[i:i + n]) == spoken:
                words[i:i + n] = [{'text': written, 'start': words[i]['start'], 'end': words[i + n - 1]['end']}]
                break
        else:
            raise SystemExit(f"{line['id']}: display phrase not found: {spoken}")
    path = f"{out_dir}/{line['id']}.wav"
    sf.write(path, audio, SR)
    if line['who'] == 'clara':
        # Clara is heard inside the app (her Life Setup input), so she gets a small phone-speaker band.
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-af', 'highpass=f=220,lowpass=f=4200,equalizer=f=1800:t=q:w=1:g=3', path + '.eq.wav'], check=True)
        os.replace(path + '.eq.wav', path)
        audio, _ = sf.read(path, dtype='float32')
    # Loudness envelope at the film's 30 fps (RMS per frame, peak-normalized) for waveform graphics.
    hop = SR // 30
    env = [float(np.sqrt(np.mean(audio[i:i + hop] ** 2))) for i in range(0, len(audio), hop)]
    top = max(env) or 1
    timings[line['id']] = {'who': line['who'], 'text': line['text'], 'duration': round(len(audio) / SR, 3), 'words': words,
                           'envelope': [round(e / top, 3) for e in env]}
    print(line['id'], timings[line['id']]['duration'], 's,', len(words), 'words')
json.dump(timings, open(f'{out_dir}/timings.json', 'w'), indent=1)
