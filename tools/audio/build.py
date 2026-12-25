#!/usr/bin/env python3
"""Makes the songs loop without a gap and cuts the short sounds.

Usage: python tools/audio/build.py RAW_DIR OUT_DIR [name,name]
RAW_DIR holds the recordings as MP3 (see tools/audio/README.md). Needs ffmpeg, numpy.

A song is recorded at two minutes. This finds the length after which the music repeats itself best,
cuts one lap out of it and lays the end over the beginning. MP3 adds a little silence at both ends,
so a quarter of a second of the lap is put before and after it, and the game loops inside the file:
`LAP_FROM` and the `lap` of every track in src/audio/audio.ts. Copy the printed laps there.
"""
import json
import os
import subprocess
import sys
import wave

import numpy as np

RAW, OUT = sys.argv[1], sys.argv[2]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
RATE = 44100
HOP = 1024
EDGE = 0.25  # seconds of the lap before and after it

# shortest and longest lap to look for, in seconds
SONGS = {name: (44, 70) for name in ('home', 'space', 'gems', 'sweets', 'boss', 'rush', 'zen', 'arcade')} | {'sea': (48, 70)}
# short sounds: recording, length in seconds, peak
CLIPS = {
    'meow': ('meow1', .53, .7), 'mew': ('mew2', .60, .55), 'growl': ('growl1', 1.05, .8), 'ice': ('ice4', .62, .62),
    'rock': ('rock2', .52, .75), 'pop': ('pop3', .17, .8), 'bomb': ('bomb1', 1.1, .95),
}


def read(name, rate, channels):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(RAW, name + '.mp3'), '-ac', str(channels), '-ar', str(rate), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def bands(x, n=2048, count=28):
    """Loudness of 28 pitch bands, as the ear hears them, one row every HOP samples."""
    mono = x.mean(1)
    at = np.arange(n)[None] + HOP * np.arange((len(mono) - n) // HOP)[:, None]
    power = np.abs(np.fft.rfft(mono[at] * np.hanning(n), axis=1))
    f = np.fft.rfftfreq(n, 1 / RATE)
    mel = np.linspace(*(2595 * np.log10(1 + v / 700) for v in (50, 9000)), count + 2)
    hz = 700 * (10 ** (mel / 2595) - 1)
    bank = np.array([np.clip(np.minimum((f - a) / (b - a + 1e-9), (c - f) / (c - b + 1e-9)), 0, None) for a, b, c in zip(hz, hz[1:], hz[2:])])
    return np.log1p(200 * power @ bank.T / n).astype(np.float32)


def lap(x, shortest, longest):
    """The best lap: (how alike, first sample, length)."""
    f = bands(x)
    rise = np.maximum(0, np.diff(f, axis=0, prepend=f[:1])) * 2.5
    g = np.concatenate([f - f.mean(0), rise - rise.mean(0)], 1)
    g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-9
    # loudness of the second around every row
    total = np.concatenate([[0], np.cumsum((x ** 2).mean(1))])
    row = np.arange(len(g)) * HOP
    loud = np.sqrt((total[np.minimum(len(x), row + RATE // 2)] - total[np.maximum(0, row - RATE // 2)]) / RATE)
    floor = np.median(loud) * .55
    window = int(5 * RATE / HOP)
    best = (-1, 0, 0)
    for size in range(int(shortest * RATE / HOP), int(longest * RATE / HOP)):
        same = (g[:-size] * g[size:]).sum(1)
        if len(same) <= window:
            break
        c = np.cumsum(np.concatenate([[0], same]))
        score = (c[window:] - c[:-window]) / window
        score = np.where(loud[size:size + len(score)] > floor, score, -1)
        score[:int(.3 * RATE / HOP)] = -1
        score[max(0, len(x) // HOP - size - int(3 * RATE / HOP)):] = -1  # room for the fade
        i = int(score.argmax())
        best = max(best, (float(score[i]), i, size))
    score, i, size = best
    # now to the sample: slide the later part over the earlier one until they fit
    middle, length = (i + window // 2) * HOP, size * HOP
    n, reach = int(.35 * RATE), int(.03 * RATE)
    a = x[middle:middle + n].mean(1)
    later = x[middle + length - reach:middle + length + n + reach].mean(1)
    power = np.cumsum(np.concatenate([[0], later ** 2]))
    fit = np.correlate(later, a, 'valid')[:2 * reach] / np.sqrt(power[n:n + 2 * reach] - power[:2 * reach] + 1e-9)
    alike = max(0, fit.max() / (np.linalg.norm(a) + 1e-9))
    return score, alike, middle, length + int(fit.argmax()) - reach


def song(name):
    x = read(name, RATE, 2).reshape(-1, 2)
    score, alike, middle, length = lap(x, *SONGS[name])
    fade = int(min(1.2, .9 * 5) * RATE)
    first = middle - fade // 2
    body = x[first:first + length].copy()
    t = np.linspace(0, 1, fade)[:, None]
    up, down = (t, 1 - t) if alike >= .5 else (np.sin(t * np.pi / 2) ** 2, np.cos(t * np.pi / 2))
    body[:fade] = x[first:first + fade] * up + x[first + length:first + length + fade] * down
    edge = int(EDGE * RATE)
    data = np.concatenate([body[-edge:], body, body[:edge]]).astype(np.float32).tobytes()
    pcm = ['-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', '-']
    said = subprocess.run(['ffmpeg', '-hide_banner', *pcm, '-af', 'ebur128', '-f', 'null', '-'], input=data, capture_output=True).stderr.decode()
    level = float(said.rsplit('I:', 1)[1].split()[0])
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *pcm, '-af', f'volume={-18.5 - level:.2f}dB,alimiter=limit=0.84:attack=4:release=60:level=disabled',
                    '-c:a', 'libmp3lame', '-b:a', '112k', '-map_metadata', '-1', '-id3v2_version', '0', os.path.join(OUT, name + '.mp3')], input=data, check=True)
    print(json.dumps({'song': name, 'lap': round(length / RATE, 6), 'alike': round(score, 3)}))


def clip(name):
    rate = 32000
    src, secs, peak = CLIPS[name]
    x = read(src, rate, 1)
    i = max(0, int(np.argmax(np.abs(x) > .12 * np.abs(x).max())) - int(.004 * rate))
    y = x[i:i + int(secs * rate)]
    end = int(.06 * rate)
    y[-end:] *= np.linspace(1, 0, end) ** 1.5
    y[:32] *= np.linspace(0, 1, 32)
    y *= peak / np.abs(y).max()
    with wave.open(os.path.join(OUT, name + '.wav'), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype('<i2').tobytes())
    print(json.dumps({'clip': name, 'secs': round(len(y) / rate, 2)}))


for name in SONGS:
    if ONLY is None or name in ONLY:
        song(name)
for name in CLIPS:
    if ONLY is None or name in ONLY:
        clip(name)
