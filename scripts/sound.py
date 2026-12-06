#!/usr/bin/env python3
"""Free, made-from-scratch sound for pixel films (numpy only, nothing downloaded, no licences to worry about).

  python3 scripts/sound.py beat  --speed slow|middle|fast --style epic|tense|hype|chill --dur 20 [--cut 18.5] [--build] --out beat.wav
  python3 scripts/sound.py sfx   --out sfx/synth          (writes boom, whoosh, thunder, zap, fire, rumble, swing, impact, riser, chime .wav)

Speeds: slow ~80 BPM (half-time, big hits, long drone), middle ~110 BPM, fast ~150 BPM (with --build it doubles up
towards the end). --cut silences the drums at that second (a hard stop before the last shot).
"""
import argparse, os, wave
import numpy as np

SR = 48000
rng = np.random.default_rng(7)


def write(path, x):
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    peak = np.max(np.abs(x)) or 1
    x = np.clip(x / peak * 0.89, -1, 1)
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def env(n, a=0.002, d=0.2):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / d)


def lowpass(x, cut):
    """One-pole low-pass (scipy if present, else a plain loop)."""
    k = np.exp(-2 * np.pi * cut / SR)
    try:
        from scipy.signal import lfilter
        return lfilter([1 - k], [1, -k], x)
    except ImportError:
        y = np.empty_like(x); s = 0.0
        for i in range(len(x)):
            s = (1 - k) * x[i] + k * s; y[i] = s
        return y


def noise(n):
    return rng.uniform(-1, 1, n)


# ---- drum voices
def kick(len_s=0.45, f0=140, f1=42):
    n = int(SR * len_s); t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / 0.04)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.001, 0.16) * 1.0


def taiko(len_s=0.9):
    n = int(SR * len_s); t = np.arange(n) / SR
    f = 70 + 50 * np.exp(-t / 0.05)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.002, 0.3)
    skin = lowpass(noise(n), 900) * env(n, 0.001, 0.05)
    return body + 0.8 * skin


def snare(len_s=0.3):
    n = int(SR * len_s)
    tone = np.sin(2 * np.pi * 190 * np.arange(n) / SR) * env(n, 0.001, 0.05)
    nz = (noise(n) - lowpass(noise(n), 1200)) * env(n, 0.001, 0.09)
    return 0.5 * tone + 0.9 * nz


def hat(len_s=0.06):
    n = int(SR * len_s); x = noise(n)
    return (x - lowpass(x, 6000)) * env(n, 0.0005, 0.015) * 0.5


def drone(dur, root=55.0, dark=600):
    n = int(SR * dur); t = np.arange(n) / SR; x = np.zeros(n)
    for r, a in ((1, 1), (1.5, 0.5), (2.003, 0.4), (0.997, 0.6)):
        ph = (root * r * t) % 1
        x += a * (2 * ph - 1)
    x = lowpass(x, dark) * 0.25
    return x * np.minimum(1, t / 1.5)


def place(buf, clip, at, vol=1.0):
    i = int(at * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(clip))
    buf[i:j] += clip[: j - i] * vol


def beat(speed, style, dur, cut, build):
    bpm = {"slow": 80, "middle": 110, "fast": 150}[speed]
    step = 60 / bpm / 2  # 8th notes
    out = np.zeros(int(SR * (dur + 1)))
    K, T, S, Hh = kick(), taiko(), snare(), hat()
    i, t = 0, 0.0
    end = cut if cut else dur
    while t < end:
        bar_pos = i % 8
        dens = 1 + (build and t > dur * 0.6) + (build and t > dur * 0.82)
        if style in ("epic", "tense"):
            if bar_pos in (0, 3, 6) or (speed == "fast" and bar_pos in (2, 5)):
                place(out, T if style == "epic" else K, t, 0.9)
            if bar_pos == 4:
                place(out, S, t, 0.5 if style == "epic" else 0.35)
        elif style == "hype":
            if bar_pos in (0, 4) or (speed != "slow" and bar_pos == 6):
                place(out, K, t, 1.0)
            if bar_pos in (2, 6):
                place(out, S, t, 0.7)
            place(out, Hh, t, 0.5)
        else:  # chill
            if bar_pos in (0, 5):
                place(out, K, t, 0.6)
            if bar_pos == 4:
                place(out, S, t, 0.25)
            if bar_pos % 2 == 0:
                place(out, Hh, t, 0.3)
        if dens > 1:  # the build: extra hits between the beats, then a roll
            for k in range(1, dens):
                place(out, Hh if style == "chill" else S, t + step * k / dens, 0.25 * k)
        i += 1; t += step
    root = {"epic": 49.0, "tense": 46.25, "hype": 55.0, "chill": 65.4}[style]
    d = drone(dur + 1, root, 500 if style != "chill" else 900) * (0.9 if speed == "slow" else 0.6)
    out[: len(d)] += d
    if cut:  # the drone dips at the cut, the hit afterwards is the film's own
        c = int(cut * SR); out[c:] *= np.linspace(1, 0.3, len(out) - c)
    return out[: int(SR * dur)]


# ---- sound effects
def sfx(name):
    if name == "boom":
        n = int(SR * 1.6); t = np.arange(n) / SR
        return np.sin(2 * np.pi * np.cumsum(30 + 60 * np.exp(-t / 0.15)) / SR) * env(n, 0.002, 0.5) + lowpass(noise(n), 400) * env(n, 0.001, 0.35)
    if name == "whoosh":
        n = int(SR * 0.6); t = np.arange(n) / SR; x = noise(n)
        e = np.sin(np.pi * t / t[-1]) ** 2
        return (lowpass(x, 2500) - lowpass(x, 300)) * e * 1.5
    if name == "swing":
        n = int(SR * 0.25); t = np.arange(n) / SR; x = noise(n)
        return (x - lowpass(x, 1500)) * np.sin(np.pi * t / t[-1]) ** 3
    if name == "thunder":
        n = int(SR * 3.0); x = lowpass(noise(n), 700); t = np.arange(n) / SR
        crack = (noise(n) - lowpass(noise(n), 2000)) * env(n, 0.001, 0.08)
        roll = x * (0.6 + 0.4 * np.sin(t * 9) * np.sin(t * 3.3)) * env(n, 0.05, 1.0)
        return crack * 1.2 + roll * 2
    if name == "zap":
        n = int(SR * 0.5); t = np.arange(n) / SR
        buzz = np.sign(np.sin(2 * np.pi * (120 + 40 * np.sin(t * 90)) * t)) * 0.4
        return (buzz + (noise(n) - lowpass(noise(n), 3000)) * 0.6) * env(n, 0.001, 0.15) * (0.5 + 0.5 * (rng.uniform(0, 1, n) > 0.3))
    if name == "fire":
        n = int(SR * 2.0); t = np.arange(n) / SR
        roar = lowpass(noise(n), 900) * 1.6
        crackle = (rng.uniform(0, 1, n) > 0.9993) * rng.uniform(-1, 1, n) * 4
        return (roar + lowpass(crackle, 4000)) * np.minimum(1, t / 0.15) * np.minimum(1, (t[-1] - t) / 0.4)
    if name == "rumble":
        n = int(SR * 2.5); t = np.arange(n) / SR
        return lowpass(noise(n), 120) * 6 * np.sin(np.pi * t / t[-1])
    if name == "impact":
        n = int(SR * 0.5)
        return kick(0.5, 180, 50) + (noise(n) - lowpass(noise(n), 800)) * env(n, 0.001, 0.04)
    if name == "riser":
        n = int(SR * 1.5); t = np.arange(n) / SR
        f = 200 + 1400 * (t / t[-1]) ** 2
        return (np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.3 + (noise(n) - lowpass(noise(n), 1000)) * 0.4 * t / t[-1]) * (t / t[-1])
    if name == "chime":
        n = int(SR * 1.5); t = np.arange(n) / SR
        return sum(np.sin(2 * np.pi * f * t) * env(n, 0.002, d) for f, d in ((880, 0.6), (1320, 0.4), (1760, 0.25)))
    raise SystemExit("unknown sfx " + name)


SFX = ["boom", "whoosh", "swing", "thunder", "zap", "fire", "rumble", "impact", "riser", "chime"]

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["beat", "sfx"])
    ap.add_argument("--speed", default="middle", choices=["slow", "middle", "fast"])
    ap.add_argument("--style", default="epic", choices=["epic", "tense", "hype", "chill"])
    ap.add_argument("--dur", type=float, default=20)
    ap.add_argument("--cut", type=float, default=0)
    ap.add_argument("--build", action="store_true")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    if a.what == "beat":
        write(a.out, beat(a.speed, a.style, a.dur, a.cut, a.build)); print("beat ->", a.out)
    else:
        for s in SFX:
            write(os.path.join(a.out, s + ".wav"), sfx(s))
        print("sfx ->", a.out, ", ".join(SFX))
