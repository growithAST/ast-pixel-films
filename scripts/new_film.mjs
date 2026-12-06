#!/usr/bin/env node
// Make a new pixel film folder from the template.
//   node scripts/new_film.mjs --out <films folder> --name <Film_Name> [--orient landscape|portrait] [--dur 20] [--fps 30]
//        [--title "Shown title"] [--example king-vs-dragon]
import { cpSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const a = Object.fromEntries(process.argv.slice(2).join(" ").split(/--/).filter(Boolean).map((s) => { const [k, ...v] = s.trim().split(" "); return [k, v.join(" ") || true]; }));
if (!a.out || !a.name) { console.error("need --out <folder> --name <Film_Name>"); process.exit(1); }
const orient = a.orient === "portrait" ? "portrait" : "landscape", W = orient === "portrait" ? 1080 : 1920, H = orient === "portrait" ? 1920 : 1080;
const DUR = a.example ? 20 : +(a.dur || 20),  // the example is choreographed for 20 s
 FPS = +(a.fps || 30), title = a.title || a.name.replace(/_/g, " ");
const dir = resolve(a.out, a.name);
if (existsSync(join(dir, "index.html"))) { console.error("already exists:", dir); process.exit(1); }
mkdirSync(dir, { recursive: true });
cpSync(join(ROOT, "template"), dir, { recursive: true });
writeFileSync(join(dir, "scene/config.js"), `// Written by scripts/new_film.mjs. W x H is the output size; the film draws at W/s x H/s pixels and is blown up.\nexport const CFG = { W: ${W}, H: ${H}, DUR: ${DUR}, FPS: ${FPS}, ORIENT: "${orient}" };\n`);
const html = readFileSync(join(dir, "index.html"), "utf8").replaceAll("{{W}}", W).replaceAll("{{H}}", H).replaceAll("{{DUR}}", DUR).replaceAll("{{TITLE}}", title);
writeFileSync(join(dir, "index.html"), html);
if (a.example) {
  const ex = join(ROOT, "examples", a.example);
  cpSync(join(ex, "film.js"), join(dir, "scene/film.js"));
  for (const f of ["cues.json", "script.md"]) if (existsSync(join(ex, f))) cpSync(join(ex, f), join(dir, f));
  if (a.dur && +a.dur !== 20) console.log("note: the example is made for 20 s, so the film is 20 s");
} else writeFileSync(join(dir, "cues.json"), JSON.stringify({ duration: DUR, beat: { speed: "middle", style: "epic", cut: DUR - 1.5 }, voice: null, events: [] }, null, 1) + "\n");
mkdirSync(join(dir, ".videohub"), { recursive: true });
writeFileSync(join(dir, ".videohub/project.json"), JSON.stringify({ title, render: { fps: FPS } }, null, 1) + "\n");
console.log(`film ready: ${dir}\n  ${W}x${H} (${orient}), ${DUR} s at ${FPS} fps\n  next: write scene/film.js and cues.json, then  node tools/stills.mjs stills.png 1 2 3`);
