#!/usr/bin/env python3
"""Our own electronic music, made from scratch with numpy (no samples, free): kick, clap, hats, sidechained
bass, supersaw chords, arpeggio lead, pads, risers, snare rolls, drop hits. A song is a list of sections timed
to the film, so drops land on the film's big moments.

  python3 edm.py song.json out.wav

song.json: {"dur": 20, "bpm": 150, "key": "A", "scale": "minor", "prog": [0, 5, 2, 6] (scale degrees),
            "sections": [[start, end, "intro|build|drop|drop2|break|groove|outro", {options}], ...],
            "hits": [times of extra drop hits], "seed": 1}
"""
import json, sys, wave
import numpy as np

SR = 48000
NOTE = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}
SCALES = {"minor": [0, 2, 3, 5, 7, 8, 10], "major": [0, 2, 4, 5, 7, 9, 11]}


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def onepole_lp(x, cutoff):
    """Simple low-pass; cutoff may be an array (sweeps)."""
    c = np.broadcast_to(np.asarray(cutoff, float), x.shape)
    a = 1 - np.exp(-2 * np.pi * c / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):  # small arrays only (per note); fine for 20 s songs
        acc += a[i] * (x[i] - acc)
        y[i] = acc
    return y


def lp_fast(x, cutoff):
    """Constant-cutoff low-pass via FFT brick-ish roll-off (fast for long buffers)."""
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 / np.sqrt(1 + (f / cutoff) ** 4)
    return np.fft.irfft(X, len(x))


def hp_fast(x, cutoff):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 - 1 / np.sqrt(1 + (f / cutoff) ** 4)
    return np.fft.irfft(X, len(x))


def saw(f, n, phase=0.0):
    t = np.arange(n) / SR
    return 2 * ((f * t + phase) % 1.0) - 1


class Song:
    def __init__(self, spec):
        self.s = spec
        self.dur = float(spec["dur"])
        self.n = int(self.dur * SR) + SR * 2
        self.bus = {k: np.zeros((self.n, 2)) for k in ("drums", "bass", "music", "fx")}
        self.side = np.ones(self.n)  # sidechain gain from the kick
        self.rng = np.random.default_rng(spec.get("seed", 1))
        root = NOTE[spec.get("key", "A")]
        self.scale = SCALES[spec.get("scale", "minor")]
        self.root = 45 + root if root <= 6 else 33 + root  # bass octave
        self.prog = spec.get("prog", [0, 5, 2, 6])
        self.bpm = float(spec["bpm"])
        self.beat = 60.0 / self.bpm

    # ---- helpers
    def put(self, bus, at, sig, pan=0.0, gain=1.0):
        i = int(at * SR)
        if i >= self.n or i + len(sig) <= 0:
            return
        if i < 0:
            sig, i = sig[-i:], 0
        m = min(len(sig), self.n - i)
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        self.bus[bus][i:i + m, 0] += sig[:m] * gain * l * 1.414
        self.bus[bus][i:i + m, 1] += sig[:m] * gain * r * 1.414

    def degree(self, d, octave=0):
        o, k = divmod(d, 7)
        return self.root + self.scale[k] + 12 * (o + octave)

    def chord(self, bar):
        d = self.prog[bar % len(self.prog)]
        return [self.degree(d), self.degree(d + 2), self.degree(d + 4)]

    # ---- instruments
    def kick(self, at, g=1.0):
        n = int(0.42 * SR)
        t = np.arange(n) / SR
        f = 48 + 130 * np.exp(-t * 28)
        ph = 2 * np.pi * np.cumsum(f) / SR
        s = np.sin(ph) * np.exp(-t * 7.5) + 0.35 * self.rng.standard_normal(n) * np.exp(-t * 300)
        self.put("drums", at, np.tanh(s * 1.6) * 0.9, 0, g)
        i = int(at * SR)
        m = min(int(0.3 * SR), self.n - i)
        if m > 0:
            tt = np.arange(m) / SR
            self.side[i:i + m] = np.minimum(self.side[i:i + m], 1 - 0.75 * np.exp(-tt / 0.09))

    def clap(self, at, g=1.0):
        n = int(0.25 * SR)
        t = np.arange(n) / SR
        e = np.exp(-t * 22) + 0.6 * (np.exp(-np.maximum(0, t - 0.012) * 60) * (t > 0.012)) + 0.5 * (np.exp(-np.maximum(0, t - 0.024) * 60) * (t > 0.024))
        s = hp_fast(self.rng.standard_normal(n), 900) * e * 0.5 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 40) * 0.3
        self.put("drums", at, s, 0.05, g)

    def hat(self, at, g=1.0, open_=False):
        n = int((0.18 if open_ else 0.045) * SR)
        t = np.arange(n) / SR
        s = hp_fast(self.rng.standard_normal(n), 7000) * np.exp(-t * (14 if open_ else 90))
        self.put("drums", at, s * 0.24, 0.3 if open_ else -0.25, g)

    def bass(self, at, midi, length, g=1.0, cutoff=900):
        n = int(length * SR)
        t = np.arange(n) / SR
        f = hz(midi)
        s = 0.6 * saw(f, n) + 0.4 * saw(f * 1.005, n, 0.3) + 0.5 * np.sin(2 * np.pi * f / 2 * t)
        s = lp_fast(s, cutoff) * np.minimum(1, t / 0.005) * np.minimum(1, (length - t) / 0.02)
        self.put("bass", at, np.tanh(s * 1.4) * 0.5, 0, g)

    def supersaw(self, at, midis, length, g=1.0, cutoff=3500, attack=0.01, bus="music"):
        n = int(length * SR)
        t = np.arange(n) / SR
        s = np.zeros(n)
        for m in midis:
            f = hz(m)
            for k, det in enumerate((-0.012, -0.005, 0, 0.006, 0.013)):
                s += saw(f * (1 + det), n, k * 0.21)
        s = lp_fast(s / (5 * len(midis)), cutoff)
        env = np.minimum(1, t / attack) * np.minimum(1, (length - t) / 0.05)
        self.put(bus, at, s * env * 0.55, -0.35, g)
        self.put(bus, at + 0.012, s * env * 0.55, 0.35, g)

    def pluck(self, at, midi, g=1.0, bright=1.0, pan=0.0):
        n = int(0.35 * SR)
        t = np.arange(n) / SR
        f = hz(midi)
        s = 0.7 * saw(f, n) + 0.3 * np.sign(np.sin(2 * np.pi * f * t))
        s = lp_fast(s, 2500 * bright) * np.exp(-t * 9)
        self.put("music", at, s * 0.35, pan, g)
        self.put("music", at + 0.75 * self.beat, s * 0.12, -pan, g)  # dotted echo

    def bell(self, at, midi, g=1.0):
        n = int(1.2 * SR)
        t = np.arange(n) / SR
        f = hz(midi)
        s = (np.sin(2 * np.pi * f * t + 2 * np.sin(2 * np.pi * f * 3.5 * t) * np.exp(-t * 4))) * np.exp(-t * 3.2)
        self.put("music", at, s * 0.22, 0.2, g)

    def riser(self, a, b, g=1.0):
        n = int((b - a) * SR)
        t = np.arange(n) / SR
        u = t / (b - a)
        noise = self.rng.standard_normal(n)
        s = hp_fast(noise, 400) * u ** 2 * 0.25
        f = 200 * 2 ** (u * 3)
        s += saw(1, n) * 0 + np.sin(2 * np.pi * np.cumsum(f) / SR) * u * 0.12
        self.put("fx", a, s, 0, g)

    def roll(self, a, b, g=1.0):
        t = a
        while t < b:
            u = (t - a) / max(1e-6, b - a)
            self.clap(t, g * (0.3 + 0.7 * u))
            t += self.beat / (2 if u < 0.5 else 4 if u < 0.8 else 8)

    def impact(self, at, g=1.0):
        n = int(2.0 * SR)
        t = np.arange(n) / SR
        s = np.sin(2 * np.pi * np.cumsum(30 + 60 * np.exp(-t * 6)) / SR) * np.exp(-t * 2.2) * 0.9
        s += lp_fast(self.rng.standard_normal(n), 3000) * np.exp(-t * 3) * 0.35
        self.put("fx", at, np.tanh(s), 0, g)

    def pad(self, a, b, bar0=0, g=1.0, cutoff=1400):
        t, bar = a, bar0
        L = self.beat * 4
        while t < b - 0.01:
            l = min(L, b - t)
            self.supersaw(t, [m + 12 for m in self.chord(bar)], l + 0.3, g * 0.55, cutoff, attack=0.25)
            t += L; bar += 1

    # ---- sections
    def section(self, a, b, kind, o):
        B, bar = self.beat, 0
        steps = int(round((b - a) / (B / 4)))
        energy = {"intro": 0.3, "build": 0.7, "drop": 1.0, "drop2": 1.15, "break": 0.4, "groove": 0.8, "outro": 0.2}[kind]
        if kind in ("intro", "break", "outro"):
            self.pad(a, b + (1.5 if kind == "outro" else 0), o.get("bar", 0), 0.9 if kind != "outro" else 1.0, 900 if kind == "intro" else 1600)
        for i in range(steps):
            t = a + i * B / 4
            if t >= b - 1e-6:
                break
            beat_i, sub = divmod(i, 4)
            bar = beat_i // 4
            ch = self.chord(bar + o.get("bar", 0))
            if kind == "intro":
                if sub == 0 and o.get("bells") and beat_i % 1 == 0:
                    self.bell(t, ch[beat_i % 3] + 24, 0.8)
                if sub == 2:
                    self.hat(t, 0.4)
            elif kind == "break":
                if sub % 2 == 0:
                    self.pluck(t, ch[(i // 2) % 3] + 24, 0.7, 0.6, 0.3 if (i // 2) % 2 else -0.3)
                if sub == 2:
                    self.hat(t, 0.5)
                if o.get("tick") and sub == 0:
                    self.kick(t, 0.35)
            elif kind == "outro":
                if sub == 0 and beat_i < 3:
                    self.bell(t, ch[beat_i % 3] + 24, 0.9)
            else:  # build, groove, drop, drop2
                if sub == 0:
                    self.kick(t, 1.0 if kind != "build" else 0.85)
                if kind != "build" and sub == 0 and beat_i % 2 == 1:
                    self.clap(t, 0.9)
                if sub == 2:
                    self.hat(t, 0.9, open_=kind in ("drop", "drop2"))
                if kind in ("drop", "drop2") and sub in (1, 3):
                    self.hat(t, 0.45)
                # bass: rolling offbeat 16ths in drops, offbeat 8ths otherwise
                if (kind in ("drop", "drop2") and sub != 0) or (kind in ("build", "groove") and sub == 2):
                    self.bass(t, ch[0] - 12 + (12 if (kind == "drop2" and sub == 3) else 0), B / 4 * 0.9, 0.9, 700 + 900 * energy)
                # lead arp
                if kind in ("drop", "drop2", "groove") and o.get("lead", True):
                    pattern = o.get("arp", [0, 1, 2, 1, 2, 3, 2, 1])
                    k = pattern[i % len(pattern)]
                    note = ch[k % 3] + 12 * (k // 3) + 24
                    if kind == "drop2" or sub % 2 == 0:
                        self.pluck(t, note, 0.8 if kind == "drop2" else 0.6, 1.3 if kind == "drop2" else 1.0, 0.25 if i % 2 else -0.25)
                if kind == "build" and sub % 2 == 0:
                    self.pluck(t, ch[(i // 2) % 3] + 24, 0.5 * (0.5 + (t - a) / (b - a)), 0.5 + (t - a) / (b - a))
        # chords on the bar
        if kind in ("drop", "drop2", "groove"):
            tt, bb = a, o.get("bar", 0)
            while tt < b - 0.01:
                l = min(B * 4, b - tt)
                for s in range(8 if kind != "groove" else 4):  # stabs on the off-beats (8ths) for drive
                    st = tt + s * (B / 2 if kind != "groove" else B) + (B / 4 if kind != "groove" else B / 2)
                    if st < tt + l and st < b:
                        self.supersaw(st, [m + 12 for m in self.chord(bb)], B / 4, 0.5 * energy, 2200 + 2000 * (energy - 0.8))
                tt += B * 4; bb += 1
        if o.get("riser"):
            self.riser(*o["riser"])
        if o.get("roll"):
            self.roll(*o["roll"])

    def render(self):
        for a, b, kind, *rest in self.s["sections"]:
            self.section(float(a), float(b), kind, rest[0] if rest else {})
        for h in self.s.get("hits", []):
            self.impact(h, 0.9)
        side = self.side[:, None]
        mix = self.bus["drums"] * 0.9 + self.bus["bass"] * side * 1.0 + self.bus["music"] * (0.35 + 0.65 * side) * 0.8 + self.bus["fx"] * 0.8
        cut = self.s.get("cut")
        n = int(self.dur * SR)
        mix = mix[:n]
        # a short stereo room: two taps
        for d, k in ((0.031, 0.18), (0.057, 0.12)):
            j = int(d * SR)
            mix[j:, 0] += mix[:-j, 1] * k
            mix[j:, 1] += mix[:-j, 0] * k
        mix = np.tanh(mix * 0.9)
        mix /= max(1e-6, np.abs(mix).max()) / 0.85
        f = int(0.03 * SR)
        mix[:f] *= np.linspace(0, 1, f)[:, None]
        mix[-f:] *= np.linspace(1, 0, f)[:, None]
        return mix


def main(song, out):
    spec = json.load(open(song))
    mix = Song(spec).render()
    pcm = (np.clip(mix, -1, 1) * 32767).astype("<i2")
    with wave.open(out, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    print(out, f"{len(mix) / SR:.2f} s")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])
