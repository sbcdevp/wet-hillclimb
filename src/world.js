// SYSTEM 3b - the forest: placement (shared with physics colliders), plant meshes, ground meshes, painted sprites.
import { rng, clamp, mix, smooth, vnoise, fbm, HALF_W } from './track.js';
import { norm } from './anim.js';

export const VEG = { spruce: 0, pine: 1, birch: 2, autumn: 3, young: 4 }, SMALL = { grass: 0, tan: 1, fern: 2, bush: 3, rock: 4, marker: 5, redpole: 6 };
// character of the stage: 0 open .. 1 dense dark forest, per side
export const forestAt = (s, side) => smooth(.34, .56, fbm(s * .0062 + side * 13.3 + 40, side * 3.1 + 2, 2));
export const mixAt = (s, side) => fbm(s * .009 + side * 5.7 + 90, side * 2 + 8, 2);       // spruce..birch
export const fenceAt = (s, side) => side < 0 && forestAt(s, side) > .3 && vnoise(s * .006 + 3, 77) > .60;

// a sum in steps: each yield says how far it is, so a page can draw in between
export const planting = function* (T) {
  T.pool = pools();
  const R = rng(77), trees = [], small = Array.from({ length: 10 }, () => []), CH = 24, nC = Math.ceil(T.L / CH); let rnd = R;
  const put = (arr, s, d, sc, tint, extra = 0, sink = 0) => {
    const q = s / T.ds, i = T.at(Math.floor(q)), x = T.X[i] - T.TZ[i] * d, z = T.Z[i] + T.TX[i] * d, p = T.project(x, z);
    if (Math.abs(p.d) < Math.abs(d) - 1.2 || Math.abs(p.d) < HALF_W + .15) return null;       // would land on another stretch of road
    const a = rnd() * 6.283, o = { x, y: T.ground(x, z) - sink, z, sc, c: Math.cos(a), s: Math.sin(a), tint, v: extra, S: s, d: p.d }; arr.push(o); return o;
  };
  for (let s = 0; s < T.L; s += 1) { if (s % 10 === 0) yield .12 * s / T.L; for (const side of [-1, 1]) {
    const f = forestAt(s, side), b = mixAt(s, side), dens = f * .62 + .10;
    for (let k = 0; k < 5; k++) if (R() < dens * [.58, .74, .85, .92, .95][k]) {
      const lo = mix(6.4, 4.0, f), d = lo + [0, 4.5, 10, 18, 29][k] + R() * [4.5, 5.5, 8, 11, 16][k];
      if (R() > .16 + .84 * smooth(.2, .55, f + (k > 1 ? .22 : 0))) continue;
      let v = b < .43 ? VEG.pine : VEG.spruce; const r = R(); if (r < smooth(.42, .7, b) * (k < 2 ? .6 : .25)) v = R() < .22 ? VEG.autumn : VEG.birch; else if (k < 2 && r > .84) v = VEG.young;
      const sc = [16 + R() * 8, 18 + R() * 7, 8 + R() * 5, 6 + R() * 4, 3 + R() * 4][v]; put(trees, s + R(), side * (HALF_W + d), sc, R(), v, .15);
    }
    { const wall = smooth(.36, .58, vnoise(s * .013 + side * 51, 19)); if (R() < .10 + .52 * wall) { const e = 3.0 + R() * 6; put(trees, s, side * (HALF_W + e), (1.7 + R() * 3.4) * (.75 + .09 * e), R(), R() < .20 ? VEG.young : R() < .80 ? VEG.birch : VEG.autumn, .22); } }
  } }
  const lush = s => vnoise(s * .018, 5);
  for (let s = 0; s < T.L; s += .25) { if (s % 2 === 0) yield .12 + .55 * s / T.L; for (const side of [-1, 1]) {
    const f = forestAt(s, side), tan = smooth(.35, .62, fbm(s * .02 + side * 9 + 60, 4, 2));
    for (let k = 0; k < 9; k++) { const e = .34 + Math.pow(R(), 1.5) * 7.5; if (R() < f * .45 * smooth(2.5, 6, e)) continue; const clp = vnoise(s * .55 + side * 31, e * .8 + 7), isT = R() < tan * .17 * (.2 + 1.5 * clp) + .012; put(small[isT ? 1 : 0], s + R() * .25, side * (HALF_W + e), (.20 + R() * R() * .62) * (.55 + .9 * clp) * (e < .7 ? .55 : .92) * (isT ? 1.0 : 1), R(), 0, .03); }
    if (R() < .07 + .30 * smooth(.45, .7, vnoise(s * .04 + side * 5, 29))) put(small[2], s, side * (HALF_W + 1.0 + R() * 8), .40 + R() * .6, R(), 0, .04);
    const hg = smooth(.46, .66, vnoise(s * .016 + side * 21, 41)); if (R() < .06 + .30 * hg) put(small[R() < .16 ? 9 : 3], s, side * (HALF_W + 1.7 + R() * 6.5), (.7 + R() * 1.1) * (1 + 1.1 * hg), R(), 0, .12);
    if (R() < .011 + .06 * smooth(.6, .8, vnoise(s * .03 + side * 7, 12))) put(small[4], s, side * (HALF_W + 1.3 + R() * R() * 8), .12 + R() * R() * .95, R(), 0, .06);
  } }
  for (let s = 12; s < T.L; s += 25) { const k = Math.abs(T.lerpA(T.K, s)), side = T.lerpA(T.K, s) > 0 ? -1 : 1; if (k > .0045) put(small[5], s, side * (HALF_W + .75), 1, R()); else if (vnoise(s * .02, 31) > .68) put(small[6], s, (R() < .5 ? -1 : 1) * (HALF_W + .8), 1, R()); }
  // second pass on its own dice: bent dead grass, shrub banks, boulders, piles of cut branches
  { const Q = rng(4242); rnd = Q; for (let s = 0; s < T.L; s += .5) { if (s % 5 === 0) yield .67 + .15 * s / T.L; for (const side of [-1, 1]) {
    const f = forestAt(s, side), bent = smooth(.40, .62, vnoise(s * .09 + side * 17, 63)), bank = smooth(.50, .66, vnoise(s * .021 + side * 33, 71)), rk = smooth(.70, .84, vnoise(s * .024 + side * 11, 88));
    for (let k = 0; k < 3; k++) if (Q() < bent * .40 + .03) { const e = .55 + Math.pow(Q(), 1.3) * 5.5; put(small[7], s + Q() * .5, side * (HALF_W + e), (.32 + Q() * .50) * (e < 1 ? .6 : 1), Q(), 0, .04); }
    if (Q() < bank * .55) { const e = 1.7 + Q() * 4.8; put(small[Q() < .14 ? 9 : 3], s, side * (HALF_W + e), (.9 + Q() * 1.5) * (e < 2.8 ? .75 : 1.1), Q(), 0, .16); }
    if (Q() < rk * .16 * (1 - f * .4)) { const e = 2.7 + Q() * 4.5, z = .5 + Q() * Q() * 1.7; put(small[4], s, side * (HALF_W + e + z * .5), z, Q(), 0, z * .30); if (Q() < .7) put(small[4], s + (Q() - .5) * 3, side * (HALF_W + e - .8), .2 + Q() * .35, Q(), 0, .07); }
    if (Q() < .0042) put(small[8], s, side * (HALF_W + 1.7 + Q() * 1.5), 1.1 + Q() * .7, Q(), 0, .03);
  } } }
  // tall growth is trodden down around the piles, and opened on the road side of each boulder, so they can be seen
  { const near = new Map(), B = 4; const mark = (o, r) => { for (let k = Math.floor((o.S - r) / B); k <= Math.floor((o.S + r) / B); k++) { if (!near.has(k)) near.set(k, []); near.get(k).push([o.S, o.d, r]); } };
    small[8].forEach(o => mark(o, 1.25 * o.sc)); small[4].forEach(o => { if (o.sc > .45) mark({ S: o.S, d: o.d - Math.sign(o.d) * o.sc * .8 }, .9 * o.sc); });
    for (const k of [1, 2, 3, 7, 9]) { yield .83; small[k] = small[k].filter(o => { const l = near.get(Math.floor(o.S / B)); return !l || !l.some(([s, d, r]) => (o.S - s) ** 2 + (o.d - d) ** 2 < r * r); }); } }
  // chunked, static instance data: x y z scale | cos sin tint fade
  // every plant has its own distance up to which it stands (packed into tint): it shrinks into the ground there, alone, so nothing ever goes missing a block at a time
  const FAR = [0, 0, 120, 168, 216, 216, 216, 120, 144, 168], THIN = [[1, 20], [.85, 42], [.6, 64], [.42, 86], [.3, 106], [0, 130]], reachOf = (u, k) => { if (FAR[k]) return FAR[k] * (.86 + .14 * u); for (let i = 1; i < THIN.length; i++) if (u >= THIN[i][0]) return mix(THIN[i - 1][1], THIN[i][1], (THIN[i - 1][0] - u) / (THIN[i - 1][0] - THIN[i][0])); return 130; };
  const pack = (a, k) => { const L = rng(900 + k); a.forEach(o => { o.far = Math.floor(reachOf(L(), k)); }); a.sort((p, q) => Math.floor(p.S / CH) - Math.floor(q.S / CH) || q.far - p.far); const D = new Float32Array(a.length * 8), off = new Uint32Array(nC + 1); let c = 0; a.forEach((o, i) => { while (c <= Math.floor(o.S / CH) && c <= nC) off[c++] = i; o.i = i; D.set([o.x, o.y, o.z, o.sc, o.c, o.s, Math.min(o.tint, .999) + o.far, forestAt(o.S, Math.sign(o.d))], i * 8); }); while (c <= nC) off[c++] = a.length;
    const box = Array.from({ length: nC }, (_, q) => { let x = 0, y = 0, z = 0, r = 0, h = 0; const n = off[q + 1] - off[q]; for (let i = off[q]; i < off[q + 1]; i++) { x += a[i].x / n; y += a[i].y / n; z += a[i].z / n; } for (let i = off[q]; i < off[q + 1]; i++) r = Math.max(r, Math.hypot(a[i].x - x, a[i].y - y, a[i].z - z) + a[i].sc * 1.6); return [x, y, z, r]; });
    return { D, off, n: a.length, box, far: Float32Array.from(a, o => o.far) }; };
  // colliders on a coarse hash
  const hash = new Map(), G = 8, key = (x, z) => Math.floor(x / G) * 73856093 ^ Math.floor(z / G) * 19349663, none = [];
  const solid = (o, r, more) => { if (Math.abs(o.d) > 22) return; const k = key(o.x, o.z); if (!hash.has(k)) hash.set(k, []); hash.get(k).push({ x: o.x, z: o.z, r, ...more }); };
  // young trees, shrubs and road markers give way: they are pushed over and stay down until the next run
  const down = [], all = [], dirty = [], F0 = o => forestAt(o.S, Math.sign(o.d)), lay = (o, kind, soft, wood, end) => { const k = { soft, wood, gone: false, fell: (dir, v) => { k.dir = dir; k.w = Math.min(6, 1.2 + v * .22); k.a = 0; k.end = end; down.push(k); all.push(k); }, o, kind, f0: F0(o) }; return k; };
  const code = k => k.f0 * .98 + 1 + Math.round(k.a * 40) + 64 * ((Math.round(k.dir / 6.28318 * 64) + 64) % 64), mark = (k, f) => { if (k.kind < 0) k.o.f = f; else dirty.push([k.kind, k.o.i, f]); };
  const tick = dt => { for (let i = down.length - 1; i >= 0; i--) { const k = down[i]; k.w += dt * 7 * Math.sin(k.a + .1); k.a = Math.min(k.end, k.a + k.w * dt); mark(k, code(k)); if (k.a >= k.end) down.splice(i, 1); } }, restore = () => { for (const k of all) { k.gone = false; mark(k, k.kind < 0 ? 0 : k.f0); } all.length = down.length = 0; };
  trees.forEach(o => { if (o.sc > 6) solid(o, .13 + o.sc * .009); else solid(o, .10 + o.sc * .03, lay(o, -1, 260 * o.sc * o.sc, o.sc / 6, 1.42)); }); small[4].forEach(o => { if (o.sc > .45) solid(o, o.sc * .8); });
  for (const k of [3, 9]) small[k].forEach(o => solid(o, .28 * o.sc, lay(o, k, 900 * o.sc, .1, 1.15))); for (const k of [5, 6]) small[k].forEach(o => solid(o, .05, lay(o, k, 2500, .6, 1.5)));
  const beds = []; for (const [k, a] of small.entries()) { yield .85 + k * .015; beds.push(pack(a, k)); }
  const colliders = (x, z) => { let r = none; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const h = hash.get(key(x + i * G, z + j * G)); if (h) r = r.length ? r.concat(h) : h; } return r; };
  return { trees, small: beds, CH, nC, colliders, tick, restore, dirty };
};
export const plant = T => { const g = planting(T); for (;;) { const r = g.next(); if (r.done) return r.value; } };

// ---- plant meshes. vertex = pos3 uv2 shade tile sway
class PM {
  constructor() { this.v = []; this.i = []; } get n() { return this.v.length / 8; }
  V(p, u, v, sh, tile, sw) { this.v.push(p[0], p[1], p[2], u, v, sh, tile, sw); return this.n - 1; }
  strip(a, b, c, d, u0, u1, sh0, sh1, tile, s0, s1) { const k = this.n; this.V(a, u0, 1, sh0, tile, s0); this.V(b, u0, 0, sh0, tile, s0); this.V(c, u1, 0, sh1, tile, s1); this.V(d, u1, 1, sh1, tile, s1); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  trunk(h, r0, r1, tile, y0 = -.02) { const k = this.n, S = 7; for (let j = 0; j <= 5; j++) for (let i = 0; i <= S; i++) { const a = i / S * 6.283, t = j / 5, r = mix(r0, r1, t); this.V([Math.cos(a) * r, y0 + t * h, Math.sin(a) * r], i / S * 2, t * 6, .55 + .25 * Math.cos(a), tile, t * t * .2); } for (let j = 0; j < 5; j++) for (let i = 0; i < S; i++) { const a = k + j * (S + 1) + i; this.i.push(a, a + 1, a + S + 2, a, a + S + 2, a + S + 1); } }
  // bough: two bent segments, rolled about its axis
  bough(y, ang, len, wid, rise, droop, roll, shade, tile, rad = .004) {
    const c = Math.cos(ang), s = Math.sin(ang), P = t => [c * (rad + len * t), y + rise * len * t - droop * len * t * t, s * (rad + len * t)], side = [-s * Math.cos(roll), Math.sin(roll), c * Math.cos(roll)], w = wid * .5;
    const o = (p, k) => [p[0] + side[0] * k, p[1] + side[1] * k, p[2] + side[2] * k], a = P(0), b = P(.52), d = P(1);
    this.strip(o(a, w), o(a, -w), o(b, -w), o(b, w), 0, .52, shade * .42, shade * .8, tile, y * .3, y * .5 + .1); this.strip(o(b, w), o(b, -w), o(d, -w), o(d, w), .52, 1, shade * .8, shade * 1.12, tile, y * .5 + .1, y * .7 + .3);
  }
}
export function plantMeshes() {
  const out = {}, R = rng(5);
  const conifer = (whorls, per, bare, wide, wid, tA = 0, tB = 1) => {
    const m = new PM(); m.trunk(.985, .0105, .0015, 8);
    for (let w = 0; w < whorls; w++) for (let k = 0; k < per; k++) {
      const t = clamp((w + k / per + (R() - .5) * .9) / whorls, 0, .995), y = mix(bare, .985, t), prof = Math.pow(1 - t, .82) * wide * (bare > .3 ? smooth(0, .22, t) * .5 + .5 : 1) + .012;
      { const a = (w * per + k) * 2.39996 + R() * .8, L = prof * (.60 + R() * .62); m.bough(y, a, L, L * wid * (.8 + .4 * R()), .22 - .28 * (1 - t), .20 + .22 * (1 - t), (R() - .5) * 2.3, mix(.5, 1.0, t) * (.62 + .55 * R()), R() < .35 ? tB : tA); }
    }
    if (bare > .3) for (let k = 0; k < (whorls > 20 ? 46 : 16); k++) m.bough(mix(.07, bare + .08, R()), R() * 6.283, .045 + R() * .07, .05, .06, .22, (R() - .5) * 2, .75, 7); // dead lower limbs
    m.strip([-.02, .93, 0], [.02, .93, 0], [.004, 1.02, 0], [-.004, 1.02, 0], .4, 1, 1, 1, tB, .8, 1); return m;
  };
  const broad = (n, tile, sz, multi) => {
    const m = new PM(); for (let k = 0; k < multi; k++) { const b = m.n; m.trunk(.86, .012, .003, 9); const a = k * 2.3, l = multi > 1 ? .16 : .04; for (let i = b; i < m.n; i++) { const y = m.v[i * 8 + 1]; m.v[i * 8] += Math.cos(a) * l * y; m.v[i * 8 + 2] += Math.sin(a) * l * y; } }
    // crown = a dozen uneven sprays on their own limbs, with sky between them and a few shoots sticking out
    const NL = 13, lob = Array.from({ length: NL }, (_, i) => { const t = (i + R() * .8) / NL, a = i * 2.4 + R() * 1.3, out = (.10 + .24 * R()) * Math.pow(Math.sin(Math.PI * clamp(t * .80 + .14, 0, 1)), .6); return [Math.cos(a) * out, mix(.20, .90, t), Math.sin(a) * out, .075 + .085 * R()]; });
    for (let k = 0; k < n; k++) { const Lb = lob[k % NL], shoot = R() < .10 ? 1.5 : 1, ph = R() * 6.283, ct = R() * 2 - 1, q0 = Math.cbrt(R()) * Lb[3] * shoot, st = Math.sqrt(1 - ct * ct), c = [Lb[0] + Math.cos(ph) * st * q0 * 1.15, Math.max(.06, Lb[1] + ct * q0 * .95), Lb[2] + Math.sin(ph) * st * q0 * 1.15], y = c[1], t = clamp((y - .15) / .8, 0, 1), rr = Math.hypot(c[0], c[2]) * .6 + (.5 + .5 * ct) * .09, s = sz * (.7 + .6 * R()), q = R() * 6.283, tl = (R() - .5) * 1.4, ux = Math.cos(q) * s, uz = Math.sin(q) * s, vx = -Math.sin(q) * Math.sin(tl) * s, vz = Math.cos(q) * Math.sin(tl) * s, vy = Math.cos(tl) * s, sh = (.38 + .62 * clamp(rr / .2, 0, 1)) * mix(.62, 1.1, t);
      m.strip([c[0] - ux + vx, c[1] + vy, c[2] - uz + vz], [c[0] - ux - vx, c[1] - vy, c[2] - uz - vz], [c[0] + ux - vx, c[1] - vy, c[2] + uz - vz], [c[0] + ux + vx, c[1] + vy, c[2] + uz + vz], 0, 1, sh, sh, tile, y * .6 + .3, y * .6 + .4); }
    return m;
  };
  out.tree = [[conifer(42, 8, .05, .17, .58), conifer(18, 7, .05, .18, .85)], [conifer(28, 8, .42, .14, .62, 15, 15), conifer(12, 7, .42, .15, .9, 15, 15)], [broad(440, 2, .058, 2), broad(150, 2, .098, 1)], [broad(420, 3, .060, 2), broad(140, 3, .100, 1)], [conifer(20, 8, .02, .30, .6), conifer(9, 6, .02, .31, 1.0)]];
  const cards = (n, tile, w, h, spread, lean) => { const m = new PM(); for (let k = 0; k < n; k++) { const a = k / n * 3.1416 + R() * .4, c = Math.cos(a) * w, s = Math.sin(a) * w, ox = (R() - .5) * spread, oz = (R() - .5) * spread, lx = (R() - .5) * lean, lz = (R() - .5) * lean, b = m.n; m.V([ox - c, 0, oz - s], 0, 1, .42, tile, 0); m.V([ox + c, 0, oz + s], 1, 1, .42, tile, 0); m.V([ox + c + lx, h, oz + s + lz], 1, 0, 1.08, tile, 1); m.V([ox - c + lx, h, oz - s + lz], 0, 0, 1.08, tile, 1); m.i.push(b, b + 1, b + 2, b, b + 2, b + 3); } return m; };
  // grass: narrow bent cards leaning every way out of a common root, so no flat face ever lines up with the road
  const tuft = (n, tile, w, h, spread, lean) => { const m = new PM(); for (let k = 0; k < n; k++) { const a = k / n * 6.2832 + R() * .8, c = Math.cos(a), s = Math.sin(a), hh = h * (.62 + .5 * R()), ln = lean * (.25 + .9 * R()), ox = (R() - .5) * spread, oz = (R() - .5) * spread, b = m.n, x0 = R() * .45, x1 = x0 + .55; for (let j = 0; j < 3; j++) { const t = j / 2, out = ln * t * t, y = hh * (t - .16 * t * t * ln), ww = w * (1 + .25 * t); for (const q of [-1, 1]) m.V([ox + c * ww * q - s * out, y, oz + s * ww * q + c * out], q < 0 ? x0 : x1, 1 - t, .40 + .66 * t, tile, t); } for (let j = 0; j < 2; j++) m.i.push(b + j * 2, b + j * 2 + 1, b + j * 2 + 3, b + j * 2, b + j * 2 + 3, b + j * 2 + 2); } return m; };
  const bush = (t0 = 10, t1 = 2) => { const m = new PM(), lob = Array.from({ length: 6 }, () => { const a = R() * 6.283, r = .30 * Math.sqrt(R()); return [Math.cos(a) * r, .12 + R() * .34, Math.sin(a) * r, .20 + R() * .16]; }); for (let k = 0; k < 104; k++) { const L = lob[k % 6], a = R() * 6.283, e = Math.acos(1 - 1.5 * R()), r = L[3] * (.55 + .5 * R()), c = [L[0] + Math.cos(a) * Math.sin(e) * r, Math.max(.05, L[1] + Math.cos(e) * r * 1.1), L[2] + Math.sin(a) * Math.sin(e) * r], q = R() * 6.283, s = .085 + .055 * R(), ux = Math.cos(q) * s, uz = Math.sin(q) * s, tl = (R() - .5) * 1.6, sh = (.30 + .75 * clamp(c[1] / .62, 0, 1)) * (.62 + .45 * (r / L[3] - .3)); m.strip([c[0] - ux, c[1] + s, c[2] - uz + tl * s], [c[0] - ux, c[1] - s, c[2] - uz - tl * s], [c[0] + ux, c[1] - s, c[2] + uz - tl * s], [c[0] + ux, c[1] + s, c[2] + uz + tl * s], 0, 1, sh, sh, R() < .78 ? t0 : t1, .4, .4); } return m; };
  const rock = () => { const m = new PM(), N = 18, M = 11; for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const a = i / N * 6.28318, e = j / M * 3.14159, d = [Math.cos(a) * Math.sin(e), Math.cos(e), Math.sin(a) * Math.sin(e)], q = Math.round(d[0] * 1.7) * .13 + Math.round(d[1] * 2.1) * .11; const r = .72 + .42 * (fbm(d[0] * 1.8 + 9, d[1] * 1.8 + d[2] * 1.7 + 9, 4) - .5) * 2 + q * d[1] * .5; m.V([d[0] * r * 1.25, d[1] * r * .8, d[2] * r], i / N * 3, j / M * 1.5, .34 + .72 * smooth(-.5, .9, d[1]) + (vnoise(d[0] * 5 + 20, d[1] * 5 + d[2] * 5 + 20) - .5) * .35, 11, 0); } for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; m.i.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); } return m; };
  const brush = () => { const m = new PM(); for (let k = 0; k < 20; k++) { const a = R() * 6.283, L = .7 + R() * 1.1, c = Math.cos(a), s = Math.sin(a), y0 = .04 + R() * .30, up = (R() - .35) * .45, ox = (R() - .5) * .7, oz = (R() - .5) * .7, r = .010 + R() * R() * .030, b = m.n, S = 5; for (let j = 0; j < 4; j++) for (let i = 0; i <= S; i++) { const t = j / 3 - .5, q = i / S * 6.283, w = r * (1.1 - .7 * (t + .5)), bow = (.25 - t * t) * .3 * Math.sin(k * 7), u = Math.cos(q) * w, v = Math.sin(q) * w; m.V([ox + c * L * t - s * (u + bow), y0 + up * L * (t + .5) + v, oz + s * L * t + c * (u + bow)], i / S, t * 3, .62 + .42 * Math.sin(q), 9, 0); } for (let j = 0; j < 3; j++) for (let i = 0; i < S; i++) { const e = b + j * (S + 1) + i; m.i.push(e, e + 1, e + S + 2, e, e + S + 2, e + S + 1); } }
    for (let k = 0; k < 12; k++) m.bough(.08 + R() * .4, R() * 6.283, .5 + R() * .5, .55, .25 * R(), .3 * R(), (R() - .5) * 2.4, 1.1, 7, 0); return m; };
  const pole = (h, r, tile) => { const m = new PM(), S = 8; for (const [y0, y1, rr] of [[-.1, h, r]]) for (let j = 0; j < 2; j++) for (let i = 0; i <= S; i++) { const a = i / S * 6.283; m.V([Math.cos(a) * rr, j ? y1 : y0, Math.sin(a) * rr], i / S, j ? 0 : 1, .75 + .3 * Math.cos(a), tile, 0); } for (let i = 0; i < S; i++) m.i.push(i, i + 1, i + S + 2, i, i + S + 2, i + S + 1); return m; };
  out.small = [tuft(6, 4, .42, .92, .8, .62), tuft(6, 5, .40, 1.15, .8, .70), cards(5, 6, .62, .8, .4, .5), bush(), rock(), pole(.95, .055, 12), pole(1.1, .035, 13), cards(4, 16, .80, .74, .8, .8), brush(), bush(3, 2)]; return out;
}
// fence posts and wire as one static mesh, same vertex format, world space
export function fenceMesh(T) {
  const m = new PM(), hs = [.18, .38, .58, .80, 1.02]; let prev = null;
  for (let s = 0; s < T.L; s += 3.1) { if (!fenceAt(s, -1)) { prev = null; continue; } const i = T.at(Math.round(s / T.ds)), d = -(HALF_W + 2.7), x = T.X[i] - T.TZ[i] * d, z = T.Z[i] + T.TX[i] * d, y = T.ground(x, z), b = m.n, r = .045, tilt = (vnoise(s, 3) - .5) * .12; for (let j = 0; j < 2; j++) for (let k = 0; k <= 6; k++) { const a = k / 6 * 6.283; m.V([x + Math.cos(a) * r + j * tilt, y - .2 + j * 1.42, z + Math.sin(a) * r], k / 6, j * 2, .7 + .35 * Math.sin(a), 8, 0); } for (let k = 0; k < 6; k++) m.i.push(b + k, b + k + 1, b + k + 8, b + k, b + k + 8, b + k + 7); m.i.push(b + 7, b + 8, b + 10, b + 7, b + 10, b + 12);
    if (prev) for (const h of hs) { const w = .0045, k = m.n, sag = 0; m.V([prev[0], prev[1] + h - w, prev[2]], 0, 0, .9, 14, 0); m.V([prev[0], prev[1] + h + w, prev[2]], 0, 0, .9, 14, 0); m.V([x, y + h + w, z], 0, 0, .9, 14, 0); m.V([x, y + h - w, z], 0, 0, .9, 14, 0); m.i.push(k, k + 1, k + 2, k, k + 2, k + 3); } prev = [x, y, z]; }
  return m;
}
// start, split and finish gates: tile 20 = post, 21 = start cloth, 22 = split cloth, 23 = finish cloth
export function gateMesh(T, m, gates) {
  for (const [s, kind] of gates) { const i = T.at(Math.round(s / T.ds)), at = (d, y) => [T.X[i] - T.TZ[i] * d, y, T.Z[i] + T.TX[i] * d], arch = kind !== 22, D = 3.9, H = arch ? 4.9 : 1.75, top = T.roadY(s) + H;
    for (const g of [-1, 1]) { const b = m.n, p = at(g * D, 0), y0 = T.ground(p[0], p[2]) - .3, r = arch ? .055 : .03; for (let j = 0; j < 2; j++) for (let k = 0; k <= 10; k++) { const a = k / 10 * 6.283; m.V([p[0] + Math.cos(a) * r, j ? top + .06 : y0, p[2] + Math.sin(a) * r], k / 10, j * (top - y0), .62 + .3 * Math.sin(a), 20, 0); } for (let k = 0; k < 10; k++) m.i.push(b + k, b + k + 1, b + k + 12, b + k, b + k + 12, b + k + 11);
      if (!arch) { const k = m.n; [[0, 0], [0, .62], [.62, .62], [.62, 0]].forEach(([x, y]) => m.V(at(g * (D + x), top - .62 + y), x / .62, y / .62, .85, kind, 0)); m.i.push(k, k + 1, k + 2, k, k + 2, k + 3); } }
    if (arch) { const b = m.n, n = 24, h = .92; for (let k = 0; k <= n; k++) { const t = k / n, d = -D + 2 * D * t, sag = .16 * 4 * t * (1 - t), lean = .05 * Math.sin(t * 9 + s); for (const e of [0, 1]) { const q = at(d, top - sag - (1 - e) * h); m.V([q[0] + T.TX[i] * lean * (1 - e), q[1], q[2] + T.TZ[i] * lean * (1 - e)], t, e, .80 + .16 * Math.sin(t * 9 + s) * (1 - e), kind, 0); } } for (let k = 0; k < n; k++) { const a = b + k * 2; m.i.push(a, a + 1, a + 3, a, a + 3, a + 2); } } }
  return m;
}
export const gatePosts = (T, gates) => gates.flatMap(([s]) => [-3.9, 3.9].map(d => { const i = T.at(Math.round(s / T.ds)); return { x: T.X[i] - T.TZ[i] * d, z: T.Z[i] + T.TX[i] * d, r: .06 }; }));
// ground = pos3 nrm3 d s
export function groundMeshes(T) {
  const C = 2, CN = 24, chunks = [], verts = [], idx = [], W = Math.ceil((T.maxX - T.minX) / C), H = Math.ceil((T.maxZ - T.minZ) / C), pt = (x, z) => { const p = T.project(x, z), s = p.s, d = p.d; let y = T.ground(x, z, p); if (Math.abs(d) < HALF_W + 1) y -= .16 * (1 - smooth(HALF_W + .25, HALF_W + 1, Math.abs(d))); return [y, d, s]; };
  for (let cz = 0; cz < H; cz += CN) for (let cx = 0; cx < W; cx += CN) {
    const mx = T.minX + (cx + CN / 2) * C, mz = T.minZ + (cz + CN / 2) * C, p = T.project(mx, mz), nd = Math.hypot(mx - T.X[p.i], mz - T.Z[p.i]); if (nd > 78) continue;
    const b = verts.length / 8, S = CN + 3, h = []; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) h.push(pt(T.minX + (cx + i - 1) * C, T.minZ + (cz + j - 1) * C)); let y0 = 1e9, y1 = -1e9;
    for (let j = 1; j <= CN + 1; j++) for (let i = 1; i <= CN + 1; i++) { const k = j * S + i, n = norm([h[k - 1][0] - h[k + 1][0], 2 * C, h[k - S][0] - h[k + S][0]]), y = h[k][0]; y0 = Math.min(y0, y); y1 = Math.max(y1, y); verts.push(T.minX + (cx + i - 1) * C, y, T.minZ + (cz + j - 1) * C, ...n, h[k][1], h[k][2]); }
    const i0 = idx.length; for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) { const a = b + j * (CN + 1) + i; idx.push(a, a + CN + 1, a + CN + 2, a, a + CN + 2, a + 1); } chunks.push({ x: mx, y: (y0 + y1) / 2, z: mz, r: 36 + (y1 - y0) / 2, i0, n: idx.length - i0 });
  }
  { // coarse skirt for the hills behind the trees
    const F = 18, w = Math.ceil((T.maxX - T.minX) / F), hh = Math.ceil((T.maxZ - T.minZ) / F), b = verts.length / 8, i0 = idx.length, D = []; for (let j = 0; j <= hh; j++) for (let i = 0; i <= w; i++) { const x = T.minX + i * F, z = T.minZ + j * F, [y, d, s] = pt(x, z); D.push(Math.abs(d)); verts.push(x, y - (Math.abs(d) < 95 ? 2.5 : 0), z, 0, 1, 0, 60, s); } for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) { const a = j * (w + 1) + i; if (Math.min(D[a], D[a + 1], D[a + w + 1], D[a + w + 2]) < 30) continue; idx.push(b + a, b + a + w + 1, b + a + w + 2, b + a, b + a + w + 2, b + a + 1); } chunks.push({ far: true, i0, n: idx.length - i0 });
  }
  const rv = [], ri = [], lat = [-3.35, -2.95, -2.6, -2.25, -1.7, -1.15, -.6, 0, .6, 1.15, 1.7, 2.25, 2.6, 2.95, 3.35], M = lat.length;
  for (let i = 0; i <= T.N; i++) { const k = i % T.N; for (const d of lat) { const x = T.X[k] - T.TZ[k] * d, z = T.Z[k] + T.TX[k] * d, p = { s: k * T.ds, d }, y = T.ground(x, z, p) - (Math.abs(d) > 3.2 ? .3 : 0) + (Math.abs(d) < 3 ? 0 : -.03), e = .4, gx = T.ground(x + e, z) - T.ground(x - e, z), gz = T.ground(x, z + e) - T.ground(x, z - e); rv.push(x, y, z, ...norm([-gx, 2 * e, -gz]), d, i * T.ds); } }
  for (let i = 0; i < T.N; i++) for (let j = 0; j < M - 1; j++) { const a = i * M + j; ri.push(a, a + 1, a + M + 1, a, a + M + 1, a + M); }
  return { v: new Float32Array(verts), i: new Uint32Array(idx), chunks, rv: new Float32Array(rv), ri: new Uint32Array(ri), perM: (M - 1) * 6 };
}

// ---- painted sprite atlas, 4x4 tiles of 512
export function paintAtlas() {
  const S = 512, cv = new OffscreenCanvas(S * 4, S * 4), g = cv.getContext('2d', { willReadFrequently: true }), R = rng(11); g.lineCap = 'round';
  const tile = (n, fn) => { g.save(); g.beginPath(); g.rect((n % 4) * S, (n >> 2) * S, S, S); g.clip(); g.translate((n % 4) * S, (n >> 2) * S); fn(); g.restore(); };
  const line = (x, y, a, b, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(a, b); g.stroke(); };
  const rgb = (r, gg, b, v = 0) => { const k = 1 + (R() - .5) * v; return `rgb(${r * k | 0},${gg * k | 0},${b * k | 0})`; };
  const LAY3 = [[.30, 0], [.72, 0], [1.25, 1]];                       // shadowed interior, body, lit tips
  const spruce = (dens, base) => () => {
    const twig = (x, y, a, L, w, k, hi) => {
      line(x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, w, rgb(62 * k, 50 * k, 38 * k, .4)); const n = L / 2.6 * dens | 0;
      for (let i = 0; i < n; i++) { const t = R(), q = (5 + R() * 9) * (1 - t * .35), px = x + Math.cos(a) * L * t, py = y + Math.sin(a) * L * t, sd = R() < .5 ? 1 : -1, b = a + sd * (.30 + R() * .7), up = -Math.sin(b), l = k * (.55 + .9 * R()) * (1 + .35 * up) * (hi && R() < .16 ? 1.9 : 1), g = hi && l > 1.6 ? 1 : 0;
        line(px, py, px + Math.cos(b) * q, py + Math.sin(b) * q, 1.1 + R() * 1.1, rgb((base[0] + g * 26 + 18 * t) * l, (base[1] + g * 18 + 20 * t) * l, (base[2] + g * 34 + 6 * t) * l, .3)); }
    };
    for (const [k, hi] of LAY3) { const m = hi ? 26 : 34; twig(0, 256, 0, 486, hi ? 3 : 7, k, hi); for (let i = 0; i < m; i++) { const t = (i + R()) / m, sd = i & 1 ? 1 : -1, L = (225 * Math.pow(1 - t, .62) * (.45 + .7 * R()) * smooth(-.05, .14, t) + 12) * (hi ? .92 : 1), x = 14 + t * 446, a = sd * (.62 + R() * .5); twig(x, 256, a, L, 2.4, k, hi); for (let j = 0; j < L / 24; j++) { const u = .2 + R() * .75; twig(x + Math.cos(a) * L * u, 256 + Math.sin(a) * L * u, a + (R() < .5 ? 1 : -1) * (.45 + R() * .45), L * .32 * (1.15 - u) + 12, 1.3, k * (.8 + .4 * R()), hi); } } }
  };
  tile(0, spruce(1.15, [44, 62, 42])); tile(1, spruce(.95, [56, 76, 44]));
  const leaves = (n, pal, sz, rad = 236) => () => {
    const sp = Array.from({ length: 34 }, () => { const a = R() * 6.283, r = rad * (.45 + .55 * R()); return [256 + Math.cos(a) * r, 262 + Math.sin(a) * r * .94, a + (R() - .5) * 1.2]; });
    for (const [k, hi] of LAY3) {
      for (const [x, y] of sp) if (!hi) line(256, 290, x, y, 1.8, rgb(66 * k, 56 * k, 46 * k, .4));
      for (let i = 0; i < n * (hi ? .55 : 1); i++) { const s0 = sp[R() * sp.length | 0], t = Math.pow(R(), .6), x = mix(256, s0[0], t) + (R() - .5) * 78 * (1.15 - t * .5), y = mix(285, s0[1], t) + (R() - .5) * 78 * (1.15 - t * .5) - (hi ? 5 : 0), c = pal[R() * pal.length | 0], s = sz * (.55 + R() * .75), wet = hi && R() < .13, l = k * (.55 + .85 * R()) * mix(1.22, .66, clamp((y - 20) / 470, 0, 1));
        g.save(); g.translate(x, y); g.rotate(R() * 6.28); g.scale(1, .32 + R() * .5); g.fillStyle = wet ? rgb((c[0] * .5 + 105) * l, (c[1] * .5 + 112) * l, (c[2] * .5 + 108) * l, .2) : rgb(c[0] * l, c[1] * l, c[2] * l, .25); g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s, s * 1.2, 0); g.quadraticCurveTo(0, s, -s, 0); g.fill(); g.restore(); }
    }
  };
  tile(2, leaves(620, [[84, 112, 54], [100, 124, 60], [68, 96, 50], [118, 130, 66]], 11)); tile(3, leaves(600, [[172, 130, 50], [146, 108, 44], [120, 114, 54], [160, 96, 44], [92, 104, 50]], 11));
  const grass = (n, pal, H, seed) => () => { for (const [k, hi] of LAY3) for (let i = 0; i < n * (hi ? .6 : 1); i++) { const x = 256 + (R() - .5) * 430, h = H * (.30 + R() * .7) * (1 - .25 * Math.abs(x - 256) / 215), l = (R() - .5) * 170 + (x - 256) * .12, c = pal[R() * pal.length | 0], q = k * (.6 + .8 * R()); g.strokeStyle = rgb(c[0] * q, c[1] * q, c[2] * q, .3); g.lineWidth = 1.4 + R() * 2.0; g.beginPath(); g.moveTo(x, 512); g.quadraticCurveTo(x + l * .15, 512 - h * .7, x + l, 512 - h); g.stroke(); if (seed && R() < .34) for (let j = 0; j < 12; j++) line(x + l + (R() - .5) * 9, 512 - h + j * 5, x + l + (R() - .5) * 15, 512 - h + j * 5 + 8, 1.7, rgb(168 * q, 142 * q, 102 * q, .5)); }
    g.globalCompositeOperation = 'source-atop'; const gd = g.createLinearGradient(0, 512, 0, 200); gd.addColorStop(0, 'rgba(20,20,10,.45)'); gd.addColorStop(1, 'rgba(12,12,6,0)'); g.fillStyle = gd; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'source-over'; };
  tile(4, grass(190, [[96, 114, 54], [116, 128, 62], [78, 98, 46], [136, 134, 78]], 490, 0)); tile(5, grass(170, [[164, 134, 88], [150, 112, 74], [138, 104, 66], [116, 116, 64], [176, 156, 110]], 500, 1));
  tile(6, () => { for (const [k, hi] of LAY3) for (let f = 0; f < (hi ? 7 : 9); f++) { const a = -1.57 + (R() - .5) * 2.4, L = 280 + R() * 200, au = R() < .55; let x = 256 + (R() - .5) * 80, y = 508, q = a; for (let j = 0; j < 46; j++) { const t = j / 46, nx = x + Math.cos(q) * L / 46, ny = y + Math.sin(q) * L / 46, w = 58 * Math.sin(Math.PI * Math.min(1, t + .12)) * (1 - t * .35); for (const s of [-1, 1]) { const l = k * (.7 + .6 * R()), c = au ? [146, 98, 54] : [88, 110, 50]; line(nx, ny, nx + Math.cos(q + s * 1.15) * w, ny + Math.sin(q + s * 1.15) * w, 4.4 * (1 - t) + 1.1, rgb(c[0] * l, c[1] * l, c[2] * l, .3)); } line(x, y, nx, ny, 2.4 * (1 - t) + .8, rgb(104 * k, 88 * k, 54 * k, .3)); q += (Math.cos(a) > 0 ? 1 : -1) * .026; x = nx; y = ny; } } });
  tile(7, () => { const br = (x, y, a, L, w) => { if (L < 12) return; const nx = x + Math.cos(a) * L, ny = y + Math.sin(a) * L; line(x, y, nx, ny, w, rgb(92, 86, 78, .4)); for (let i = 0; i < 3; i++) br(x + (nx - x) * (.3 + R() * .7), y + (ny - y) * (.3 + R() * .7), a + (R() - .5) * 1.7, L * (.35 + R() * .28), w * .55); }; br(0, 256, 0, 330, 8); br(200, 256, .2, 240, 5); br(120, 256, -.3, 230, 5); });
  const bark = (base, dark, birch) => () => { g.fillStyle = rgb(...base); g.fillRect(0, 0, S, S); for (let i = 0; i < 2600; i++) { const x = R() * S, y = R() * S; g.fillStyle = rgb(...(R() < .5 ? dark : base), .7); if (birch) g.fillRect(x, y, 14 + R() * 46 * (R() < .1 ? 2 : 1), 1.5 + R() * R() * 9); else g.fillRect(x, y, 2 + R() * 7, 10 + R() * 34); } };
  tile(8, bark([88, 78, 70], [48, 42, 38])); tile(9, () => { bark([168, 162, 150], [150, 144, 134], 1)(); for (let i = 0; i < 90; i++) { g.fillStyle = rgb(44, 40, 38, .4); g.fillRect(R() * S, R() * S, 20 + R() * 80, 2 + R() * 9); } });
  tile(10, leaves(760, [[70, 96, 48], [86, 110, 54], [58, 82, 44], [104, 112, 58]], 9));
  tile(11, () => { bark([116, 114, 108], [84, 82, 78])(); for (let i = 0; i < 1500; i++) { g.fillStyle = R() < .3 ? rgb(92, 100, 58, .5) : rgb(130, 128, 122, .6); g.globalAlpha = .35; g.beginPath(); g.arc(R() * S, R() * S, 3 + R() * 17, 0, 7); g.fill(); } g.globalAlpha = 1; });
  tile(12, () => { g.fillStyle = '#cfd1cc'; g.fillRect(0, 0, S, S); g.fillStyle = '#23262a'; g.fillRect(0, 70, S, 90); }); tile(13, () => { g.fillStyle = '#c2371f'; g.fillRect(0, 0, S, S); g.fillStyle = '#d8d8d2'; g.fillRect(0, 60, S, 90); }); tile(14, () => { g.fillStyle = '#8d9293'; g.fillRect(0, 0, S, S); });
  // bleed colour under transparent texels so mips do not go dark at the fringe
  for (let n = 0; n < 8; n++) fix(n); fix(10);
  function fix(n) { const x = (n % 4) * S, y = (n >> 2) * S, im = g.getImageData(x, y, S, S), d = im.data; let r = 0, q = 0, b = 0, w = 0; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; if (a > 100) { r += d[i] * a; q += d[i + 1] * a; b += d[i + 2] * a; w += a; } } r /= w; q /= w; b /= w; avg[n] = [r, q, b]; }
  const im = g.getImageData(0, 0, S * 4, S * 4), d = im.data; for (let n = 0; n < 16; n++) if (avg[n]) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (((n >> 2) * S + y) * S * 4 + (n % 4) * S + x) * 4; if (d[i + 3] < 40) { d[i] = avg[n][0]; d[i + 1] = avg[n][1]; d[i + 2] = avg[n][2]; } }
  return { size: S * 4, data: d };
}
const avg = {};
// tiling noise: R fbm, G grain, B ridges, A cells
// how much water stands under a wheel: the same map the road is painted from, so what looks wet is wet
export function pools() {
  const { size: N, data } = noiseTex(), at = (u, v) => { u = (u - Math.floor(u)) * N - .5; v = (v - Math.floor(v)) * N - .5; const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, q = (a, b) => data[(((b + N) % N) * N + ((a + N) % N)) * 4] / 255; return mix(mix(q(i, j), q(i + 1, j), f), mix(q(i, j + 1), q(i + 1, j + 1), f), g); };
  return (x, z, ad) => ad > 2.4 ? 0 : smooth(.635, .735, at(x * .021, z * .021) * .62 + at(x * .16 + .37, z * .16 + .37) * .30 + Math.exp(-(((ad - .82) / .34) ** 2)) * .15 + .045);
}
export function noiseTex(N = 512) {
  const d = new Uint8Array(N * N * 4), R = rng(3), mk = p => { const t = new Float32Array(p * p).map(() => R()); return (x, y) => { x *= p; y *= p; const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), q = (m, n) => t[((n % p) + p) % p * p + ((m % p) + p) % p]; return mix(mix(q(i, j), q(i + 1, j), a), mix(q(i, j + 1), q(i + 1, j + 1), a), b); }; };
  const o = [4, 8, 16, 32, 64, 128].map(mk), r = [5, 11, 23, 47].map(mk), h = [90, 180].map(mk), P = 40, cx = new Float32Array(P * P).map(() => R()), cy = new Float32Array(P * P).map(() => R());
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N; let f = 0, a = .5; for (const n of o) { f += a * n(u, v); a *= .5; } let g = 0; a = .55; for (const n of r) { g += a * (1 - Math.abs(2 * n(u, v) - 1)); a *= .5; } const gr = R() * .4 + h[0](u, v) * .3 + h[1](u, v) * .3;
    let m = 9; const X = u * P, Y = v * P, i = X | 0, j = Y | 0; for (let q = -1; q < 2; q++) for (let w = -1; w < 2; w++) { const k = ((j + q + P) % P) * P + (i + w + P) % P; m = Math.min(m, Math.hypot(i + w + cx[k] - X, j + q + cy[k] - Y)); }
    const k = (y * N + x) * 4; d[k] = clamp((f - .5) * 1.5 + .5, 0, 1) * 255; d[k + 1] = gr * 255; d[k + 2] = clamp(g, 0, 1) * 255; d[k + 3] = clamp(m, 0, 1) * 255;
  } return { size: N, data: d };
}
