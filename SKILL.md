---
name: ast-pixel-films
description: AST Pixel Films by Grow With AST. Makes short pixel-art action films (fights, chases, power-ups, little stories) as code on top of pixelfx (244 MIT pixel effects + a rigged hero), in landscape 16:9 or portrait 9:16, with a made-from-scratch beat, sound effects and an optional voice-over. Starts by asking, one question at a time: which of 10 ideas (or their own), beat speed (slow / middle / fast), voice-over or not, their script or ours, length, then landscape or portrait, then pixel size (chunky / medium / fine). Then it directs the film, checks it with stills and a motion check, opens a live preview and renders locally only after the user's OK. Free and local (Node, HyperFrames, ffmpeg, numpy). Use for "/ast-pixel-films", "pixel film", "pixel art video", "pixel fight video", "8-bit / 16-bit style short", "make a video with pixelfx", or "king vs dragon style video".
---

# AST Pixel Films

Pixel-art action films written as code. Every frame is a pure function of time, drawn by `scene/film.js` into a small
pixel canvas (about 300 x 170 world pixels) and blown up with hard pixels to 1920 x 1080 or 1080 x 1920. Effects come
from the bundled pixelfx library (`template/lib/pixelfx`, MIT); the hero rig, dragon, storm arena and fight effects
come from our own PX01 "King vs Dragon" promo (`examples/king-vs-dragon`, the quality bar).

`SKILL_DIR` below is the folder this file is in.

## Rules that never change

- **Free and local only.** No paid APIs, no cloud renders, no AI images/video/voices that cost credits. HyperFrames
  renders locally (`npx hyperframes render`); `.hyperframes/credit-limit.json` stays `{"credits": 0}`.
- **Original work only.** Generic genres and motifs are fine (a knight, a dragon, a ninja, a mech). Never recreate a
  specific game, film or anime: its names, characters, sprites, logos, levels or music.
- **Ask one question at a time** (steps 1-6 below). Wait for the answer before the next. Keep each question short,
  with numbered options, and always allow "your own".
- **Nothing renders before the user has watched the preview and said OK.**

## Before the first film: check the tools (once)

Run `node SKILL_DIR/scripts/doctor.mjs` (macOS with Homebrew: if `node` fails to start or is older than 22, first
`export PATH=/opt/homebrew/opt/node@22/bin:$PATH` in the same command). It checks Node 22+, ffmpeg, python3 + numpy, and npx hyperframes, and prints
the exact install command for anything missing (macOS: Homebrew; Windows: winget). Fix what it lists, with the user's OK.
Then run `npm install` once in SKILL_DIR: it fetches Rapier (`@dimforge/rapier2d-compat`, free, Apache-2.0) for the physics bake.

## The eight questions (one per message, in this order)

**1. Idea.** Show the 10 ideas from `references/ideas.md` as a numbered list (title + one line each), and add
"11. Your own idea: tell me in one or two lines". If they pick their own, repeat it back in one line.

**2. Sound.** "What kind of beat?" 1. Slow (~80 BPM, big and heavy) 2. Middle (~110 BPM) 3. Fast (~150 BPM, builds
up) 4. My own music file (they give the path). Pick the style yourself from the idea (epic / tense / hype / chill,
see ideas.md) and say which you picked.

**3. Voice-over.** "Do you want a voice-over?" 1. Yes, I'll record my own voice (best) 2. Yes, use a free computer
voice for now (macOS `say`, Windows SAPI; a draft only) 3. No voice-over, just music and effects.

**4. Script.** "Do you have your own script?" 1. Yes (they paste it) 2. No, write it for me.
If you write it: a beat table (see "Script format") and, with a voice-over, the spoken lines: short, punchy, hook in
the first line, one line per beat group. Show it and ask "OK, or what should change?" before going on.
With their own recording: ask them to record it now (phone is fine) and send the file path; transcribe it with
`whisper-cli` if installed (word times), else ask the length and time the beats evenly to their lines.

**5. Length.** 1. 10 s 2. 15 s 3. 20 s (recommended) 4. 30 s 5. 45 s 6. 60 s 7. Other. With a voice-over the film
is at least the voice's length plus 1.5 s.

**6. Format.** 1. Landscape 16:9 (YouTube) 2. Portrait 9:16 (Shorts / Reels / TikTok).

**7. Pixel size.** "How big should the pixels be?" 1. Chunky (100%: big retro pixels, characters fill the frame)
2. Medium (75%: finer pixels, more of the world shows; recommended, the default) 3. Fine (50%: very fine pixels,
characters small on screen, the live preview may stutter). Pass it as `--pixel chunky|medium|fine`; it is
`CFG.PIXEL` in `scene/config.js` and can be changed later in one line.

**8. Fighter detail.** "How many pixels should the characters be made of?" 1. Fine (3x: three times more pixels each
way than the world, smooth crisp characters, same size on screen; recommended, the default) 2. Medium (2x)
3. Same as the world (1x, the old all-chunky look) 4. Extra fine (4x, slowest). Pass it as `--detail 3|2|1|4`; it is
`CFG.DETAIL` in `scene/config.js`. The world and the effects keep the pixel size of question 7; only the fighters
get finer (see "Fine fighters" in `references/kit.md`).

Then say in two lines what you will make (idea, beat, voice, length, format, pixel size, fighter detail) and build it. No more questions unless
something is truly blocked.

## Build

1. **New film folder.** Ask where films should live only if the user has not said; default `./pixel-films/`.
   `node SKILL_DIR/scripts/new_film.mjs --out <films folder> --name <Film_Name> --orient landscape|portrait --dur <s> --pixel chunky|medium|fine --detail 3 --title "<Title>"`
   Finished 20 s fights to start from or borrow from (each has its final video in its examples folder):
   `--example king-vs-dragon` (idea 1), `--example tiger-vs-wolf` (fire tiger vs ice wolf, snowy pass, real physics),
   `--example unicorn-vs-monkey` (rainbow unicorn vs thunder monkey with clones and a growing staff, dusk valley).
   The two animal fights also make their own electronic music (`scripts/edm.py` from `music.json`) and bake their physics.
   (`--example king-vs-dragon` for idea 1: it copies the finished 20 s film, script and sound cues; that film is
   fixed at 20 s, so for another length start from the starter and borrow its pieces.)
   It also writes a default `cues.json` and builds a first soundtrack, so the film previews with sound at once.
2. **Script file.** Save the beat table as `<film>/script.md`.
3. **Direct `scene/film.js`.** Read `references/directing.md` (the rules that made PX01 work) and
   `references/kit.md` (what each piece draws and how to use any of the 244 effects) before writing. Keep the
   structure of the starter / example: holds + shakes + flashes -> poses and keys -> facing -> track(t) -> camera ->
   renderFrame(t) -> rgbaAt(t). Four-legged animals (tiger, wolf, unicorn: add more to `KINDS`) come from
   `scene/beast.js`, the monkey fighter with a staff from `scene/monkey.js`, outdoor places (snowy pass at night, dusk
   valley) from `scene/wilds.js`. New creatures and props are drawn with `scene/raster.js` Layers the way
   `scene/dragon.js` is; new hero looks go in `LOOKS` in `scene/hero.js`.
4. **Sound.** Write `<film>/cues.json` (beat speed/style/cut, voice file, events at the film's hit times) and run
   `python3 SKILL_DIR/scripts/build_audio.py <film>`. Sounds: `sfx/synth` (boom whoosh swing thunder zap fire rumble
   impact riser chime, made by `scripts/sound.py`) and `sfx/cc0` (punches, clangs, swooshes, zaps, power-ups). Every
   hit on screen gets a sound on the same frame; drums cut on the last big moment.
   Free computer voice: `say -o <film>/assets/audio/voice.aiff "<lines>"` (macOS) or PowerShell
   `Add-Type -AssemblyName System.Speech` + `SpeechSynthesizer.SetOutputToWaveFile` (Windows).
5. **Real physics (every action film).** Debris must not be faked with parabolas. Add `export const PHYSICS = {...}`
   at the end of `scene/film.js` (fighter colliders, spawns of rock / ice / wood / snow / ember / spark / petal / star
   at each impact, blasts on the big hits; format at the top of `scripts/physics_bake.mjs`, times in action time),
   call `drawPhysics(f, ta)` from `scene/physics.js` in `renderFrame`, then bake:
   `node SKILL_DIR/scripts/physics_bake.mjs <film>` -> `scene/baked/physics.js`. Rapier simulates every piece at
   120 Hz: they fly, bounce off the fighters' bodies, collide, roll and settle on the floor; the film only plays the
   bake back, so every frame stays a pure function of t. Bake again after any change to PHYSICS or the moves.
   Recolour a kind with `setPhysicsLook("ice", [...])`. (Same engine as pmndrs/react-three-rapier, used directly in
   2D, because our films are pixel canvases, not React.)
6. **Look, judge, fix (at least two rounds).** In the film folder:
   `node tools/stills.mjs stills.png <8-16 times across the film>` and open the PNG;
   `node tools/motion_check.mjs` (every actor moves at least 25 px each half second in action films; fighters swap
   sides 3+ times; both in view 85%+). Fix the worst thing, check again. Typical fixes are in directing.md.
7. **Check:** `npx hyperframes check` in the film folder (Node 22: on macOS `export PATH=/opt/homebrew/opt/node@22/bin:$PATH`
   if the default node is broken).
8. **Preview:** if the VideoHub MCP is available, `hub_live({project: "<film folder>"})`; otherwise
   `npx hyperframes preview` in the film folder. Tell the user to watch it and send notes. Fix notes in the code.
9. **Render only when they say so:** `npx hyperframes render -o <Film_Name>.mp4` in the film folder (or `hub_render`
   with VideoHub). One render at a time. Check the MP4 (`ffprobe`: size, 30 fps, duration, audio) and tell them the path.

## Script format

| Time | Picture | Camera | Sound | Voice-over |
|---|---|---|---|---|
| 0.0 | Bolt splits the black; the dragon prowls in | wide | thunder | "Every storm needs a king." |

Beat spacing by speed: fast = a new picture every 0.5 s, middle = every 1 s, slow = every 2 s (slow still keeps
something alive on screen: wind, embers, breathing). Last beat = the hero image, then a clean end the video can loop on.

## Files

- `template/` copied into every film: `index.html` (canvas page, HyperFrames contract), `scene/` (film.js starter,
  hero.js, dragon.js, arena.js, fx.js, play.js, raster.js, config.js), `lib/pixelfx/` (core + all 244 effects),
  `tools/` (stills, motion_check), `assets/audio/`.
- `examples/king-vs-dragon/`: the PX01 promo fight (film.js, script.md, cues.json, king-vs-dragon.mp4 final at 3x detail).
- `examples/tiger-vs-wolf/`, `examples/unicorn-vs-monkey/`: PX02 and PX03 (film.js, script.md, cues.json, music.json and
  the final MP4): beasts on four legs, the monkey fighter, outdoor places, real physics, our own EDM, 3x fighters.
- `scripts/`: new_film.mjs, sound.py (beats + synth sfx), build_audio.py (mixer), doctor.mjs.
- `references/`: ideas.md, directing.md, kit.md.
