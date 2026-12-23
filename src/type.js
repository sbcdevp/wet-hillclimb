// THE LETTERS - an alphabet drawn for this game. Every sign is a strip of road: one width, hairpin turns, a thin gap where one piece meets the next.
// Strips are outlined exactly, turned into a multi-channel distance field, and the alpha channel keeps how far along the road each spot lies, so a letter can be driven.
export const CAP = 10;
const RND = 2.25;
const CUTS = [{ w: 2.6, g: .52 }, { w: 1.62, g: .46 }, { w: 2.08, g: .46 }]; // heavy for display, regular for words, medium for times that must be read at a glance

// paths: [x, y, radius]; ends are cut square, 'h' level with the ground, 's' on the slope
function signs(w, g) {
  const h = w / 2, T = 10 - h, B = h, M = 5, L = h, hp = (T - M) / 2, G = {}, r = RND, big = w > 2;
  const add = (c, W, ...parts) => { G[c] = { W, parts }; }, p = (pts, a = '', b = '') => ({ pts, a, b }), loop = pts => ({ pts, closed: true }), poly = (...pts) => ({ poly: pts });
  const R = 7 - h, C = 3.5, hi = Math.max(M + h + g, 6.5), lo = 10 - hi, in0 = L + h + g, low = M - h - g, bowl = [[L, 0], [L, T, 0], [R, T, hp], [R, M, hp], [in0, M]];
  add('A', 7, p([[L, 0], [L, T, r], [R, T, r], [R, 0]]), p([[in0 - g * .3, 3.6], [R - h - g * .7, 3.6]]));
  add('B', 7, p(bowl), p([[R, low], [R, B, hp], [in0, B]]));
  add('C', 7, p([[R, hi], [R, T, r], [L, T, r], [L, B, r], [R, B, r], [R, lo]]));
  add('D', 7, p([[L, 0], [L, T, 0], [R, T, r], [R, B, r], [in0, B]]));
  add('E', 6.6, p([[6.6, T], [L, T, 0], [L, B, 0], [6.6, B]], 's', 's'), p([[in0, M], [6, M]], '', 's'));
  add('F', 6.4, p([[6.4, T], [L, T, 0], [L, 0]], 's'), p([[in0, M - .3], [5.8, M - .3]], '', 's'));
  add('G', 7, p([[R, hi], [R, T, r], [L, T, r], [L, B, r], [R, B, r], [R, M, 0], [Math.max(in0, C - .1), M]]));
  add('H', 7, p([[L, 0], [L, 10]]), p([[in0 - g * .3, M], [R - h - g * .7, M]]), p([[R, 10], [R, 0]]));
  add('I', w, p([[L, 0], [L, 10]]));
  add('J', 6.6, p([[L, 3.7], [L, B, r], [6.6 - h, B, r], [6.6 - h, 10]]));
  { const x = L + w + g, X = 7.7 - h; add('K', 7.7, p([[L, 0], [L, 10]]), p([[X, 10], [x, M + .9], [x, M - .9], [X, 0]], 'h', 'h')); }
  add('L', 6.1, p([[L, 10], [L, B, 0], [6.1, B]], '', 's'));
  { const W = big ? 10.2 : 8.8; add('M', W, p([[L, 0], [L, T, 0], [W - h, T, r], [W - h, 0]]), p([[W / 2, T - h - g], [W / 2, 2.4]])); add('W', W, p([[L, 10], [L, B, r], [W - h, B, 0], [W - h, 10]]), p([[W / 2, 7.6], [W / 2, B + h + g]])); }
  add('N', 7, p([[L, 0], [L, T, 0], [R, T, r], [R, 0]]));
  add('O', 7, loop([[L, B, r], [L, T, r], [R, T, r], [R, B, r]]));
  add('P', 7, p(bowl));
  add('Q', 7, loop([[L, B, r], [L, T, r], [R, T, r], [R, B, r]]), p([[C + .8, -g], [C + .8, -g - 1.7]]));
  add('R', 7, p(bowl), p([[Math.max(C + .35, in0 + h * 1.12), low], [R + .1, 0]], 'h', 'h'));
  const snake = [[6.9, T], [L, T, hp], [L, M, hp], [R, M, hp], [R, B, hp], [0, B]]; add('S', 7, p(snake, 's', 's'));
  add('T', 7, p([[0, T], [7, T]], 's', 's'), p([[C, T - h - g], [C, 0]]));
  add('U', 7, p([[L, 10], [L, B, r], [R, B, r], [R, 10]]));
  { const q = .2, y = q + h - q / Math.sin(Math.atan((3.6 - L) / 10)); add('V', 7.4, p([[L + .1, 10], [3.7, y, q], [7.3 - h, 10]], 'h', 'h')); }
  add('X', 7.6, p([[L, 10], [3.8 - h - g / 2, M + .8], [3.8 - h - g / 2, M - .8], [L, 0]], 'h', 'h'), p([[7.6 - L, 10], [3.8 + h + g / 2, M + .8], [3.8 + h + g / 2, M - .8], [7.6 - L, 0]], 'h', 'h'));
  add('Y', 7, p([[L, 10], [L, M, r], [R, M, r], [R, 10]]), p([[C, low], [C, 0]]));
  add('Z', 7, p([[.1, T], [R, T, 0], [R, M, hp], [L, M, hp], [L, B, 0], [7, B]], 's', 's'));
  add('0', 7, loop([[L, B, r], [L, T, r], [R, T, r], [R, B, r]]));
  { const x = 4.6 - h * .3; add('1', 7, p([[Math.min(1.3, x - h - .9), T], [x, T, 0], [x, 0]], 's')); }
  add('2', 7, p([[.1, T], [R, T, hp], [R, M, hp], [L, M, hp], [L, B, 0], [7, B]], 's', 's'));
  add('3', 7, { waist: [p([[.1, T], [R, T, hp], [R, M, hp], [1.6, M]], 's', 's'), p([[1.6, M], [R, M, hp], [R, B, hp], [.1, B]], 's', 's')] });
  add('4', 7, p([[L, 10], [L, 3.2, 0], [R - h - g, 3.2]]), p([[R, 10], [R, 0]]));
  add('5', 7, p([[6.8, T], [L, T, 0], [L, M, 0], [R, M, hp], [R, B, hp], [0, B]], 's', 's'));
  const six = [[6.6, T], [L, T, r], [L, B, r], [R, B, hp], [R, M, hp], [in0, M]]; add('6', 7, p(six, 's')); add('9', 7, p(six.map(([x, y, q]) => [7 - x, 10 - y, q]), 's'));
  add('7', 7, p([[0, T], [R, T, 0], [R, 6.9, 0], [2.6, 0]], 's', 'h'));
  add('8', 7, { waist: [loop([[L, M, hp], [L, T, hp], [R, T, hp], [R, M, hp]]), loop([[R, M, hp], [R, B, hp], [L, B, hp], [L, M, hp]])] });
  add('.', w, p([[0, h], [w, h]])); add(',', w, p([[h + .2, w], [h - .4, -1.5]], 'h', 'h')); add(':', w, p([[0, 2.4], [w, 2.4]]), p([[0, 7.6], [w, 7.6]]));
  const q = Math.min(w, 1.9) / 2; add('−', 5.2, poly([0, 5 - q], [5.2, 5 - q], [5.2, 5 + q], [0, 5 + q])); add('+', 5.6, poly([0, 5 - q], [2.8 - q, 5 - q], [2.8 - q, 2.2], [2.8 + q, 2.2], [2.8 + q, 5 - q], [5.6, 5 - q], [5.6, 5 + q], [2.8 + q, 5 + q], [2.8 + q, 7.8], [2.8 - q, 7.8], [2.8 - q, 5 + q], [0, 5 + q]));
  add('/', 6, p([[1.2, 0], [4.8, 10]], 'h', 'h'));
  // arrows: a wedge and its road
  const turn = (k, [x, y]) => { for (let i = 0; i < k; i++) [x, y] = [5 - (y - 5) - 0, 5 + (x - 5)]; return [x, y]; };
  ['↑', '←', '↓', '→'].forEach((c, k) => add(c, 10, poly(...[[.6, 4.9], [9.4, 4.9], [5, 9.9]].map(v => turn(k, v))), poly(...[[5 - h, .6], [5 + h, .6], [5 + h, 4.9 - g], [5 - h, 4.9 - g]].map(v => turn(k, v)))));
  return G;
}

const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), dirOf = (a, b) => { const l = len(a, b); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const area = P => P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
// one side of a strip (off = 0 gives its centre line). Points carry a third value: 1 where the outline has a real corner
function side(pt, off) {
  const P = pt.pts, n = P.length, cl = !!pt.closed, at = i => P[(i + n) % n], D = []; for (let i = 0; i < (cl ? n : n - 1); i++) D.push(dirOf(P[i], at(i + 1)));
  const tl = P.map((p, i) => { if (!p[2] || (!cl && (i === 0 || i === n - 1))) return 0; const a = D[(i - 1 + D.length) % D.length], b = D[i]; return p[2] * Math.tan(Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) / 2); });
  const fit = tl.map(() => 1); for (let i = 0; i < D.length; i++) { const j = (i + 1) % n, l = len(P[i], P[j]), s = tl[i] + tl[j]; if (s > l) { fit[i] = Math.min(fit[i], l / s); fit[j] = Math.min(fit[j], l / s); } }
  const out = [], cap = (i, d, kind, sg) => { const q = P[i], nx = -d[1] * off, ny = d[0] * off; if (!off || !kind) return [q[0] + nx, q[1] + ny, 1]; const e = kind === 'h' ? [1, 0] : [.30, 1], x = d[0] * e[1] - d[1] * e[0], k = -(nx * e[1] - ny * e[0]) / x; return [q[0] + nx + d[0] * k, q[1] + ny + d[1] * k, 1]; };
  for (let i = 0; i < n; i++) {
    if (!cl && i === 0) { out.push(cap(0, D[0], pt.a)); continue; } if (!cl && i === n - 1) { out.push(cap(n - 1, D[n - 2], pt.b)); continue; }
    const a = D[(i - 1 + D.length) % D.length], b = D[i], c = a[0] * b[1] - a[1] * b[0], k = 1 + a[0] * b[0] + a[1] * b[1], v = [P[i][0] + (-a[1] - b[1]) / k * off, P[i][1] + (a[0] + b[0]) / k * off], r0 = P[i][2] * fit[i], r = P[i][2] ? Math.max(0, r0 - off * Math.sign(c)) : 0;
    if (r < 1e-6) { out.push([...v, 1]); continue; }
    const th = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))), t = r * Math.tan(th / 2), s = Math.sign(c), o = [v[0] - a[0] * t - a[1] * r * s, v[1] - a[1] * t + a[0] * r * s], st = Math.max(4, Math.ceil(th * 11)); for (let j = 0; j <= st; j++) { const f = th * j / st * s, x = a[1] * r * s, y = -a[0] * r * s; out.push([o[0] + x * Math.cos(f) - y * Math.sin(f), o[1] + x * Math.sin(f) + y * Math.cos(f), 0]); }
  }
  return out.filter((q, i) => i === 0 || len(q, out[i - 1]) > 1e-5);
}
// the part of a contour above (or below) the middle, from crossing to crossing
function half(c, up) { const n = c.length, inn = q => up ? q[1] > 5 : q[1] < 5, s = c.findIndex((q, i) => inn(q) && !inn(c[(i + n - 1) % n])), x = (a, b) => [a[0] + (b[0] - a[0]) * (5 - a[1]) / (b[1] - a[1]), 5, 1], R = [x(c[(s + n - 1) % n], c[s])]; let i = s; for (; inn(c[i % n]); i++) R.push(c[i % n]); R.push(x(c[i - 1 < n ? i - 1 : (i - 1) % n], c[i % n])); return R; }
export function outline(sign, w) {
  const shapes = [], roads = [];
  for (const pt of sign.parts) {
    if (pt.waist) { const two = pt.waist.map((q, k) => { const a = side(q, w / 2), b = side(q, -w / 2); let o = a; if (q.closed) { const big = Math.abs(area(a)) > Math.abs(area(b)); o = big ? a : b; const i = big ? b : a; shapes.push(area(i) > 0 ? i.reverse() : i); } else o = [...a, ...b.reverse()]; const mid = side(q, 0); if (q.closed) mid.push(mid[0]); roads.push(mid); return half(area(o) < 0 ? o.reverse() : o, k === 0); }); shapes.push([...two[0], ...two[1].slice(1, -1)]); continue; }
    if (pt.poly) { const c = pt.poly.map(q => [...q, 1]); shapes.push(area(c) < 0 ? c.reverse() : c); const ys = pt.poly.map(q => q[1]), xs = pt.poly.map(q => q[0]), m = (Math.min(...ys) + Math.max(...ys)) / 2; roads.push([[Math.min(...xs), m], [Math.max(...xs), m]]); continue; }
    const a = side(pt, w / 2), b = side(pt, -w / 2), mid = side(pt, 0); if (pt.closed) { const [o, i] = Math.abs(area(a)) > Math.abs(area(b)) ? [a, b] : [b, a]; shapes.push(area(o) < 0 ? o.reverse() : o, area(i) > 0 ? i.reverse() : i); mid.push(mid[0]); } else { const c = [...a, ...b.reverse()]; shapes.push(area(c) < 0 ? c.reverse() : c); } roads.push(mid);
  }
  return { shapes, roads };
}
// smooth runs between corners, each written to two of the three channels, neighbours never to the same two
function runs(shapes) {
  const E = []; for (const c of shapes) {
    const n = c.length, k = c.findIndex(q => q[2]); if (k < 0) { E.push({ ch: 7, p: [...c, c[0]], ring: true }); continue; }
    const own = []; let cur = [c[k]]; for (let i = 1; i <= n; i++) { const q = c[(k + i) % n]; cur.push(q); if (q[2]) { own.push(cur); cur = [q]; } } own.forEach((p, i) => E.push({ ch: [3, 6, 5][i === own.length - 1 && own.length % 3 === 1 ? 1 : i % 3], p }));
  }
  return E.map(e => ({ ...e, s: e.p.slice(1).map((b, i) => { const a = e.p[i], d = dirOf(a, b); return [a[0], a[1], d[0], d[1], len(a, b)]; }) }));
}
const PX = 5.6, PAD = 6, RANGE = 8; // texels per unit, border, width of the ramp
export function drawSign(sign, w) {
  const { shapes, roads } = outline(sign, w), E = runs(shapes), all = shapes.flat(), x0 = Math.min(...all.map(q => q[0])), y0 = Math.min(...all.map(q => q[1])), x1 = Math.max(...all.map(q => q[0])), y1 = Math.max(...all.map(q => q[1])), W = Math.ceil((x1 - x0) * PX) + PAD * 2, H = Math.ceil((y1 - y0) * PX) + PAD * 2, px = new Uint8Array(W * H * 4);
  const rs = roads.flatMap(r => r.slice(1).map((b, i) => [r[i][0], r[i][1], ...dirOf(r[i], b), len(r[i], b), i === 0, i === r.length - 2])); let total = 0; for (const q of rs) { q[7] = total; total += q[4]; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const X = x0 + (i + .5 - PAD) / PX, Y = y1 - (j + .5 - PAD) / PX, best = [1e9, 1e9, 1e9], orth = [0, 0, 0], val = [0, 0, 0]; let tb = 1e9, to = 0, tv = 0;
    for (const e of E) {
      let d = 1e9, o = 0, sg = 1, k = 0, kt = 0; const s = e.s; for (let m = 0; m < s.length; m++) { const q = s[m], ax = X - q[0], ay = Y - q[1], t = ax * q[2] + ay * q[3], u = t < 0 ? 0 : t > q[4] ? q[4] : t, dx = ax - q[2] * u, dy = ay - q[3] * u, dd = Math.sqrt(dx * dx + dy * dy), cr = q[2] * ay - q[3] * ax, oo = dd > 1e-9 ? Math.abs(cr) / dd : 1; if (dd < d - 1e-7 || (dd < d + 1e-7 && oo > o)) { d = dd; o = oo; sg = cr >= 0 ? 1 : -1; k = m; kt = t; } }
      let pv = sg * d; if (!e.ring) { const q = s[k]; if ((k === 0 && kt < 0) || (k === s.length - 1 && kt > q[4])) { const cr = q[2] * (Y - q[1]) - q[3] * (X - q[0]); if (Math.abs(cr) <= d) pv = cr; } }
      if (d < tb - 1e-7 || (d < tb + 1e-7 && o > to)) { tb = d; to = o; tv = sg * d; } for (let c = 0; c < 3; c++) if (e.ch >> c & 1 && (d < best[c] - 1e-7 || (d < best[c] + 1e-7 && o > orth[c]))) { best[c] = d; orth[c] = o; val[c] = pv; }
    }
    const [a, b, c] = val, med = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c)); if ((med > 0) !== (tv > 0)) val.fill(tv);
    let rd = 1e9, prog = 0; for (const q of rs) { const ax = X - q[0], ay = Y - q[1], t = ax * q[2] + ay * q[3], u = Math.max(0, Math.min(q[4], t)), dd = Math.hypot(ax - q[2] * u, ay - q[3] * u) + (q[5] && t < 0 ? -3 * t : 0) + (q[6] && t > q[4] ? 3 * (t - q[4]) : 0); if (dd < rd) { rd = dd; prog = (q[7] + u) / total; } }
    const o = (j * W + i) * 4; for (let c = 0; c < 3; c++) px[o + c] = Math.max(0, Math.min(255, Math.round((val[c] * PX / RANGE + .5) * 255))); px[o + 3] = Math.round(prog * 255);
  }
  return { W, H, px, x: x0 - PAD / PX, y: y1 + PAD / PX, adv: sign.W };
}
// pairs that need pulling together or apart, in units
const KERN = { LT: -.9, LY: -.7, TA: -.35, AT: -.35, PA: -.4, FA: -.3, RT: -.1, LV: -.7, AV: -.3, VA: -.3, '/1': -.3, '7.': -.6 };
export const kern = (a, b) => KERN[a + b] || 0;
export function makeType() {
  const size = 1024, data = new Uint8Array(size * size * 4), cuts = []; let x = 0, y = 0, row = 0; const start = performance.now();
  for (const { w, g } of CUTS) { const S = signs(w, g), F = {}; for (const c in S) { const d = drawSign(S[c], w); if (x + d.W > size) { x = 0; y += row + 1; row = 0; } if (y + d.H > size) throw new Error('type sheet is full'); for (let j = 0; j < d.H; j++) data.set(d.px.subarray(j * d.W * 4, (j + 1) * d.W * 4), ((y + j) * size + x) * 4); F[c] = { u: x, v: y, W: d.W, H: d.H, x: d.x, y: d.y, w: d.W / PX, h: d.H / PX, adv: d.adv }; x += d.W + 1; row = Math.max(row, d.H); } cuts.push(F); }
  return { size, data, cuts, height: y + row, range: RANGE, px: PX, ms: performance.now() - start };
}
export const _test = { signs, CUTS };
