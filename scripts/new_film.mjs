#!/usr/bin/env node
// Make a new pixel film folder from the template.
//   node scripts/new_film.mjs --out <films folder> --name <Film_Name> [--orient landscape|portrait] [--dur 20] [--fps 30]
//        [--pixel chunky|medium|fine (or 1|0.75|0.5, default medium)] [--detail 1|2|3 (default 3)] [--title "Shown title"]
//        [--example king-vs-dragon|tiger-vs-wolf|unicorn-vs-monkey]
import { cpSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const a = Object.fromEntries(process.argv.slice(2).join(" ").split(/--/).filter(Boolean).map((s) => { const [k, ...v] = s.trim().split(" "); return [k, v.join(" ") || true]; }));
if (!a.out || !a.name) { console.error("need --out <folder> --name <Film_Name>"); process.exit(1); }
const orient = a.orient === "portrait" ? "portrait" : "landscape", W = orient === "portrait" ? 1080 : 1920, H = orient === "portrait" ? 1920 : 1080;
const DUR = a.example ? 20 : +(a.dur || 20),  // the example is choreographed for 20 s
 FPS = +(a.fps || 30), title = a.title || a.name.replace(/_/g, " ");
// pixel size: 1 = chunky (big pixels), 0.75 = medium (default), 0.5 = fine (small characters, slower preview)
const PIXEL = { chunky: 1, medium: 0.75, fine: 0.5 }[a.pixel] ?? (+a.pixel || 0.75);
// fighter detail: the characters are drawn with DETAIL x more pixels each way than the world (same size on screen).
// 3 = fine (default), 2 = medium, 1 = same pixels as the world (the old look)
const DETAIL = Math.max(1, Math.min(4, Math.round(+a.detail || 3)));
const dir = resolve(a.out, a.name);
if (existsSync(join(dir, "index.html"))) { console.error("already exists:", dir); process.exit(1); }
mkdirSync(dir, { recursive: true });
cpSync(join(ROOT, "template"), dir, { recursive: true });
writeFileSync(join(dir, "scene/config.js"), `// Written by scripts/new_film.mjs. W x H is the output size; the film draws at W/s x H/s pixels and is blown up.\nexport const CFG = { W: ${W}, H: ${H}, DUR: ${DUR}, FPS: ${FPS}, ORIENT: "${orient}", PIXEL: ${PIXEL}, DETAIL: ${DETAIL} };\n`);
const html = readFileSync(join(dir, "index.html"), "utf8").replaceAll("{{W}}", W).replaceAll("{{H}}", H).replaceAll("{{DUR}}", DUR).replaceAll("{{TITLE}}", title);
writeFileSync(join(dir, "index.html"), html);
if (a.example) {
  const ex = join(ROOT, "examples", a.example);
  cpSync(join(ex, "film.js"), join(dir, "scene/film.js"));
  for (const f of ["cues.json", "script.md", "music.json"]) if (existsSync(join(ex, f))) cpSync(join(ex, f), join(dir, f));
  // our own electronic music, made from the example's music.json (cues.json then uses "beat": "music")
  if (existsSync(join(dir, "music.json"))) {
    mkdirSync(join(dir, "assets/audio"), { recursive: true });
    for (const py of process.platform === "win32" ? ["python", "py"] : ["python3", "python"]) {
      const r = spawnSync(py, [join(ROOT, "scripts/edm.py"), join(dir, "music.json"), join(dir, "assets/audio/music.wav")], { stdio: "inherit" });
      if (r.status === 0) break;
    }
  }
  // real physics: bake the example's PHYSICS with Rapier (needs npm install in the skill folder once)
  if (readFileSync(join(dir, "scene/film.js"), "utf8").includes("export const PHYSICS")) {
    const r = spawnSync(process.execPath, [join(ROOT, "scripts/physics_bake.mjs"), dir], { stdio: "inherit" });
    if (r.status !== 0) console.log("physics bake failed: run  npm install  in the skill folder, then  node scripts/physics_bake.mjs " + dir);
  }
  if (a.dur && +a.dur !== 20) console.log("note: the example is made for 20 s, so the film is 20 s");
} else {
  // default cues, timed to the starter film's beats (fractions of the length), so the film plays with sound at once
  const B = (f) => +(f * DUR).toFixed(2);
  const events = [["rumble", 0, 0.5], ["whoosh", B(0.28), 0.7], ["thunder", B(0.33), 1], ["zap", B(0.35), 0.8], ["riser", B(0.4), 0.6],
    ["whoosh", B(0.52), 0.9], ["hit_metal_clang", B(0.55), 0.9], ["boom", B(0.56), 1], ["thunder", B(0.85), 0.8]];
  writeFileSync(join(dir, "cues.json"), JSON.stringify({ duration: DUR, beat: { speed: "middle", style: "epic", cut: B(0.85), build: true }, voice: null, events }, null, 1) + "\n");
}
// build the soundtrack now, so the film is checkable and previewable straight away
for (const py of process.platform === "win32" ? ["python", "py"] : ["python3", "python"]) {
  const r = spawnSync(py, [join(ROOT, "scripts/build_audio.py"), dir], { stdio: "inherit" });
  if (r.status === 0) break;
}
mkdirSync(join(dir, ".videohub"), { recursive: true });
writeFileSync(join(dir, ".videohub/project.json"), JSON.stringify({ title, render: { fps: FPS } }, null, 1) + "\n");
console.log(`film ready: ${dir}\n  ${W}x${H} (${orient}), ${DUR} s at ${FPS} fps, pixel size ${PIXEL}, fighter detail ${DETAIL}x\n  next: write scene/film.js and cues.json, then  node tools/stills.mjs stills.png 1 2 3`);
