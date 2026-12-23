// SYSTEM 1a - the stage: a closed hill-climb loop, and the ground the tyres touch.
// Units are metres. Car convention: +x right, +y up, forward is -z.
export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, o = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < o; i++) { s += a * vnoise(x, y); n += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; }
  return s / n;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const HALF_W = 2.45;
const CELL = 3, REACH = 90;

export function makeTrack() {
  const M = 8192, pts = [];
  const harm = [[2, 95, .4], [3, 60, 2.1], [5, 52, 1.2], [7, 24, 4.4], [11, 27, .3], [13, 14, 5.0], [17, 9.5, 2.2], [23, 3.6, 1.1]];
  for (let i = 0; i < M; i++) {
    const t = i / M * Math.PI * 2;
    const env = 0.62 + 0.38 * Math.sin(3 * t + 1.0);
    let r = 575;
    for (const [k, a, p] of harm) r += a * Math.sin(k * t + p) * (k > 6 ? env : 1);
    pts.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  const cum = [0];
  for (let i = 0; i < M; i++) { const a = pts[i], b = pts[(i + 1) % M]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = cum[M], N = Math.round(L), ds = L / N;
  const X = new Float64Array(N), Z = new Float64Array(N), Y = new Float64Array(N), TX = new Float64Array(N), TZ = new Float64Array(N), K = new Float64Array(N), B = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) {
    const s = i * ds; while (cum[j + 1] < s) j++;
    const f = (s - cum[j]) / (cum[j + 1] - cum[j]), a = pts[j], b = pts[(j + 1) % M];
    X[i] = a[0] + (b[0] - a[0]) * f; Z[i] = a[1] + (b[1] - a[1]) * f;
    // skewed cosine: about 65% of the lap climbs, then a faster descent; plus crests and dips
    const u = s / L, w = u + 0.115 * Math.sin(2 * Math.PI * u) , P = 2 * Math.PI;
    Y[i] = 46 * (1 - Math.cos(P * w)) + 1.7 * Math.sin(P * 19 * u + 1) + 0.95 * Math.sin(P * 31 * u + 2.2) + 0.4 * Math.sin(P * 53 * u);
  }
  const at = i => ((i % N) + N) % N;
  for (let i = 0; i < N; i++) {
    const a = at(i - 1), b = at(i + 1), dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz);
    TX[i] = dx / l; TZ[i] = dz / l;
  }
  for (let i = 0; i < N; i++) {           // signed curvature, + is a right-hander
    const a = at(i - 4), b = at(i + 4); K[i] = (TX[a] * TZ[b] - TZ[a] * TX[b]) / (8 * ds);
  }
  for (let i = 0; i < N; i++) { let k = 0; for (let j = -14; j <= 14; j++) k += K[at(i + j)]; B[i] = clamp(-k / 29 * 2.6, -.055, .055); }

  // nearest-centreline lookup grid
  let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
  for (let i = 0; i < N; i++) { minX = Math.min(minX, X[i]); maxX = Math.max(maxX, X[i]); minZ = Math.min(minZ, Z[i]); maxZ = Math.max(maxZ, Z[i]); }
  minX -= 320; minZ -= 320; maxX += 320; maxZ += 320;
  const W = Math.ceil((maxX - minX) / CELL), H = Math.ceil((maxZ - minZ) / CELL);
  const near = new Int16Array(W * H).fill(-1), best = new Float32Array(W * H).fill(1e9);
  const R = Math.ceil(REACH / CELL);
  for (let i = 0; i < N; i += 2) {
    const cx = Math.floor((X[i] - minX) / CELL), cz = Math.floor((Z[i] - minZ) / CELL);
    for (let z = Math.max(0, cz - R); z <= Math.min(H - 1, cz + R); z++) for (let x = Math.max(0, cx - R); x <= Math.min(W - 1, cx + R); x++) {
      const dx = minX + (x + .5) * CELL - X[i], dz = minZ + (z + .5) * CELL - Z[i], d = dx * dx + dz * dz, k = z * W + x;
      if (d < best[k]) { best[k] = d; near[k] = i; }
    }
  }
  const out = { s: 0, d: 0, i: 0, f: 0 };
  function project(x, z) {
    const gx = clamp(Math.floor((x - minX) / CELL), 0, W - 1), gz = clamp(Math.floor((z - minZ) / CELL), 0, H - 1);
    let i = near[gz * W + gx];
    if (i < 0) { let b = 1e18; for (let j = 0; j < N; j += 12) { const dx = x - X[j], dz = z - Z[j], q = dx * dx + dz * dz; if (q < b) { b = q; i = j; } } }
    for (let it = 0; it < 8; it++) {
      const a = (x - X[i]) * TX[i] + (z - Z[i]) * TZ[i];
      const st = Math.round(a / ds); if (!st) break; i = at(i + clamp(st, -4, 4));
    }
    let a = (x - X[i]) * TX[i] + (z - Z[i]) * TZ[i]; if (a < 0) { i = at(i - 1); a = (x - X[i]) * TX[i] + (z - Z[i]) * TZ[i]; }
    const f = clamp(a / ds, 0, 1), j = at(i + 1);
    const px = mix(X[i], X[j], f), pz = mix(Z[i], Z[j], f), tx = mix(TX[i], TX[j], f), tz = mix(TZ[i], TZ[j], f);
    out.i = i; out.f = f; out.s = (i + f) * ds; out.d = (x - px) * -tz + (z - pz) * tx;   // + right of travel
    return out;
  }
  const lerpA = (A, s) => { const q = s / ds, i = Math.floor(q), f = q - i; return mix(A[at(i)], A[at(i + 1)], f); };
  const roadY = s => { // C1 cubic, so the suspension never feels sample facets
    const q = s / ds, i = Math.floor(q), f = q - i, a = Y[at(i - 1)], b = Y[at(i)], c = Y[at(i + 1)], d = Y[at(i + 2)];
    return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  };
  const edge = s => HALF_W + (vnoise(s * .09, 3.3) - .5) * .5;
  // large scale verge shape per side: >0 bank, <0 drop
  const verge = (s, side) => { const n = fbm(s * .011 + side * 31.7, side * 7.1, 2); return (n - .42) * 1.15 + side * .10; };
  function ground(x, z, p = project(x, z)) {
    const s = p.s, d = p.d, ad = Math.abs(d), hw = HALF_W, dc = clamp(d, -hw - .6, hw + .6);
    let y = roadY(s) + dc * lerpA(B, s) - dc * dc * .008;
    const lap = s / L * 4096;
    if (ad < hw + 1) {
      const m = 1 - smooth(hw - .3, hw + .6, ad);
      y += m * ((vnoise(x * .55, z * .55) - .5) * .022 + (vnoise(x * 1.9, z * 1.9) - .5) * .008 - .012 * Math.exp(-Math.pow((ad - .85) / .3, 2)));
    }
    const e = ad - hw;
    if (e > 0) {
      const side = d > 0 ? 1 : -1, v = verge(s, side);
      y += -.16 * smooth(.1, 1.1, e) * (1 - smooth(1.4, 3.2, e) * .8);
      const r = Math.max(0, e - 1.3), sat = 14 * (1 - Math.exp(-r / 14));
      y += v * sat + (v > .12 ? .35 * smooth(0, 2.5, r) : 0);
      y += (fbm(x * .06, z * .06, 3) - .5) * 5 * smooth(2, 30, e) + (vnoise(x * .45, z * .45) - .5) * .34 * smooth(.4, 3, e);
      y += (fbm(x * .006 + 5, z * .006, 3) - .42) * 95 * smooth(30, 260, e);
    }
    return y;
  }
  return { N, L, ds, X, Y, Z, TX, TZ, K, B, W, H, minX, minZ, maxX, maxZ, project, ground, roadY, lerpA, at, edge, verge };
}
