#!/usr/bin/env node
// Checks what AST Pixel Films needs and prints the install command for anything missing.
import { execSync } from "node:child_process";
const mac = process.platform === "darwin", win = process.platform === "win32";
const run = (c) => { try { return execSync(c, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return null; } };
const rows = [];
const major = +process.versions.node.split(".")[0];
rows.push(["Node 22+", major >= 22, `found ${process.versions.node}`, mac ? "brew install node@22 && export PATH=/opt/homebrew/opt/node@22/bin:$PATH" : win ? "winget install OpenJS.NodeJS.LTS" : "install Node 22 LTS from nodejs.org"]);
const ff = run("ffmpeg -version");
rows.push(["ffmpeg", !!ff, ff ? ff.split("\n")[0].slice(0, 40) : "missing", mac ? "brew install ffmpeg" : win ? "winget install Gyan.FFmpeg" : "sudo apt install ffmpeg"]);
const py = run(win ? "python -c \"import numpy;print(numpy.__version__)\"" : "python3 -c \"import numpy;print(numpy.__version__)\"");
rows.push(["python3 + numpy", !!py, py ? "numpy " + py : "missing", (win ? "python" : "python3") + " -m pip install numpy"]);
const hf = run("npx --yes hyperframes --version");
rows.push(["HyperFrames (npx)", !!hf, hf ?? "missing", "npx --yes hyperframes --version   (downloads the CLI; renders need Chrome, which it fetches)"]);
const wh = run(win ? "where whisper-cli" : "which whisper-cli");
rows.push(["whisper-cli (optional, times a voice-over)", !!wh, wh ? "ok" : "not found (optional)", mac ? "brew install whisper-cpp" : "see github.com/ggml-org/whisper.cpp"]);
let ok = true;
for (const [name, good, info, fix] of rows) {
  console.log(`${good ? "OK  " : "MISS"} ${name.padEnd(42)} ${info}`);
  if (!good && !name.includes("optional")) { ok = false; console.log(`     install: ${fix}`); }
}
console.log(ok ? "\nReady to make pixel films." : "\nInstall the missing pieces above, then run this again.");
