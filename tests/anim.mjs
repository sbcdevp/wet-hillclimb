import { makeTrack } from '../src/track.js'; import { makeCar, stepCar, autopilot } from '../src/physics.js';
import { makeAnim, wiperAngle, WIPE, LAY } from '../src/anim.js';
const T = makeTrack(), c = makeCar(T), A = makeAnim(); let mw = 0, hm = [0, 0, 0], el = 9, gap = 0, jerk = 0, pe = null, stretch = 0;
for (let f = 0; f < 60 * 140; f++) { const i = autopilot(c); for (let k = 0; k < 8; k++) stepCar(c, i, 1 / 480); A.step(c, 1 / 60);
  mw = Math.max(mw, Math.abs(A.wheelAng)); A.headOff.forEach((v, k) => hm[k] = Math.max(hm[k], Math.abs(v)));
  for (const a of A.arms) { const L2 = Math.hypot(...a.el.map((v, k) => v - a.wr[k])); stretch = Math.max(stretch, Math.abs(L2 - .275)); }
  const e = A.arms[0].el; if (pe && f > 60) jerk = Math.max(jerk, Math.hypot(...e.map((v, k) => v - pe[k]))); pe = e; if (!isFinite(e[0])) throw 'nan'; }
console.log({ maxWheelDeg: mw * 57.3, headCm: hm.map(v => +(v * 100).toFixed(2)), forearmStretch: stretch, maxElbowStepCm: jerk * 100 });
// wiper phases read off the footage (degrees, from right-hand park at 5.95 s)
const ref = [[0, 12], [.25, 45], [.35, 80], [.55, 130], [.82, 163], [1.25, 90], [1.65, 12]]; let e = 0; for (const [t, d] of ref) e += (wiperAngle(t) * 57.3 - d) ** 2; console.log('wiper rms error deg', Math.sqrt(e / ref.length).toFixed(1));
// (once with a smooth driver, once with keys that are only ever fully down or up)
// the gear change: the hand must be on the lever when the gear goes in, spend most of the time on the wheel, and never teleport
for (const keys of [0, 1]) { const c = makeCar(T), A = makeAnim(); c.reset(32, 0); let was = 0, n = 0, on = 0, thrown = [], off = 0, step = 0, ps = null, worst = 0, look = 0, tot = 0, wait = -1, yawStep = 0, py = null, solo = 0, wasB = 0, pad = 0, empty = 0, did = false;
  for (let f = 0; f < 60 * 73; f++) { const i = autopilot(c, keys ? .55 : .62); if (keys) { i.gas = i.gas > .3 ? 1 : 0; i.brake = i.brake > .2 ? 1 : 0; i.steer = Math.abs(i.steer) > .35 ? Math.sign(i.steer) : 0; } for (let k = 0; k < 8; k++) stepCar(c, i, 1 / 480); A.step(c, 1 / 60); tot++;
    const st = c.shiftT > 0 && was <= 0; was = c.shiftT; if (st) { n++; if (A.hand > .9) on++; wait = 0; } if (wait >= 0) { wait++; if (Math.max(A.shiftR, A.shiftL) > .6) { thrown.push(wait / 60); pad++; wait = -1; } else if (Math.abs(A.lever) > .6) { thrown.push(wait / 60); wait = -1; } else if (wait > 30) { thrown.push(9); wait = -1; } }
    if (A.hand > .05) off++; const p = [A.handM[12], A.handM[13], A.handM[14]], w = A.arms[0].wr; if (ps) { step = Math.max(step, Math.hypot(...w.map((v, k) => v - ps[k]))); } ps = w;
    const L1 = Math.hypot(...A.arms[0].el.map((v, k) => v - A.arms[0].sh[k])), L2 = Math.hypot(...A.arms[0].el.map((v, k) => v - w[k])); worst = Math.max(worst, Math.abs(L1 - .3), Math.abs(L2 - .275)); const y = Math.atan2(A.helmetM[8], A.helmetM[10]); look = Math.max(look, Math.abs(y)); if (py !== null && f > 60) yawStep = Math.max(yawStep, Math.abs(y - py)); py = y; if (A.hand > .05) { if (Math.abs(A.lever) > .6) did = true; } else { if (wasB && !did) empty++; did = false; } if (A.hand > .05 && !wasB) solo++; wasB = A.hand > .05; }
  const late = thrown.filter(t => t > .2).length, r = { byPaddle: pad, slowestThrowS: +Math.max(...thrown).toFixed(2), keys, shifts: n, handAlreadyThere: on, thrownLate: late, trips: solo, tripsForNothing: empty, handOffWheelPct: +(off / tot * 100).toFixed(0), wristStepCm: +(step * 100).toFixed(1), armStretchMm: +(worst * 1000).toFixed(2), headTurnDeg: +(look * 57.3).toFixed(0), headStepDeg: +(yawStep * 57.3).toFixed(1) }; console.log(r);
  if (late > 0 || pad > n * .3 || step > .06 || worst > .002 || empty > n * .08 || off > tot * .4) { console.log('FAIL gear change'); process.exitCode = 1; } }
