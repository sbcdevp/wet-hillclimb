// the recorded car: a plain body shell, seen only as a pale outline
import { mix, smooth } from './track.js';
import { norm, sub, cross3 } from './anim.js';
// z, sill half width, sill y, belt half width, belt y, roof half width, roof y
const ST = [[-1.95, .60, -.22, .62, .02, .54, .07], [-1.80, .75, -.28, .75, .13, .66, .19], [-1.45, .80, -.28, .79, .26, .70, .31], [-.86, .80, -.28, .79, .36, .69, .41], [-.42, .80, -.28, .78, .41, .55, .98], [.50, .80, -.28, .78, .42, .55, 1.0], [1.15, .80, -.28, .78, .42, .53, .93], [1.62, .79, -.26, .76, .40, .62, .50], [1.85, .73, -.20, .70, .30, .58, .37]];
export function ghostMesh(P) {
  const v = [], idx = [], at = z => { let k = 0; while (k < ST.length - 2 && ST[k + 1][0] < z) k++; const a = ST[k], b = ST[k + 1], t = (z - a[0]) / (b[0] - a[0]), u = mix(t, smooth(0, 1, t), .6); return a.map((x, j) => mix(x, b[j], u)); };
  const ring = z => { const [, w0, y0, w1, y1, w2, y2] = at(z); let p = [[w0 - .10, y0 - .02], [w0, y0 + .04], [w1 + .015, mix(y0, y1, .6)], [w1, y1], [w2, y2 - .05], [w2 - .12, y2]]; p = [...p, ...p.map(([x, y]) => [-x, y]).reverse()]; for (let r = 0; r < 2; r++) p = p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return [[a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]]; }); return p; };
  const grid = (n, m, f, flip) => { const b = v.length / 6, G = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) G.push(f(i, j)); const g = (i, j) => G[Math.min(n, Math.max(0, i)) * (m + 1) + (j + m) % m]; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { let N = norm(cross3(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1)))); if (flip) N = N.map(x => -x); v.push(...G[i * (m + 1) + j], ...N); } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = b + i * (m + 1) + j, c = a + m + 1; idx.push(a, a + 1, c + 1, a, c + 1, c); } };
  const NZ = 56, R = Array.from({ length: NZ + 1 }, (_, i) => { const z = -1.95 + 3.8 * i / NZ; return ring(z).map(([x, y]) => [x, y, z]); }), M = R[0].length;
  grid(NZ, M, (i, j) => R[i][j % M]);
  for (const [r, z, s] of [[R[0], -2.0, -1], [R[NZ], 1.90, 1]]) { const c = r.reduce((a, p) => [a[0] + p[0] / M, a[1] + p[1] / M, 0], [0, 0, 0]); grid(3, M, (i, j) => { const p = r[j % M], k = 1 - i / 3; return [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k, mix(z, p[2], k * k)]; }, s < 0); }
  for (const [x, z] of [[-1, -P.a], [1, -P.a], [-1, P.b], [1, P.b]]) { const y = P.wheelR - P.cg, prof = [[.60, .02], [.60, .27], [.63, .31], [.80, .31], [.83, .27], [.83, .02]]; grid(5, 28, (i, j) => { const a = j / 28 * 6.28318, [w, r] = prof[i]; return [x * w, y + Math.cos(a) * r, z + Math.sin(a) * r]; }, x > 0); }
  grid(4, 24, (i, j) => { const a = j / 24 * 6.28318; return [-.62 + .31 * i, 1.02 + Math.sin(a) * .018, 1.45 + Math.cos(a) * .15]; });
  return { v, i: idx };
}
