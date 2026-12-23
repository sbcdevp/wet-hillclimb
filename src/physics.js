// SYSTEM 1b - vehicle dynamics. 6-DOF body, four sprung wheels, combined-slip tyres, driveline.
import { clamp, mix, smooth, HALF_W } from './track.js';

export const CAR = {
  mass: 1080, ix: 1450, iy: 1650, iz: 480, cg: .46, a: 1.18, b: 1.27, half: .74, wheelR: .31, wheelI: 1.15,
  k: 29310, c: 3606, rebound: 1.35, arbF: 7896, arbR: 8633, travel: .20, sag: .075,
  mu: .9587, muGrass: .52, kPeak: .11, aPeak: .0957, tail: .16,
  torque: 235.6, final: 3.976, gears: [3.05, 2.2, 1.68, 1.36, 1.13, .96], rev: -3.1, idle: 1100, red: 7600,
  splitF: .42, brake: 5032, brakeF: .6, cdA: .78, steerRatio: 12.5, engI: .13,
};
export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const qrot = (q, v) => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
export const qinv = q => [-q[0], -q[1], -q[2], q[3]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function makeCar(track, P = CAR) {
  const c = {
    P, track, pos: v3(), q: [0, 0, 0, 1], vel: v3(), w: v3(), gear: 1, rpm: P.idle, throttle: 0, brake: 0, steer: 0, steerIn: 0,
    shiftT: 0, shiftDir: 0, sinceShift: 9, sinceDown: 9, speed: 0, fwd: 0, acc: v3(), accF: v3(), s: 0, d: 0, limiter: 0, hit: 0, reverse: false, load: 0, time: 0, prev: null,
    stall: 0, crash: 0, crunch: 0, brush: 0, shards: 0, splash: 0, touch: [], solid: 0, dmg: null,
    wheels: [0, 1, 2, 3].map(i => ({ x: (i & 1 ? 1 : -1) * P.half, z: i < 2 ? -P.a : P.b, front: i < 2, comp: P.sag, vel: 0, om: 0, ang: 0, Fz: 0, sx: 0, sy: 0, slip: 0, grass: 0, ground: 0, contact: true })),
  };
  c.reset = (s = 20, speed = 0) => {
    const i = track.at(Math.round(s / track.ds)), tx = track.TX[i], tz = track.TZ[i];
    c.pos = [track.X[i], 0, track.Z[i]]; c.pos[1] = track.ground(c.pos[0], c.pos[2]) + P.cg + .02;
    const yaw = Math.atan2(-tx, -tz), slope = Math.atan((track.Y[track.at(i + 2)] - track.Y[track.at(i - 2)]) / (4 * track.ds));
    const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(slope / 2), sp = Math.sin(slope / 2);
    c.q = [cy * sp, sy * cp, -sy * sp, cy * cp];
    c.vel = qrot(c.q, [0, 0, -speed]); c.w = v3(); c.gear = 1; c.shiftT = 0; c.reverse = false; c.steer = c.steerIn = 0; c.stall = 0; c.touch = [];
    for (const w of c.wheels) { w.om = speed / P.wheelR; w.comp = P.sag; w.vel = 0; }
    while (c.gear < 6 && speed / P.wheelR * P.gears[c.gear - 1] * P.final * 9.55 > 6300) c.gear++;
    c.rpm = Math.max(P.idle, speed / P.wheelR * P.gears[c.gear - 1] * P.final * 9.55); c.prev = { pos: [...c.pos], q: [...c.q] };
  };
  c.repair = () => { c.dmg = { zone: new Float32Array(8), toe: [0, 0, 0, 0], glass: 0, at: 0, leak: 0, hot: 0, power: 1, total: 0 }; c.crash = c.crunch = c.brush = c.shards = 0; };
  c.repair(); c.reset();
  return c;
}
export function torqueCurve(P, rpm) {
  const x = rpm / 7600; return P.torque * clamp(.42 + 1.75 * x - 1.22 * x * x, 0, 1.05) * (rpm > 7300 ? clamp((7900 - rpm) / 600, 0, 1) : 1);
}
// ---- bodywork: a shell that folds. Nothing is ever moved out of a tree by hand; the metal pushes back while it crumples, and stays crumpled.
const BX = .80, BZ = 1.90, BR = .28;                       // half width, half length, corner radius
const HULL = [[-.70, -.20, -1.82], [.70, -.20, -1.82], [-.70, -.20, 1.74], [.70, -.20, 1.74], [-.60, .86, -.30], [.60, .86, -.30], [-.60, .86, 1.05], [.60, .86, 1.05]];
const zoneOf = (x, z) => ((Math.round(Math.atan2(x / BX, -z / BZ) / (Math.PI / 4)) % 8) + 8) % 8; // 0 nose, 2 right door, 4 tail, 6 left door
function dent(c, z, by, hard) {
  const D = c.dmg; D.zone[z] = Math.min(1.2, D.zone[z] + by); D.total += by; const side = z === 1 || z === 2 || z === 3 ? 1 : z === 0 || z === 4 ? 0 : -1;
  if (z === 1 || z === 7) { const w = z === 1 ? 1 : 0; D.toe[w] = clamp(D.toe[w] - side * by * .11, -.05, .05); } if (z === 3 || z === 5) { const w = z === 3 ? 3 : 2; D.toe[w] = clamp(D.toe[w] + side * by * .05, -.02, .02); }
  if (z === 0 || z === 1 || z === 7) D.leak = Math.min(1, Math.max(D.leak, smooth(.16, .5, D.zone[z]))); if (hard) c.crunch = Math.min(1, c.crunch + by * 9);
}
function knock(c, v, side) { c.crash = Math.min(1.5, Math.max(c.crash, v / 11)); c.hit = Math.min(1.5, Math.max(c.hit, v / 9)); if (v > 4.5) { if (!c.dmg.glass) c.dmg.at = clamp(side, -1, 1); c.dmg.glass = Math.min(1, c.dmg.glass + (v - 3.5) * .05); c.shards = Math.min(1, c.shards + v * .05); } if (v > 9) c.stall = 2.1; }
function bodywork(c, dt, colliders, F, M, up) {
  const push = (r, f) => { const m = cross(r, f); for (let k = 0; k < 3; k++) { F[k] += f[k]; M[k] += m[k]; } }, speedAt = r => { const p = cross(c.w, r); return [c.vel[0] + p[0], c.vel[1] + p[1], c.vel[2] + p[2]]; };
  // floor, bumpers and roof against the ground: a bank stops the car or rolls it, it does not throw it
  if (Math.abs(c.d) > 2 || up[1] < .85) for (let k = 0; k < 8; k++) {
    const h = HULL[k], r = qrot(c.q, h), x = c.pos[0] + r[0], z = c.pos[2] + r[2], g = c.track.ground(x, z), pen = g - c.pos[1] - r[1]; if (pen <= 0) continue;
    const e = .3, gx = (c.track.ground(x + e, z) - g) / e, gz = (c.track.ground(x, z + e) - g) / e, l = Math.hypot(gx, 1, gz), n = [-gx / l, 1 / l, -gz / l], v = speedAt(r), vn = dot(v, n);
    const rn = cross(r, n), me = 1 / (1 / c.P.mass + dot(rn, rn) / 700), N = Math.min(clamp(8.5e4 * pen * (vn > .1 ? .25 : 1) - 5200 * Math.min(vn, 0), 0, 3.2e4), Math.max(0, .35 - vn) * me / dt * .5), t = v.map((a, j) => a - n[j] * vn), s = Math.hypot(...t), mu = Math.min(.62 * N * Math.min(1, s / .4) / Math.max(s, 1e-3), 180 / dt * .5); push(r, n.map((a, j) => a * N - t[j] * mu));
    if (vn < -2.2 && c.time - (c.dmg.last || -9) > .25) { c.dmg.last = c.time; knock(c, -vn * .8, h[0]); if (vn < -3.5) dent(c, zoneOf(h[0], h[2]), (-vn - 3) * .012, true); }
  }
  if (!colliders) return; const qi = qinv(c.q), near = colliders(c.pos[0], c.pos[2]), was = c.touch; let now = null;
  if (!near.length && !was.length) return;
  for (const o of near) {
    const p = qrot(qi, [o.x - c.pos[0], 0, o.z - c.pos[2]]); if (Math.abs(p[0]) > BX + o.r + .1 || Math.abs(p[2]) > BZ + o.r + .1) continue;
    // nearest point of the undamaged shell, seen from above
    const qx = Math.abs(p[0]) - BX + BR, qz = Math.abs(p[2]) - BZ + BR, out = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)), dist = out + Math.min(Math.max(qx, qz), 0) - BR; if (dist > o.r) continue;
    if (o.soft) { // branches: they drag, rattle and go down
      if (o.gone) continue; const s = c.speed, f = Math.min(o.soft * Math.min(1, s / 2), P(c) * s / dt * .2); if (s > .05) push([0, 0, 0], [-c.vel[0] / s * f, 0, -c.vel[2] / s * f]); c.brush = Math.min(1, c.brush + dt * 14 * Math.min(1, s / 9)); if (s > 1.6) { o.gone = true; if (o.fell) o.fell(Math.atan2(c.vel[2], c.vel[0]), s); if (o.wood) { c.hit = Math.max(c.hit, Math.min(.5, s / 40 * o.wood)); if (s > 9) dent(c, zoneOf(p[0], p[2]), .012 * o.wood, true); } } continue; }
    let t = was.find(q => q.o === o);
    if (!t) { let nx, nz; if (out > 0) { nx = Math.sign(p[0]) * Math.max(qx, 0) / out; nz = Math.sign(p[2]) * Math.max(qz, 0) / out; } else if (qx > qz) { nx = Math.sign(p[0]); nz = 0; } else { nx = 0; nz = Math.sign(p[2]); }
      const z = zoneOf(p[0], p[2]); t = { o, nx, nz, z, face: p[0] * nx + p[2] * nz - dist, dent: 0, base: 0, first: true }; t.dent = t.base = Math.min(c.dmg.zone[z] * .8, .5); }
    // pen: how far the trunk has come past the undamaged skin, along the direction it came from
    const pen = o.r + t.face - (p[0] * t.nx + p[2] * t.nz); if (pen <= 0) continue; (now || (now = [])).push(t);
    const r3 = qrot(c.q, [t.nx, 0, t.nz]), l = Math.hypot(r3[0], r3[2]); if (l < .35) continue; const n = [-r3[0] / l, 0, -r3[2] / l], lx = p[0] - t.nx * o.r, lz = p[2] - t.nz * o.r, r = qrot(c.q, [clamp(lx, -BX, BX), -.06, clamp(lz, -BZ, BZ)]), v = speedAt(r), vn = v[0] * n[0] + v[2] * n[2];
    if (t.first) { t.first = false; if (vn < -.8) knock(c, -vn, p[0]); }
    const load = 9000 + 9e5 * Math.min(pen, .6) + 5e6 * Math.max(0, pen - .6); let N = 1.2e7 * Math.max(0, pen - t.dent); if (N > load) { const d = pen - load / 1.2e7; if (d > t.dent) { dent(c, t.z, d - t.dent, true); t.dent = d; } N = load; } if (vn > 0) N *= .22; const rn = r[2] * n[0] - r[0] * n[2]; N = Math.min(N, Math.max(0, .25 - vn) / (1 / c.P.mass + rn * rn / c.P.iy) / dt * .7); // a contact may stop the car, never fling it
    const tx = -n[2], tz = n[0], vt = v[0] * tx + v[2] * tz, fr = -.38 * N * clamp(vt / .5, -1, 1), fx = n[0] * N + tx * fr, fz = n[2] * N + tz * fr, g = Math.min(.8 * N, Math.abs(c.vel[1]) * c.P.mass / dt * .5) * -Math.sign(c.vel[1]); /* bent metal grips the bark: the climb up the bank ends here too */ F[0] += fx; F[1] += g; F[2] += fz; M[1] += r[2] * fx - r[0] * fz; if (Math.abs(vt) > 1 && N > 3000) c.crunch = Math.max(c.crunch, Math.min(.5, Math.abs(vt) * .04));
  }
  c.touch = now || NONE;
}
const NONE = [], P = c => c.P.mass;
// input: {steer:-1..1 (+right), gas:0..1, brake:0..1}
export function stepCar(c, inp, dt, colliders) {
  const P = c.P, T = c.track, q = c.q, qi = qinv(q);
  c.time += dt; c.sinceShift += dt; c.sinceDown += dt;
  const bv = qrot(qi, c.vel), fwd = -bv[2], sp = Math.hypot(bv[0], bv[2]); c.fwd = fwd; c.speed = sp;
  // --- pedals. Down arrow brakes, then selects reverse once stopped
  if (inp.brake > .1 && !inp.gas && fwd < .6 && !inp.hold) c.reverse = true; else if (inp.gas > .1 && (fwd > -1)) c.reverse = false;
  let gas = c.reverse ? inp.brake : inp.gas, brk = c.reverse ? inp.gas : inp.brake;
  c.throttle += clamp(gas - c.throttle, -dt * 9, dt * 5.5); c.brake += clamp(brk - c.brake, -dt * 12, dt * 6);
  // --- hands: the reachable angle shrinks with speed so a held key asks for peak grip, not a spin
  const lat = P.mu * 9.81 * 1.05, grip = Math.atan(2.45 * lat / Math.max(sp * sp, 30)) + P.aPeak * .62;
  const maxA = Math.min(.56, grip), rate = (Math.abs(inp.steer) > Math.abs(c.steerIn) || inp.steer * c.steerIn < 0) ? 3.4 : 4.6;
  c.steerIn += clamp(inp.steer - c.steerIn, -dt * rate, dt * rate);
  const beta = sp > 4 && fwd > 0 ? Math.atan2(bv[0], fwd) : 0;     // body slip: driver catches slides
  const yawRate = c.w[1];
  const target = clamp(c.steerIn * maxA + clamp(beta * .72 + (sp > 6 ? yawRate * .018 : 0), -.4, .4), -.6, .6);
  c.steer += clamp(target - c.steer, -dt * 2.6, dt * 2.6);
  // --- gearbox
  const ratio = (c.reverse ? P.rev : P.gears[c.gear - 1]) * P.final;
  const drv = c.wheels.reduce((a, w) => a + w.om * (w.front ? P.splitF : 1 - P.splitF) * .5, 0);
  const eng = Math.abs(drv * ratio) * 9.549;
  const road = Math.abs(fwd) / P.wheelR * 9.549 * P.final;
  if (c.shiftT > 0) { c.shiftT -= dt; if (c.shiftT <= 0) { c.gear = clamp(c.gear + c.shiftDir, 1, 6); c.shiftT = 0; } }
  else if (!c.reverse && c.sinceShift > .38) {
    const up = mix(4700, 7250, c.throttle);
    if (c.gear < 6 && c.throttle > .2 && road * P.gears[c.gear - 1] > up && c.wheels.some(w => w.contact)) { c.shiftDir = 1; c.shiftT = .085; c.sinceShift = 0; }
    else if (c.gear > 1 && road * P.gears[c.gear - 2] < mix(3900, 5700, Math.max(c.throttle, c.brake))) { c.shiftDir = -1; c.shiftT = .07; c.sinceShift = .12; c.sinceDown = 0; }
  }
  const slipping = eng < 2300 && c.throttle > .05;   // clutch slip off the line
  const goal = slipping ? mix(eng, 4300, c.throttle * .8) : Math.max(eng, P.idle);
  const blip = c.shiftT > 0 && c.shiftDir < 0 ? 900 : 0;
  c.rpm += (goal + blip - c.rpm) * Math.min(1, dt * (c.shiftT > 0 ? 18 : 42));
  if (c.stall > 0) { c.stall -= dt; const r = c.stall > .75 ? 0 : 270 + 60 * Math.sin(c.time * 70); c.rpm += (r - c.rpm) * Math.min(1, dt * (c.stall > .75 ? 9 : 20)); } // knocked dead by a big hit, then he cranks it again
  c.limiter = c.rpm > 7650 ? 1 : 0;
  let Te = c.shiftT > 0 ? 0 : torqueCurve(P, c.rpm) * c.throttle * (c.limiter ? 0 : 1) - (1 - c.throttle) * (18 + c.rpm * .0052) * (eng > P.idle ? 1 : 0);
  if (c.stall > 0) Te = 0; else if (Te > 0) Te *= c.dmg.power;
  let worst = 0; for (const w of c.wheels) worst = Math.max(worst, w.sx * Math.sign(fwd || 1));
  if (Te > 0 && worst > P.kPeak * 1.35) Te *= clamp(1 - (worst - P.kPeak * 1.35) * 4, .3, 1);
  c.load = Te / P.torque;
  const Tw = Te * ratio * .9 * (c.reverse ? clamp((8 + fwd) / 2, 0, 1) : 1);

  // --- suspension + tyres
  const F = [0, -9.81 * P.mass, 0], M = [0, 0, 0], up = qrot(q, [0, 1, 0]), W = c.wheels;
  for (const w of W) {
    const r = qrot(q, [w.x, P.sag + P.wheelR - P.cg, w.z]), hx = c.pos[0] + r[0], hy = c.pos[1] + r[1], hz = c.pos[2] + r[2];
    const p = T.project(hx, hz), ad = Math.abs(p.d); w.grass = smooth(HALF_W, HALF_W + .5, ad); w.pool = T.pool && sp > 2 ? T.pool(hx, hz, ad) : 0;
    const g = T.ground(hx, hz, p); w.ground = g;
    const nc = clamp(P.sag + (g + P.wheelR - (hy - P.sag)) / Math.max(up[1], .3) - P.sag, -.08, P.travel + .05);
    w.vel = clamp((nc - w.comp) / dt, -6, mix(6, 1.6, w.grass)); /* soft ground gives way instead of kicking back */ w.comp = nc; w.r = r; w.hx = hx; w.hz = hz;
  }
  for (let i = 0; i < 4; i++) {
    const w = W[i], o = W[i ^ 1], arb = (w.front ? P.arbF : P.arbR) * (w.comp - o.comp);
    let Fz = 0;
    // sag is static deflection: k*sag carries the corner, remaining preload tops it up
    if (w.comp > -.075) {
      const corner = P.mass * 9.81 * (w.front ? P.b : P.a) / (P.a + P.b) / 2;
      Fz = corner + P.k * w.comp + arb + P.c * w.vel * (w.vel < 0 ? P.rebound : 1) + (w.comp > .11 ? 2.4e5 * (w.comp - .11) * (w.vel < 0 ? .12 : 1) : 0);
    }
    Fz = clamp(Fz, 0, mix(17000, 7200, w.grass)); w.Fz = Fz; w.contact = Fz > 1;
    const e = .35, gx = T.ground(w.hx + e, w.hz) - w.ground, gz = T.ground(w.hx, w.hz + e) - w.ground, nl = Math.hypot(gx, e, gz);
    const n = [-gx / nl, e / nl, -gz / nl];
    const st = (w.front ? c.steer : 0) + c.dmg.toe[i], f0 = qrot(q, [Math.sin(st), 0, -Math.cos(st)]);
    const fn = dot(f0, n); let f = [f0[0] - n[0] * fn, f0[1] - n[1] * fn, f0[2] - n[2] * fn]; const fl = Math.hypot(...f) || 1; f = f.map(v => v / fl);
    const rt = cross(f, n);
    const arm = [w.r[0] - up[0] * (P.sag + P.wheelR - w.comp) * 1, w.r[1] - up[1] * (P.wheelR + P.sag - w.comp), w.r[2] - up[2] * (P.sag + P.wheelR - w.comp)];
    const vp = cross(c.w, arm), v = [c.vel[0] + vp[0], c.vel[1] + vp[1], c.vel[2] + vp[2]];
    const vx = dot(v, f), vy = dot(v, rt), den = Math.max(Math.abs(vx), 2.2);
    w.sx = (w.om * P.wheelR - vx) / den; w.sy = -vy / den;
    const nx = w.sx / P.kPeak, ny = w.sy / P.aPeak, rho = Math.hypot(nx, ny);
    const mu = mix(P.mu, P.muGrass, w.grass) * (1 - .30 * w.pool * smooth(13, 34, sp)) /* the tread starts to float */ * (1 - .000012 * (Fz - 2700)), shape = rho < 1 ? rho * (1.5 - .5 * rho * rho) : 1 - P.tail * smooth(1, 5, rho);
    const D = mu * Fz, inv = rho > 1e-6 ? shape / rho : 1.5;
    const Fx = D * nx * inv, Fy = D * ny * inv, roll = Fz * mix(.014, .11, w.grass) * clamp(vx, -1, 1);
    w.slip = rho; w.load = Fz;
    // spin, semi-implicit in slip stiffness
    const share = (w.front ? P.splitF : 1 - P.splitF) * .5, bias = (drv - w.om) * 95;
    const bt = c.brake * P.brake * (w.front ? P.brakeF : 1 - P.brakeF) * .5 * (c.brake > 0 && Math.abs(w.sx) > P.kPeak * 1.25 && sp > 3 ? .25 : 1);
    const eI = P.wheelI + (c.shiftT > 0 ? 0 : P.engI * ratio * ratio * share * .5), stiff = D * inv / P.kPeak * P.wheelR * P.wheelR / den;
    const drive = Tw * share + bias - Fx * P.wheelR;
    let om = inp.hold && sp < 1.5 ? 0 : w.om + drive * dt / (eI + dt * (stiff + 95));
    const bd = bt * dt / (eI + dt * stiff); om = Math.abs(om) <= bd ? 0 : om - Math.sign(om) * bd;
    w.om = om; w.ang += om * dt;
    let fx = Fx - roll - w.pool * (Fz > 1 ? 1 : 0) * 1.15 * vx * Math.abs(vx), fy = Fy; if (w.pool > .25 && Fz > 1) c.splash = Math.min(1, c.splash + dt * w.pool * sp * .9);
    for (let k = 0; k < 3; k++) { const q2 = n[k] * Fz + f[k] * fx + rt[k] * fy; F[k] += q2; w['f' + k] = q2; }
    const m = cross(arm, [w.f0, w.f1, w.f2]); M[0] += m[0]; M[1] += m[1]; M[2] += m[2];
  }
  const v = Math.hypot(...c.vel), drag = .5 * 1.22 * P.cdA * v + P.mass * .85 * smooth(HALF_W + 3, HALF_W + 13, Math.abs(c.d)); for (let k = 0; k < 3; k++) F[k] -= c.vel[k] * drag;
  bodywork(c, dt, colliders, F, M, up);
  // --- integrate
  const a = F.map(x => x / P.mass); for (let k = 0; k < 3; k++) { c.vel[k] += a[k] * dt; c.acc[k] = a[k]; }
  const lw = qrot(qi, c.w), lm = qrot(qi, M), I = [P.ix, P.iy, P.iz], Iw = [I[0] * lw[0], I[1] * lw[1], I[2] * lw[2]], gy = cross(lw, Iw);
  for (let k = 0; k < 3; k++) lw[k] = (lw[k] + (lm[k] - gy[k]) / I[k] * dt) * (1 - dt * .15);
  c.w = qrot(q, lw);
  for (let k = 0; k < 3; k++) c.pos[k] += c.vel[k] * dt;
  const h = dt * .5, [wx, wy, wz] = c.w, [x, y, z, w] = q;
  const nq = [x + h * (wx * w + wy * z - wz * y), y + h * (wy * w + wz * x - wx * z), z + h * (wz * w + wx * y - wy * x), w - h * (wx * x + wy * y + wz * z)];
  const l = Math.hypot(...nq); c.q = nq.map(k => k / l);
  const la = qrot(qi, [a[0], a[1], a[2]]); for (let k = 0; k < 3; k++) c.accF[k] += (la[k] - c.accF[k]) * Math.min(1, dt * 22);
  c.hit *= Math.exp(-dt * 6); c.crash *= Math.exp(-dt * 4.5); c.crunch *= Math.exp(-dt * 14); c.brush *= Math.exp(-dt * 9); c.shards *= Math.exp(-dt * 2.2); c.splash *= Math.exp(-dt * 11);
  { const D = c.dmg; if (D.leak) D.hot = Math.min(1, D.hot + dt * D.leak * .06); D.power = clamp(1 - .18 * Math.min(1, D.zone[0] + D.zone[1] + D.zone[7]) - .32 * D.hot, .5, 1); }
  const p = T.project(c.pos[0], c.pos[2]); c.s = p.s; c.d = p.d;
}
// The attract-mode driver, also the test driver: brakes for corners, clips toward the inside.
export function autopilot(c, pace = .64) {
  const T = c.track, v = Math.max(c.fwd, 1), idx = Math.round(c.s / T.ds); let vt = 60;
  const muA = c.P.mu * 9.81 * pace;
  for (let d = 0; d < 130; d += 4) {
    const i = T.at(idx + Math.round(d / T.ds)), k = Math.abs(T.K[i]), vc = Math.sqrt(muA / Math.max(k, .0012));
    vt = Math.min(vt, Math.sqrt(vc * vc + 2 * muA * .62 * Math.max(0, d - 3)));
  }
  const look = 4.5 + v * .42, li = T.at(idx + Math.round(look / T.ds)); let ka = 0; for (let j = -6; j <= 6; j++) ka += T.K[T.at(li + j * 2)] / 13;
  const off = clamp(ka * 60, -.85, .85), tx = T.X[li] - T.TZ[li] * off, tz = T.Z[li] + T.TX[li] * off;
  const l = qrot(qinv(c.q), [tx - c.pos[0], 0, tz - c.pos[2]]), kap = 2 * l[0] / (l[0] * l[0] + l[2] * l[2]);
  const lat = c.P.mu * 9.81 * 1.05, maxA = Math.min(.56, Math.atan(2.45 * lat / Math.max(v * v, 30)) + c.P.aPeak * .62);
  const need = Math.atan(2.45 * kap) + kap * v * v * .0075;
  return { steer: clamp(need / maxA, -1, 1), gas: v < vt - .3 ? clamp((vt - v) * .6, .15, 1) : 0, brake: v > vt + .8 ? clamp((v - vt) * .28, 0, 1) : 0 };
}
