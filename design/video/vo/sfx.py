"""Synthesized sound effects for the launch film (T0044), so no third-party library is needed: a soft roller tick, a
breath of air for scene changes and a muted button pop. Run: uv run --with numpy python -I sfx.py <out_dir>. 48 kHz mono WAV."""
import sys, wave
import numpy as np

SR = 48000
out = sys.argv[1]
rng = np.random.default_rng(7)

def save(name, x):
    x = x / (np.max(np.abs(x)) or 1) * 0.5
    with wave.open(f'{out}/{name}.wav', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype('<i2').tobytes())

def lowpass(x, cutoff):
    # One-pole low-pass, enough to soften noise.
    a = np.exp(-2 * np.pi * cutoff / SR); y = np.zeros_like(x); acc = 0.0
    for i, v in enumerate(x):
        acc = (1 - a) * v + a * acc; y[i] = acc
    return y

t = np.arange(int(0.05 * SR)) / SR
save('tick', np.sin(2 * np.pi * 2400 * t) * np.exp(-t * 160) + 0.4 * np.sin(2 * np.pi * 1200 * t) * np.exp(-t * 120))

# Scene changes: a short, dark breath of air rather than a brush. Three low-pass stages give a steep enough slope that
# no hiss remains; it swells into the cut and falls away quickly after it.
n = int(0.7 * SR); t = np.arange(n) / SR
noise = rng.standard_normal(n)
for _ in range(3): noise = lowpass(noise, 420)
noise -= lowpass(noise, 70)  # no rumble either
shape = np.where(t < 0.5, np.sin(np.pi / 2 * t / 0.5) ** 3, np.cos(np.pi / 2 * (t - 0.5) / 0.2) ** 2)
save('air', noise * shape)

t = np.arange(int(0.18 * SR)) / SR
f = 520 * np.exp(-t * 6)
save('pop', np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 28))
print('sfx written')
