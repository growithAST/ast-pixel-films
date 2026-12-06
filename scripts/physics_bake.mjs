#!/usr/bin/env node
// Real physics for a pixel film, baked once with Rapier (the engine behind pmndrs/react-three-rapier; Apache-2.0).
//   node <skill>/scripts/physics_bake.mjs <film folder>
// Reads PHYSICS and track(t) from <film>/scene/film.js, simulates rigid bodies (rocks, ice, snow, sparks, petals...)
// that fly, bounce, roll, collide with each other, with the floor and with the fighters' moving bodies, and settle.
// Writes <film>/scene/baked/physics.js, which scene/physics.js plays back as a pure function of t (HyperFrames can
// seek anywhere). Run it again whenever PHYSICS or the choreography changes.
//
// PHYSICS = {
//   actors: { tiger: { w: 56, h: 30, up: 10 } },   // collider box per track(t).actors[name]; up = gap under it (legs),
//                                                   // so debris rolls under bellies and bounces off bodies
//   spawns: [ { t, x, y, n, kind: "rock"|"ice"|"snow"|"ember"|"spark"|"petal"|"wood"|"star",
//               speed: [min, max] px/s, angle: [a0, a1] (radians, -1.57 = straight up), size: [min, max] px,
//               spin, bounce, friction, life (s, fades; omit = stays), ghost (s it passes through fighters, 0.12), seed } ],
//   blasts: [ { t, x, y, power, radius } ],                                // push everything near (x, y) away
//   gravity: 600 (px/s^2), floor: 0
// }
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import RAPIER_ from "@dimforge/rapier2d-compat";

const film = resolve(process.argv[2] || ".");
const out = join(film, "scene/baked/physics.js");
mkdirSync(join(film, "scene/baked"), { recursive: true });
if (!existsSync(out)) writeFileSync(out, "export const BAKE = null;\n");
const F = await import(pathToFileURL(join(film, "scene/film.js")).href);
const P = F.PHYSICS;
if (!P) { console.error("scene/film.js has no PHYSICS export: nothing to bake"); process.exit(1); }
const R = RAPIER_.default ?? RAPIER_;
await R.init();

const S = 16;                       // world pixels per metre
const HZ = 120, REC = 30;           // simulation steps and recorded frames per second
const DUR = F.DURATION;
const world = new R.World({ x: 0, y: (P.gravity ?? 600) / S });
world.timestep = 1 / HZ;
const floorY = P.floor ?? 0;
// collision groups (membership << 16 | filter): floor 1, fighters 2, heavy debris 4, light bits 8
const G = { floor: (1 << 16) | 0xffff, actor: (2 << 16) | 4, heavy: (4 << 16) | 7, ghost: (4 << 16) | 5, light: (8 << 16) | 1 };
world.createCollider(R.ColliderDesc.cuboid(4000 / S, 50 / S).setTranslation(0, (floorY + 50) / S).setFriction(0.9).setCollisionGroups(G.floor));

// fighters: kinematic boxes that follow track(t)
const actors = {};
for (const [name, a] of Object.entries(P.actors ?? {})) {
  const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -4000 / S));
  world.createCollider(R.ColliderDesc.roundCuboid(a.w / 2 / S - 0.1, a.h / 2 / S - 0.1, 0.1).setFriction(0.6).setRestitution(0.2).setCollisionGroups(G.actor), body);
  actors[name] = { body, ...a };
}
function moveActors(t, first) {
  const tr = F.track(Math.min(t, DUR - 1e-3));
  for (const a of tr.actors ?? []) {
    const A = actors[a.name];
    if (!A) continue;
    const hide = a.hidden;
    const p = { x: a.x / S, y: hide ? -4000 / S : (a.y - (A.up ?? 8) - A.h / 2) / S };
    if (first) A.body.setTranslation(p, true); else A.body.setNextKinematicTranslation(p);
  }
}

// a seeded random
const rnd = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const LIGHT = { ember: 1, spark: 1, petal: 1, snow: 1, star: 1 };
const bodies = [];
const spawns = (P.spawns ?? []).slice().sort((a, b) => a.t - b.t);
const blasts = (P.blasts ?? []).slice().sort((a, b) => a.t - b.t);
let si = 0, bi = 0;
function spawn(sp) {
  const r = rnd((sp.seed ?? 1) * 97 + Math.round(sp.t * 100));
  for (let i = 0; i < (sp.n ?? 10); i++) {
    const kind = sp.kind ?? "rock", size = lerp(...(sp.size ?? [1.5, 4]), r()), ang = lerp(...(sp.angle ?? [-2.6, -0.5]), r()), v = lerp(...(sp.speed ?? [80, 220]), r());
    const x = sp.x + (r() - 0.5) * (sp.spread ?? 6), y = (sp.y ?? -4) + (r() - 0.5) * (sp.spread ?? 6) * 0.5;
    const desc = R.RigidBodyDesc.dynamic().setTranslation(x / S, y / S).setLinvel(Math.cos(ang) * v / S, Math.sin(ang) * v / S)
      .setAngvel((r() - 0.5) * (sp.spin ?? 12)).setCanSleep(true).setCcdEnabled(true);
    if (LIGHT[kind]) desc.setLinearDamping(kind === "snow" ? 1.2 : kind === "petal" ? 2.5 : 0.4).setGravityScale(kind === "petal" ? 0.15 : kind === "ember" || kind === "spark" ? 0.5 : 0.8);
    const body = world.createRigidBody(desc);
    let verts = null, col;
    if (kind === "snow" || kind === "ember" || kind === "spark" || kind === "star") col = R.ColliderDesc.ball(Math.max(0.5, size / 2) / S);
    else {
      const k = 5 + Math.floor(r() * 3);
      verts = [];
      for (let j = 0; j < k; j++) { const a = (j / k) * Math.PI * 2 + r() * 0.5, rr = size * (kind === "ice" ? (j % 2 ? 0.45 : 1.2) : 0.7 + r() * 0.4); verts.push([Math.cos(a) * rr * (kind === "wood" ? 1.8 : 1), Math.sin(a) * rr * (kind === "wood" ? 0.5 : 1)]); }
      col = R.ColliderDesc.convexHull(new Float32Array(verts.flatMap(([a, b]) => [a / S, b / S]))) ?? R.ColliderDesc.ball(size / 2 / S);
    }
    col.setRestitution(sp.bounce ?? (kind === "ice" ? 0.35 : kind === "rock" ? 0.25 : 0.1)).setFriction(sp.friction ?? (kind === "ice" ? 0.15 : 0.8)).setDensity(LIGHT[kind] ? 0.3 : 2);
    const ghost = sp.ghost ?? 0.12;
    col.setCollisionGroups(LIGHT[kind] ? G.light : ghost > 0 ? G.ghost : G.heavy); // light bits only hit the floor
    const collider = world.createCollider(col, body);
    bodies.push({ body, collider, solid: !LIGHT[kind] && ghost > 0 ? sp.t + ghost : null, kind, t0: sp.t, size: +size.toFixed(2), verts: verts && verts.map(([a, b]) => [+a.toFixed(1), +b.toFixed(1)]), life: sp.life ?? null, hue: Math.floor(r() * 4), frames: [] });
  }
}
const lerp = (a, b, u) => a + (b - a) * u;
function blast(b) {
  for (const B of bodies) {
    if (B.gone) continue;
    const p = B.body.translation(), dx = p.x * S - b.x, dy = p.y * S - b.y, d = Math.hypot(dx, dy);
    if (d > b.radius) continue;
    const k = (1 - d / b.radius) * (b.power ?? 300) / S * B.body.mass();
    B.body.wakeUp();
    B.body.applyImpulse({ x: (dx / (d || 1)) * k, y: ((dy / (d || 1)) - 0.8) * k }, true);
  }
}

moveActors(0, true);
const steps = Math.ceil(DUR * HZ), every = HZ / REC;
for (let s = 0; s <= steps; s++) {
  const t = s / HZ;
  while (si < spawns.length && spawns[si].t <= t) spawn(spawns[si++]);
  while (bi < blasts.length && blasts[bi].t <= t) blast(blasts[bi++]);
  for (const B of bodies) {
    if (B.solid !== null && t >= B.solid) { B.collider.setCollisionGroups(G.heavy); B.solid = null; }
    if (B.life && !B.gone && t > B.t0 + B.life) { world.removeRigidBody(B.body); B.gone = true; }
  }
  if (s % every === 0) for (const B of bodies) {
    if (B.gone) continue;
    const p = B.body.translation();
    B.frames.push(Math.round(p.x * S * 4), Math.round(p.y * S * 4), Math.round(B.body.rotation() * 1000));
  }
  moveActors(t + 1 / HZ, false);
  world.step();
}
// store: per body its start frame and Int16 triples, base64; a sleeping tail is trimmed (the player holds the last frame)
const enc = [];
for (const B of bodies) {
  const f0 = Math.ceil(B.t0 * REC);
  let n = B.frames.length / 3;
  while (n > 2 && B.frames[(n - 1) * 3] === B.frames[(n - 2) * 3] && B.frames[(n - 1) * 3 + 1] === B.frames[(n - 2) * 3 + 1] && B.frames[(n - 1) * 3 + 2] === B.frames[(n - 2) * 3 + 2]) n--;
  const a = new Int16Array(B.frames.slice(0, n * 3).map((v) => Math.max(-32768, Math.min(32767, v))));
  enc.push({ k: B.kind, f0, s: B.size, v: B.verts, l: B.life, h: B.hue, d: Buffer.from(a.buffer).toString("base64") });
}
const js = `// Baked by scripts/physics_bake.mjs (Rapier 2D ${R.version()}, ${HZ} Hz). Do not edit: run the bake again.\nexport const BAKE = ${JSON.stringify({ rec: REC, bodies: enc })};\n`;
writeFileSync(out, js);
console.log(`baked ${bodies.length} bodies, ${(js.length / 1024).toFixed(0)} KB -> ${out}`);
