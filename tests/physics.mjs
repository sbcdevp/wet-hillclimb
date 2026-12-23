import { makeTrack } from '../src/track.js';
import { makeCar, stepCar, autopilot, CAR } from '../src/physics.js';
const T = makeTrack(); const dt = 1 / 480;
export function flat() { // skidpad / drag strip
  return { ...T, project: (x, z) => ({ s: 0, d: 0, i: 0, f: 0 }), ground: () => 0 };
}
export function measure(P) {
  const m = {}, F = flat(); let c = makeCar(F, P); c.pos = [0, P.cg, 0]; c.q = [0, 0, 0, 1];
  let t = 0; while (c.fwd < 27.78 && t < 20) { stepCar(c, { steer: 0, gas: 1, brake: 0 }, dt); t += dt; } m.t100 = t;
  let z = c.pos[2]; while (c.fwd > .7 && t < 40) { stepCar(c, { steer: 0, gas: 0, brake: 1 }, dt); t += dt; } m.stop = z - c.pos[2];
  c = makeCar(F, P); c.pos = [0, P.cg, 0]; c.q = [0, 0, 0, 1]; c.vel = [0, 0, -22]; c.wheels.forEach(w => w.om = 22 / P.wheelR);
  let g = 0, n = 0, roll = 0, mb = 0; for (t = 0; t < 5; t += dt) { stepCar(c, { steer: 1, gas: c.fwd < 20 ? .6 : 0, brake: 0 }, dt); if (t > 1.5) { g += Math.abs(c.accF[0]); n++; roll += Math.asin(2 * (c.q[0] * c.q[1] + c.q[2] * c.q[3])) * 57.3; mb = Math.max(mb, Math.abs(Math.atan2(c.vel[0] * 0 + 0, 1))); } }
  m.latG = g / n / 9.81; m.roll = roll / n;
  c = makeCar(T, P); let off = 0, bad = 0; const gears = [0, 0, 0, 0, 0, 0, 0]; let maxV = 0, avg = 0, k = 0, last = c.s, dist = 0, air = 0, maxComp = 0; t = 0;
  while (dist < T.L && t < 260) { stepCar(c, autopilot(c), dt); t += dt; k++; let d = c.s - last; if (d < -T.L / 2) d += T.L; if (d > T.L / 2) d -= T.L; dist += d; last = c.s; gears[c.gear]++; off = Math.max(off, Math.abs(c.d)); if (Math.abs(c.d) > 2.4) bad++; maxV = Math.max(maxV, c.fwd); if (c.wheels.every(w => !w.contact)) air++; maxComp = Math.max(maxComp, ...c.wheels.map(w => w.comp)); if (!isFinite(c.pos[0])) return { nan: true }; }
  m.lap = t; m.off = off; m.offPct = bad / k * 100; m.top = maxV * 3.6; m.avg = dist / t * 3.6; m.gears = gears.map(g => Math.round(g / k * 100)).join(','); m.g345 = (gears[3] + gears[4] + gears[5]) / k; m.air = air * dt; m.maxComp = maxComp;
  return m;
}
// Targets read from the footage (gears 3-5 in use) and from real group-N rally cars in the wet.
export const score = m => m.nan ? -1e9 : -(((m.t100 - 5.2) / .6) ** 2 + ((m.stop - 46) / 4) ** 2 + ((m.latG - .93) / .06) ** 2 + ((Math.abs(m.roll) - 2.6) / .7) ** 2 + ((m.g345 - .93) / .08) ** 2 + (m.offPct * .5) ** 2 + (m.air * 2) ** 2 + ((m.maxComp - .11) / .03) ** 2 + ((m.avg - 92) / 8) ** 2);
if (process.argv[1].endsWith('physics.mjs')) {
  let ks = 0; for (const k of T.K) ks = Math.max(ks, Math.abs(k)); console.log('track', T.L.toFixed(0), 'm, min radius', (1 / ks).toFixed(1), 'climb', (Math.max(...T.Y) - Math.min(...T.Y)).toFixed(0));
  let P = { ...CAR }, m = measure(P), s = score(m); console.log('base', s.toFixed(2), m);
  if (process.argv[2] === 'climb') {
    const knobs = ['k', 'c', 'arbF', 'arbR', 'torque', 'final', 'brake', 'mu', 'aPeak']; let step = .12;
    for (let i = 0; i < +process.argv[3]; i++) { const Q = { ...P }; for (const n of knobs) if (Math.random() < .35) Q[n] *= 1 + (Math.random() * 2 - 1) * step; const m2 = measure(Q), s2 = score(m2); if (s2 > s) { P = Q; s = s2; m = m2; console.log('iter', i, s.toFixed(3)); } else step = Math.max(.02, step * .985); }
    console.log(m, Object.fromEntries(knobs.map(k => [k, +P[k].toPrecision(4)])));
  }
}
