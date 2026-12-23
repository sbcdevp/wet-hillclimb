// SYSTEM 3d - water on the windscreen: every bead is simulated, blown by airflow, merged, and swept by the blade.
import { rng, clamp, mix, smooth } from './track.js';
import { GLASS } from './cockpit.js';
import { WIPE, LAY } from './anim.js';
export const MAXD = 9000;
export function makeWater() {
  const R = rng(99), W = GLASS.w, H = GLASS.h, X = new Float32Array(MAXD), Y = new Float32Array(MAXD), S = new Float32Array(MAXD), VX = new Float32Array(MAXD), VY = new Float32Array(MAXD), TR = new Float32Array(MAXD), SEED = new Float32Array(MAXD); let n = 0, spawn = 0, prev = WIPE.a0, load = 0;
  const data = new Float32Array((MAXD + 450) * 8), px = LAY.pivot[0], cell = .012, gw = Math.ceil(2 * W / cell) + 2, gh = Math.ceil(H / cell) + 2, head = new Int32Array(gw * gh), next = new Int32Array(MAXD);
  const add = (x, y, r) => { if (n >= MAXD) { const k = R() * n | 0; X[k] = X[n - 1]; Y[k] = Y[n - 1]; S[k] = S[n - 1]; VX[k] = VX[n - 1]; VY[k] = VY[n - 1]; TR[k] = TR[n - 1]; SEED[k] = SEED[n - 1]; HELD[k] = HELD[n - 1]; RAD[k] = RAD[n - 1]; n--; } X[n] = x; Y[n] = y; S[n] = r; VX[n] = VY[n] = 0; TR[n] = 0; SEED[n] = R(); HELD[n] = 0; n++; };
  const kill = k => { n--; X[k] = X[n]; Y[k] = Y[n]; S[k] = S[n]; VX[k] = VX[n]; VY[k] = VY[n]; TR[k] = TR[n]; SEED[k] = SEED[n]; HELD[k] = HELD[n]; RAD[k] = RAD[n]; };
  const where = () => { for (let i = 0; i < 4; i++) { const y = R() * H; if (R() < .45 + .55 * smooth(.10, .50, y)) return y; } return H * (.5 + .5 * R()); };
  const size = () => { const q = R(); return .0007 + .0014 * q * q + (R() < .07 ? .0022 * R() : 0); };
  const HELD = new Uint8Array(MAXD), RAD = new Float32Array(MAXD); let held = 0, bow = 0;
  for (let i = 0; i < 3200; i++) add((R() * 2 - 1) * W, where(), size() + .0012 * R() * R());
  // dirt on the glass: it dries where it lands, the blade drags most of it off in streaks, the rain slowly takes the rest
  const M = []; let smear = 0; const mud = (k, side, big = 1) => { for (let i = 0; i < k; i++) { if (M.length > 420) M.shift(); M.push([clamp(side * .3 + (R() - .5) * 1.1, -W, W), H * (R() ** 1.4), (.0016 + .0075 * R() ** 4) * big, R()]); } }, burst = (k, side) => { for (let i = 0; i < k; i++) add(clamp(side * .28 + (R() - .5) * .9, -W, W), H * R() ** 1.2, .0012 + .0032 * R() * R()); };
  const step = (dt, speed, wiper, ax) => {
    spawn += dt * (800 + speed * 34); while (spawn > 1) { spawn--; add((R() * 2 - 1) * W, where(), size()); }
    const dir = wiper >= prev ? 1 : -1, lo = Math.min(wiper, prev) - .012, hi = Math.max(wiper, prev) + .012, wind = smooth(6, 34, speed) * .55, turn = dir !== step.dir && step.dir !== undefined, om = (wiper - prev) / Math.max(dt, 1e-4); held = 0;
    for (let k = n - 1; k >= 0; k--) {
      const dx = X[k] - px, dy = Y[k], r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      if (HELD[k]) { // riding the front of the blade: shoved round with it, thrown outward, leaking past the rubber or let go when it turns back
        if (turn) { HELD[k] = 0; VX[k] = -dy * om * .5; VY[k] = dx * om * .5; X[k] += (R() - .5) * .010; Y[k] += (R() - .5) * .010; continue; }
        const q = RAD[k] += dt * (.05 + Math.abs(om) * .055) * (.4 + SEED[k]); if (q > WIPE.r1) { HELD[k] = 0; VX[k] = -dy * om * .55 + dx * .5; VY[k] = dx * om * .55 + dy * .4; continue; }
        const g = wiper + dir * (.010 + S[k] * (.8 + 3.4 * SEED[k])) / q; X[k] = px + Math.cos(g) * q; Y[k] = Math.sin(g) * q; VX[k] = -dy * om; VY[k] = dx * om; held++;
        if (R() < dt * 1.1) { const b = wiper - dir * .010 / q; add(px + Math.cos(b) * q, Math.sin(b) * q, .0005 + R() * .0007); } continue; }
      if (r > WIPE.r0 && r < WIPE.r1 && a > lo && a < hi) { load += S[k] * S[k]; if (held < 420 && S[k] > .0006 && R() < .6) { HELD[k] = 1; RAD[k] = r; S[k] = Math.min(.0040, S[k] * 1.1); held++; } else kill(k); continue; }
      if (S[k] < .0032) S[k] += dt * .00055 * SEED[k] * SEED[k]; const m = S[k]; if (m > .0027) { // heavy enough to break free: airflow lifts it up and outward, gravity pulls it down
        const f = (m - .0025) * 480, tx = (wind * (X[k] * .9) + ax * -.012) * f + (R() - .5) * .10 * f, ty = (wind * (.55 + Y[k] * .5) - .10) * f; VX[k] += (tx - VX[k]) * dt * 9; VY[k] += (ty - VY[k]) * dt * 9; X[k] += VX[k] * dt; Y[k] += VY[k] * dt; TR[k] += Math.hypot(VX[k], VY[k]) * dt;
        if (TR[k] > .0065) { TR[k] = 0; add(X[k] - VX[k] * .012, Y[k] - VY[k] * .012, .0007 + R() * .0009); S[k] *= .987; } }
      if (Math.abs(X[k]) > W + .01 || Y[k] < -.01 || Y[k] > H + .01) kill(k);
    }
    { const lo2 = lo, hi2 = hi; for (let i = M.length - 1; i >= 0; i--) { const m = M[i], dx = m[0] - px, dy = m[1], r = Math.hypot(dx, dy), a = Math.atan2(dy, dx); m[2] -= dt * .00006; if (r > WIPE.r0 && r < WIPE.r1 && a > lo2 && a < hi2) { smear = Math.min(1, smear + m[2] * 6); if (R() < .8) m[2] = 0; else m[2] *= .6; } if (m[2] < .0007) M.splice(i, 1); } smear *= Math.exp(-dt * .55); }
    // what the blade has gathered is left as a ragged ridge where it turns, and that ridge then runs
    if (turn) { const a = wiper + step.dir * .02, c = Math.min(170, 40 + load * 120000); for (let i = 0; i < c; i++) { const r = mix(.17, .57, R()), b = a + step.dir * R() * R() * .05; add(px + Math.cos(b) * r, Math.sin(b) * r, .0010 + R() * R() * .0030); } load = 0; } step.dir = dir; prev = wiper; bow += (clamp(load * 1500, 0, 1) - bow) * Math.min(1, dt * 12);
    head.fill(-1); for (let k = 0; k < n; k++) { const c = clamp((Y[k] / cell) | 0, 0, gh - 1) * gw + clamp(((X[k] + W) / cell) | 0, 0, gw - 1); next[k] = head[c]; head[c] = k; }
    for (let k = n - 1; k >= 0; k--) if (S[k] > .0022 && !HELD[k]) { const cx = ((X[k] + W) / cell) | 0, cy = (Y[k] / cell) | 0; for (let j = Math.max(0, cy - 1); j <= Math.min(gh - 1, cy + 1); j++) for (let i = Math.max(0, cx - 1); i <= Math.min(gw - 1, cx + 1); i++) for (let q = head[j * gw + i]; q >= 0; q = next[q]) if (q !== k && S[q] > 0 && S[q] <= S[k] && Math.hypot(X[q] - X[k], Y[q] - Y[k]) < S[q] + S[k]) { S[k] = Math.min(.0062, Math.cbrt(S[k] ** 3 + S[q] ** 3)); S[q] = 0; } }
    for (let k = n - 1; k >= 0; k--) if (S[k] <= 0) kill(k);
    for (let k = 0; k < n; k++) { const v = Math.hypot(VX[k], VY[k]), st = HELD[k] ? 1.25 : clamp(1 + v * 13, 1, 3.4), o = k * 8; data[o] = X[k]; data[o + 1] = Y[k]; data[o + 2] = S[k] * st * 1.1; data[o + 3] = S[k] * (.80 + .45 * SEED[k]) / Math.sqrt(st); data[o + 4] = v > .004 ? VX[k] / v : 1; data[o + 5] = v > .004 ? VY[k] / v : 0; data[o + 6] = SEED[k]; data[o + 7] = 1; }
  };
  const all = () => { const k = M.length; M.forEach((m, i) => { const o = (n + i) * 8; data[o] = m[0]; data[o + 1] = m[1]; data[o + 2] = m[2]; data[o + 3] = m[2] * (.6 + .4 * m[3]); data[o + 4] = Math.cos(m[3] * 6.28); data[o + 5] = Math.sin(m[3] * 6.28); data[o + 6] = 10 + m[3]; data[o + 7] = 1; }); return n + k; };
  return { step, data, mud, burst, all, clean() { M.length = 0; smear = 0; }, get smear() { return smear; }, get n() { return n; }, get bow() { return bow; }, get held() { return held; }, X, Y, HELD };
}
