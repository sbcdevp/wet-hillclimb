// SYSTEM 2 - animation: everything that moves inside the car, driven only by physics state.
import { clamp, mix, smooth, vnoise } from './track.js';
import { qrot } from './physics.js';

// ---- small matrix kit (column-major, right-handed, z in 0..1)
export const M4 = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  tr: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  rx(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  ry(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  rz(a) { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
  sc: (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  qt(q, p) { const a = qrot(q, [1, 0, 0]), b = qrot(q, [0, 1, 0]), c = qrot(q, [0, 0, 1]); return [...a, 0, ...b, 0, ...c, 0, ...p, 1]; },
  persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, f / (n - f), -1, 0, 0, n * f / (n - f), 0]; },
  inv(m) { // rigid
    const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m; return [a, d, g, 0, b, e, h, 0, c, f, i, 0, -(a * x + b * y + c * z), -(d * x + e * y + f * z), -(g * x + h * y + i * z), 1];
  },
  pt: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
};
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---- layout recovered from the footage by un-projecting its pixels (car-local, origin at CG)
export const LAY = {
  cam: [.22, .72, .42], yaw: .2705, pitch: -.136, roll: -.012, hfov: 2 * Math.atan(.767),
  wheel: [-.365, .385, -.47], wheelTilt: -.36, wheelR: .172,
  helmet: [-.383, .660, -.03], pivot: [.055, .402, -.795],
  grip: [.17, -.56],                        // where the right and left hand hold the rim (radians off 3 and 9 o'clock)
  lever: [-.050, .352, -.40], leverLean: -.30, leverLen: .56, leverYaw: -.22, throw: .165,   // sequential: pull for up, push for down
  shR: [-.185, .43, .06], shL: [-.565, .43, .03],
};
// the hand closed on the rim, in its own frame (x out from the hub, y along the rim, z to the driver): joints of four fingers and the thumb
export const HAND = { fingers: [.0112, .0118, .0114, .0102].map((r, k) => { const y = .036 - k * .0226, c = k * .003; return { r, y, j: [[.0405, y, -.006], [.031, y - .001, -.0335], [-.008, y - .002, -.0335], [-.0265 + c, y - .003, -.008]] }; }), thumb: [[.020, -.022, .038], [.007, .014, .037], [-.005, .046, .027]] };
// 15 bones: 0 palm, 1-12 fingers, 13-14 thumb. c = how far each joint is opened, radians
export function poseHand(out, at, s, c, twist) {
  const G = M4.rz(LAY.grip[s > 0 ? 0 : 1]), Gi = M4.rz(-LAY.grip[s > 0 ? 0 : 1]), P = p => [s * (p[0] + LAY.wheelR), p[1], p[2]], turn = (p, r) => { const q = P(p); return M4.mul(M4.mul(M4.tr(...q), r), M4.tr(-q[0], -q[1], -q[2])); }, put = (b, m) => out.set(M4.mul(M4.mul(G, m), Gi), at + b * 16);
  put(0, M4.id()); HAND.fingers.forEach((F, k) => { let m = M4.id(); for (let j = 0; j < 3; j++) { m = M4.mul(m, turn(F.j[j], j ? M4.ry(-s * c[k * 3 + j]) : M4.mul(M4.ry(-s * c[k * 3]), M4.rz(s * (1.4 - k) * -.10 * twist)))); put(1 + k * 3 + j, m); } });
  let m = turn(HAND.thumb[0], M4.mul(M4.rx(c[12]), M4.rz(-s * c[12] * .35))); put(13, m); put(14, M4.mul(m, turn(HAND.thumb[1], M4.rx(c[13]))));
}
export const WIPE = { T: 1.65, a0: 12 * Math.PI / 180, a1: 163 * Math.PI / 180, r0: .15, r1: .575 };
export const wiperAngle = t => WIPE.a0 + (WIPE.a1 - WIPE.a0) * (.5 - .5 * Math.cos(2 * Math.PI * t / WIPE.T));

// rigid poses as [position, quaternion], for hands that travel between two grips
const poseOf = m => { const t = m[0] + m[5] + m[10]; let q; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[6] - m[9]) / s, (m[8] - m[2]) / s, (m[1] - m[4]) / s, s / 4]; } else if (m[0] > m[5] && m[0] > m[10]) { const s = Math.sqrt(1 + m[0] - m[5] - m[10]) * 2; q = [s / 4, (m[4] + m[1]) / s, (m[8] + m[2]) / s, (m[6] - m[9]) / s]; } else if (m[5] > m[10]) { const s = Math.sqrt(1 + m[5] - m[0] - m[10]) * 2; q = [(m[4] + m[1]) / s, s / 4, (m[9] + m[6]) / s, (m[8] - m[2]) / s]; } else { const s = Math.sqrt(1 + m[10] - m[0] - m[5]) * 2; q = [(m[8] + m[2]) / s, (m[9] + m[6]) / s, s / 4, (m[1] - m[4]) / s]; } return [[m[12], m[13], m[14]], q]; };
const between = (A, B, t, lift) => { const [p, a] = poseOf(A), [r, b] = poseOf(B), s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((v, k) => v + (b[k] * s - v) * t), l = Math.hypot(...q); return M4.qt(q.map(v => v / l), p.map((v, k) => v + (r[k] - v) * t + lift[k] * 4 * t * (1 - t))); };
const GRIP0 = M4.mul(M4.tr(-LAY.wheelR, 0, 0), M4.rz(-LAY.grip[0])), ease = t => t * t * t * (10 + t * (6 * t - 15));
// seconds until the gearbox will want another gear, + for up, - for down (same thresholds as the driveline)
export function nextShift(c, dv) { const P = c.P, k = 9.549 * P.final / P.wheelR, v = Math.abs(c.fwd); if (c.reverse) return [9, 0]; const up = mix(4700, 7250, c.throttle) / (k * P.gears[c.gear - 1]), lo = c.gear > 1 ? mix(3900, 5700, Math.max(c.throttle, c.brake)) / (k * P.gears[c.gear - 2]) : -9; if (dv > .4 && c.gear < 6 && c.throttle > .2) return [Math.max(0, (up - v) / dv), 1]; if (dv < -.4 && c.gear > 1) return [Math.max(0, (v - lo) / -dv), -1]; return [9, 0]; }

export function makeAnim() {
  const spring = (k, c) => ({ x: 0, v: 0, k, c, step(target, dt) { for (let i = 0; i < 4; i++) { const h = dt / 4; this.v += ((target - this.x) * k - this.v * c) * h; this.x += this.v * h; } return this.x; } });
  const A = {
    t: 0, wheelAng: 0, hand: 0, linger: 0, lever: 0, pullT: 0, pullDir: 0, queued: 0, late: 0, wasT: 0, sure: 0, lastV: 0, dv: 0, gaze: 0, gazeT: 0, glance: 0, dash: 0, shifts: 0, padT: 0, padDir: 0, span: .15, handM: M4.id(), leverM: M4.id(), wiper: 0, wiperVel: 0, park: 0, shiftR: 0, shiftL: 0, gearShown: 1, h2o: 88, oil: 103, leds: 0,
    hx: spring(150, 21), hy: spring(300, 28), hz: spring(140, 20), hr: spring(75, 15), hp: spring(95, 17), look: spring(62, 15.5), nod: spring(50, 13), lean: spring(60, 13),
    cx: spring(900, 34), cy: spring(1300, 40), cr: spring(700, 30), vib: 0,
    helmetM: M4.id(), wheelM: M4.id(), camM: M4.id(), arms: [null, null], legs: 0, curl: [new Float32Array(15), new Float32Array(15)], bones: new Float32Array(480),
  };
  A.step = (c, dt) => {
    A.t += dt;
    const lim = (x, m) => clamp(x, -m, m), ax = lim(c.accF[0], 90), ay = lim(c.accF[1], 60), az = lim(c.accF[2], 130), jolt = Math.min(1, c.crash || 0), v = Math.abs(c.fwd);
    // hands: gloves are clamped to the rim, so the rim angle drives the whole upper body
    const tgt = clamp(-c.steer * c.P.steerRatio, -2.1, 2.1);
    A.wheelAng += clamp((tgt - A.wheelAng) * Math.min(1, dt * 26), -dt * 10.5, dt * 10.5); // no arm turns a rim faster than this
    const kick = (vnoise(A.t * 13, 1) - .5) * .035 * smooth(4, 25, v) * (1 + 2 * c.wheels[0].grass);
    A.wheelM = M4.mul(M4.mul(M4.tr(...LAY.wheel), M4.rx(LAY.wheelTilt)), M4.rz(A.wheelAng + kick));
    // head: a 6 kg helmet on a neck. It lags the shell, leans out of the turn, and looks into the apex
    // eyes lead the car: he looks across at the exit of the next bend, holds that point, then jumps to the next one. Turned about as far as a harness lets him
    const T = c.track, far = 9 + v * .75, i0 = T.lerpA(T.X, c.s + far), k0 = T.lerpA(T.Z, c.s + far), hd = qrot([-c.q[0], -c.q[1], -c.q[2], c.q[3]], [i0 - c.pos[0], 0, k0 - c.pos[2]]); let aim = clamp(Math.atan2(-hd[0], Math.max(-hd[2], .5)) * 1.9, -.50, .34) * smooth(2, 9, v);
    const idle = 1 - smooth(.3, 3, v), rest = idle * (1 - smooth(1500, 3000, c.rpm)); aim += rest * ((vnoise(Math.floor(A.t / 1.7), 61) - .5) * .9); // waiting: looks about, then settles once the engine is up
    // a helmet is heavy: the neck starts it gently and stops it gently, it never snaps. Small wandering on top, as nobody holds a head perfectly still
    A.gaze += (aim + (vnoise(A.t * .55, 83) - .5) * .09 + (vnoise(A.t * 1.7, 87) - .5) * .03 - A.gaze) * (1 - Math.exp(-dt * 6.5));
    A.glance = Math.max(0, A.glance - dt); const down = A.glance > 0 ? 1 : 0;
    const gx = A.hx.step(lim(-ax * .0035, .05 + .05 * jolt), dt), gy = A.hy.step(clamp(-ay * .0034, -.045, .045), dt), gz = A.hz.step(lim(-az * .0042, .06 + .07 * jolt), dt);
    const roll = A.hr.step(clamp(ax * .0095, -.13, .13) - A.look.x * .16, dt), pit = A.hp.step(clamp(-az * .0085, -.12 - .44 * jolt, .09 + .19 * jolt), dt), yaw = A.look.step(A.gaze * (1 - down * .35), dt), nod = A.nod.step(-.09 * down - rest * .05 + (vnoise(A.t * .8, 91) - .5) * .035 + Math.sin(A.t * 1.55) * .010 * idle, dt);
    A.headOff = [gx, gy, gz]; const nk = [0, -.150, .055]; // everything turns about the top of the spine, not about the middle of the helmet
    A.helmetM = M4.mul(M4.mul(M4.mul(M4.mul(M4.tr(LAY.helmet[0] + gx * .6 + nk[0], LAY.helmet[1] + gy + nk[1], LAY.helmet[2] + gz * .6 + nk[2]), M4.ry(yaw - .10)), M4.rx(pit + nod)), M4.rz(roll)), M4.tr(-nk[0], -nk[1], -nk[2]));
    // camera: bolted to the cage on a short arm, so it only buzzes
    A.vib = (c.rpm / 7600) ** 2 * .0004 + smooth(5, 40, v) * .0005;
    const jx = A.cx.step(-ax * .00042, dt) + (vnoise(A.t * 31, 5) - .5) * A.vib * 2, jy = A.cy.step(-ay * .0007, dt) + (vnoise(A.t * 37, 9) - .5) * A.vib * 3, jr = A.cr.step(ax * .0009, dt) + (vnoise(A.t * 23, 2) - .5) * A.vib * 2;
    // shake measured off the footage (cabin against frame): about 3 mrad sideways, 5.5 up and down, 3 in roll, spread from a slow sway to a hard buzz
    const sh = smooth(1, 17, v) * (.75 + .25 * smooth(15, 36, v)) * (1 + 1.3 * Math.max(...c.wheels.map(w => w.grass || 0))) + .10 * (c.rpm / 7600) + 5.5 * jolt * jolt + 1.2 * (c.brush || 0), nb = (sd, a, b, d, e) => (vnoise(A.t * 1.3, sd) - .5) * a + (vnoise(A.t * 4.6, sd + 11) - .5) * b + (vnoise(A.t * 10, sd + 23) - .5) * d + (vnoise(A.t * 21, sd + 37) - .5) * e;
    const sx = nb(101, 9, 7, 11, 8) * sh * .001, sy = nb(151, 18, 11, 14, 15) * sh * .001 - jy * .9, sr = nb(207, 5, 5, 6, 6) * sh * .001; A.shake = [sx, sy, sr];
    A.camM = M4.mul(M4.mul(M4.mul(M4.tr(LAY.cam[0] + jx + sx * .35, LAY.cam[1] + jy + sy * .35, LAY.cam[2]), M4.ry(LAY.yaw + jx * .5 + sx)), M4.rx(LAY.pitch + jy * .8 + sy)), M4.rz(LAY.roll + jr + sr));
    A.park *= Math.exp(-dt * 6); const w = wiperAngle(A.t) + A.park; A.wiperVel = (w - A.wiper) / Math.max(dt, 1e-4); A.wiper = w;
    // gear lever: the right hand sets off just before the box needs the next gear, throws the lever as it changes, and goes back to the rim
    A.dv += ((c.fwd - A.lastV) / Math.max(dt, 1e-4) - A.dv) * Math.min(1, dt * 9); A.lastV = c.fwd; const [due] = nextShift(c, A.dv), started = c.shiftT > 0 && A.wasT <= 0; A.wasT = c.shiftT;
    if (started) { if (Math.abs(A.wheelAng) > 1.1 && A.hand < .5) { A.padT = .12; A.padDir = c.shiftDir; } else { A.queued = c.shiftDir; A.late = .3; } A.shifts++; // wheel well turned: both hands stay on it and a finger pulls the paddle
      if (c.shiftDir > 0 && Math.abs(A.wheelAng) < .25 && A.shifts % 3 === 0) A.glance = .34; }
    // both hands live on the wheel. The right one leaves only for a change that is certain, and goes straight back
    A.sure = due < .33 && v > 1 && Math.abs(A.wheelAng) < 1.35 ? A.sure + dt : 0; const busy = !c.reverse && c.stall <= 0 && (A.queued || A.pullT > 0 || A.sure > .03); A.linger = busy ? .04 : Math.max(0, A.linger - dt);
    A.hand = clamp(A.hand + (busy || A.linger > 0 ? dt / Math.max(A.queued ? .14 : .22, A.span * (A.queued ? .60 : .76)) : -dt / Math.max(.27, A.span)), 0, 1);
    A.padT = Math.max(0, A.padT - dt); for (const [k, d] of [['shiftR', 1], ['shiftL', -1]]) { const p = A.padT > 0 && A.padDir === d; A[k] += ((p ? 1 : 0) - A[k]) * Math.min(1, dt * (p ? 40 : 10)); }
    A.late -= dt; if (A.queued && A.hand > .78) { A.pullDir = A.queued; A.pullT = .17; A.queued = 0; } else if (A.late < 0) A.queued = 0; A.pullT = Math.max(0, A.pullT - dt);
    A.lever += ((A.pullT > 0 ? A.pullDir : 0) - A.lever) * (1 - Math.exp(-dt * (A.pullT > 0 ? 27 : 13)));
    { const lean = M4.mul(M4.tr(...LAY.lever), M4.rx(LAY.leverLean)), base = M4.pt(lean, [0, -LAY.leverLen, 0]), buzz = (vnoise(A.t * 34, 71) - .5) * .010 * (.3 + c.rpm / 7600) * (1 - A.hand * .8); A.leverM = M4.mul(M4.mul(M4.tr(...base), M4.rx(A.lever * LAY.throw + buzz)), M4.mul(M4.tr(-base[0], -base[1], -base[2]), lean)); }
    A.gearShown = c.reverse ? 'R' : (v < .4 && c.throttle < .05 ? 'N' : c.gear);
    A.h2o += (88 + c.throttle * 2.2 - v * .02 + (c.dmg ? c.dmg.hot * 41 : 0) - A.h2o) * dt * (c.dmg && c.dmg.hot ? .35 : .04); A.oil += (102.6 + c.rpm / 7600 * 3 - A.oil) * dt * .03;
    A.leds = clamp((c.rpm - 5000) / 2300, 0, 1);
    // arms: two-bone IK from belts-tight shoulders to the glove cuffs
    const reach = ease(A.hand), onRim = M4.mul(M4.mul(A.wheelM, M4.rz(LAY.grip[0])), M4.tr(LAY.wheelR, 0, 0)), onLever = M4.mul(A.leverM, M4.ry(LAY.leverYaw)), G0 = (A.span = Math.hypot(onRim[12] - onLever[12], onRim[13] - onLever[13], onRim[14] - onLever[14]), between)(onRim, onLever, reach, [.012, .026, .046]), mid = 4 * reach * (1 - reach), going = busy || A.linger > 0 ? 1 : -1;
    // the wrist leads on the way out and trails on the way back, and cocks as the lever comes home
    { const w = M4.mul(M4.mul(M4.rx(.20 * mid + A.lever * .13), M4.ry(-.22 * mid * going)), M4.rz(.16 * mid * going)); G0.splice(0, 16, ...M4.mul(G0, w)); } A.handM = M4.mul(G0, GRIP0);
    // fingers: they let go one after the other from the little one, travel half open, and close from the first finger; on the rim they are never quite still
    const tight = Math.min(1, Math.abs(tgt - A.wheelAng) * 3 + Math.abs(c.accF[0]) * .05), kF = 1 - Math.exp(-dt * 30);
    for (let i = 0; i < 2; i++) { const C = A.curl[i], h = i ? 0 : A.hand, life = (1 - tight * .8) * (h > .02 && h < .98 ? 0 : 1);
      for (let k = 0; k < 4; k++) { const op = i ? 0 : smooth(.0 + (3 - k) * .022, .15 + (3 - k) * .022, h) * (1 - smooth(.76 + k * .035, .90 + k * .033, h)), n1 = vnoise(A.t * .9 + k * .23, 31 + i * 9) - .5, tap = Math.max(0, vnoise(A.t * 1.6 - k * .22, 47 + i * 9) - .74) * 2.6 * life, pd = k === 0 ? (i ? A.shiftL : A.shiftR) : 0, sq = i ? 0 : Math.abs(A.lever) * (h > .9 ? .06 : 0);
        [[.42, .09, .30, .55], [.86, .08, .42, .05], [.62, .06, .25, -.15]].forEach(([o, l, t2, p], j) => { const q = op * o * (1 + .10 * k) + n1 * l * life + tap * t2 + pd * p - sq; C[k * 3 + j] += (q - C[k * 3 + j]) * kF; }); }
      const op = i ? 0 : smooth(.0, .13, h) * (1 - smooth(.84, .99, h)), tp = Math.max(0, vnoise(A.t * .7, 65 + i * 9) - .68) * 1.1 * life; C[12] += (op * .52 + tp * .5 - C[12]) * kF; C[13] += (op * .30 + tp * .7 + (vnoise(A.t, 67 + i) - .5) * .07 * life - C[13]) * kF; C[14] += (op - C[14]) * kF; poseHand(A.bones, i * 240, i ? -1 : 1, C, C[14]); }
    const work = A.lean.step(clamp(A.wheelAng, -1.6, 1.6), dt); // the shoulders help: one comes forward as the other goes back
    for (let i = 0; i < 2; i++) {
      const sgn = i ? -1 : 1, sh = add(i ? LAY.shL : LAY.shR, [gx * .3 + (i ? 0 : reach * .020), gy * .25 + sgn * work * .010 - (i ? 0 : reach * .012), gz * .25 - sgn * work * .014 - (i ? 0 : reach * .030 - A.lever * .012)]);
      const G = i ? M4.mul(A.wheelM, M4.rz(LAY.grip[i])) : M4.mul(G0, M4.tr(-LAY.wheelR, 0, 0)), wrist = M4.pt(G, [sgn * (LAY.wheelR + .012), -.062, .058]), hand = M4.pt(G, [sgn * (LAY.wheelR + .004), -.006, .03]);
      const L1 = .30, L2 = .275; { const g = sub(wrist, sh), l = Math.hypot(...g), over = l - (L1 + L2 - .012); if (over > 0) for (let k = 0; k < 3; k++) sh[k] += g[k] / l * over; } // at full stretch the shoulder follows
      const dv = sub(wrist, sh), d = Math.min(Math.hypot(...dv), L1 + L2 - .004), dir = norm(dv);
      let pole = [sgn * .75, -.8, .25]; pole = norm(sub(pole, mul(dir, dot3(pole, dir))));
      const x = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - x * x));
      A.arms[i] = { sh, el: add(sh, add(mul(dir, x), mul(pole, h))), wr: wrist, hand };
    }
  };
  return A;
}
