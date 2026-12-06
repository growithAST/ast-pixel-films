#!/usr/bin/env python3
"""Mix a film's soundtrack from its cues.json (free and local: numpy + ffmpeg).

  python3 <skill>/scripts/build_audio.py <film folder>

cues.json:
{
 "duration": 20,
 "beat":  {"speed": "fast", "style": "epic", "cut": 18.5, "build": true, "vol": 0.8}   (or "beat": "path/to/music.mp3", or null)
 "voice": {"file": "assets/audio/voice.wav", "at": 0.3, "vol": 1.0}                    (or null)
 "events": [["thunder", 0.0, 1.0], ["whoosh", 2.55, 0.9, 1.1], ["hit_metal_clang", 3.5], ...]
}
An event is [sound, at, volume=1, pitch=1, length=None]. A sound is a file in the film's assets/audio/, a synth
sound from <skill>/sfx/synth (boom whoosh swing thunder zap fire rumble impact riser chime), a CC0 sound from
<skill>/sfx/cc0 (hit_punch_heavy, hit_metal_clang, digital_zap_riser_up, ui_swoosh_up, ...), or a full path.
The beat ducks under the voice. Out: assets/audio/soundtrack.wav, -14 LUFS, exactly `duration` seconds.
"""
import json, os, subprocess, sys, glob

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def find(name, film):
    if os.path.isabs(name) and os.path.exists(name):
        return name
    for d in (os.path.join(film, "assets/audio"), os.path.join(SKILL, "sfx/synth"), os.path.join(SKILL, "sfx/cc0")):
        hits = sorted(glob.glob(os.path.join(d, name + ".*")))
        if hits:
            return hits[0]
    p = os.path.join(film, name)
    if os.path.exists(p):
        return p
    raise SystemExit(f"sound not found: {name} (looked in the film's assets/audio, sfx/synth, sfx/cc0)")


def main(film):
    film = os.path.abspath(film)
    cues = json.load(open(os.path.join(film, "cues.json")))
    dur = float(cues.get("duration", 20))
    out = os.path.join(film, "assets/audio/soundtrack.wav")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    filt = []

    srcs = []  # (path, at, vol, pitch, length, tag)
    beat = cues.get("beat")
    if isinstance(beat, dict):
        bw = os.path.join(film, "assets/audio/beat.wav")
        cmd = [sys.executable, os.path.join(SKILL, "scripts/sound.py"), "beat", "--speed", beat.get("speed", "middle"),
               "--style", beat.get("style", "epic"), "--dur", str(dur), "--cut", str(beat.get("cut", 0) or 0), "--out", bw]
        if beat.get("build"):
            cmd.append("--build")
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)
        srcs.append((bw, 0, beat.get("vol", 0.8), 1, None, "beat"))
    elif isinstance(beat, str) and beat:
        srcs.append((find(beat, film), 0, 0.7, 1, None, "beat"))
    voice = cues.get("voice")
    if voice:
        v = voice if isinstance(voice, dict) else {"file": voice}
        srcs.append((find(v["file"], film), v.get("at", 0), v.get("vol", 1.0), 1, None, "voice"))
    for e in cues.get("events", []):
        name, at = e[0], float(e[1])
        vol = e[2] if len(e) > 2 else 1.0
        pitch = e[3] if len(e) > 3 else 1.0
        length = e[4] if len(e) > 4 else None
        srcs.append((find(name, film), at, vol, pitch, length, "fx"))

    args, beat_l, voice_l, fx_l = [], None, None, []
    for i, (path, at, vol, pitch, length, tag) in enumerate(srcs):
        if length:
            args += ["-t", str(length / pitch if pitch < 1 else length)]
        args += ["-i", path]
        ch = f"[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo"
        if pitch != 1:
            ch += f",asetrate={int(48000 * pitch)},aresample=48000"
        if length:
            ch += f",afade=t=out:st={max(0, length - 0.08)}:d=0.08"
        ms = int(float(at) * 1000)
        ch += f",volume={vol},adelay={ms}|{ms},apad=whole_dur={dur}"
        lab = f"s{i}"
        if tag == "beat":
            beat_l = lab
        elif tag == "voice":
            voice_l = lab
        else:
            fx_l.append(lab)
        filt.append(ch + f"[{lab}]")
    mix_in = list(fx_l)
    if beat_l and voice_l:
        filt.append(f"[{voice_l}]asplit=2[vk][vm]")
        filt.append(f"[{beat_l}][vk]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=300[bd]")
        mix_in += ["bd", "vm"]
    else:
        mix_in += [l for l in (beat_l, voice_l) if l]
    if not mix_in:
        raise SystemExit("nothing to mix: add a beat, a voice or events to cues.json")
    filt.append("".join(f"[{l}]" for l in mix_in) + f"amix=inputs={len(mix_in)}:normalize=0,alimiter=limit=0.89,"
                f"loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,apad=whole_dur={dur},atrim=0:{dur}[out]")
    subprocess.run(["ffmpeg", "-y", "-v", "error", *args, "-filter_complex", ";".join(filt), "-map", "[out]", "-ar", "48000", out], check=True)
    print(out, f"({len(srcs)} sounds, {dur:g} s)")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
