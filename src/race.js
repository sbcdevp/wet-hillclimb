// SYSTEM 5 - the run: grid, countdown, clock, splits, medals and the recorded car to chase. No drawing here, so the tests can run it.
import { clamp } from './track.js';
import { makeCar, stepCar, qrot } from './physics.js';

export const GRID = 32;
export const LINE = 60;
export const FINISH = 1959;
export const SPLITS = [535, 1010, 1485];
export const MEDALS = [['ace', 69], ['gold', 72], ['silver', 77], ['bronze', 85]];
export const medalOf = t => { for (const [n, m] of MEDALS) if (t <= m) return n; return null; };
export const nextMedal = t => { for (let k = MEDALS.length - 1; k >= 0; k--) if (t > MEDALS[k][1]) return MEDALS[k]; return null; };
export const clock = t => { const c = Math.floor(t * 100 + 1e-6), m = Math.floor(c / 6000); return m + ':' + String(Math.floor(c / 100) % 60).padStart(2, '0') + '.' + String(c % 100).padStart(2, '0'); };
export const gap = d => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2);
const RATE = 15, W = 8; // recording: position, attitude, distance along the road
export const pack = a => { const b = new Uint8Array(Float32Array.from(a).buffer); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
export const unpack = s => { const q = atob(s), b = new Uint8Array(q.length); for (let i = 0; i < q.length; i++) b[i] = q.charCodeAt(i); return new Float32Array(b.buffer); };

// where a recorded car was at time t, and when it passed a given point of the road
export function makeTape(run) {
  const D = typeof run.rec === 'string' ? unpack(run.rec) : run.rec, n = D.length / W; let hint = 0;
  return { t: run.t, splits: run.splits, name: run.name,
    pose(t) { const f = clamp(t * RATE, 0, n - 1.001), i = Math.floor(f), k = f - i, a = i * W, b = a + W, L = j => D[a + j] + (D[b + j] - D[a + j]) * k; const s = D[a + 3] * D[b + 3] + D[a + 4] * D[b + 4] + D[a + 5] * D[b + 5] + D[a + 6] * D[b + 6] < 0 ? -1 : 1, q = [3, 4, 5, 6].map(j => D[a + j] + (D[b + j] * s - D[a + j]) * k), l = Math.hypot(...q); return { pos: [L(0), L(1), L(2)], q: q.map(v => v / l), p: L(7) }; },
    when(p) { if (hint >= n - 1 || D[hint * W + 7] > p) hint = 0; while (hint < n - 2 && D[(hint + 1) * W + 7] < p) hint++; const a = D[hint * W + 7], b = D[(hint + 1) * W + 7]; return (hint + clamp((p - a) / Math.max(b - a, 1e-3), 0, 1)) / RATE; } };
}

export function makeRace(T, car, colliders, store, rival) {
  const wrap = d => d > T.L / 2 ? d - T.L : d < -T.L / 2 ? d + T.L : d;
  const X = { phase: 'free', t: 0, p: GRID, left: 0, beat: 1, splits: [], events: [], best: null, tape: null, lost: 0, rev: 0, last: null, runs: 0 };
  let rec = [], hold = null, runs = 0;
  try { const s = JSON.parse(store.get() || 'null'); if (s && s.v === 1 && s.t > 30 && s.splits.length === SPLITS.length) { X.best = s; runs = s.runs || 0; } } catch { X.best = null; }
  const pick = () => { X.tape = X.best ? makeTape({ ...X.best, name: 'your best' }) : rival ? makeTape({ ...rival, name: 'house driver' }) : null; };
  const save = () => { try { store.set(JSON.stringify({ ...X.best, v: 1, runs })); } catch {} };
  pick(); X.runs = runs;
  const line = () => { car.reset(GRID, 0); const x = car.pos[0], z = car.pos[2]; for (let k = 0; k < 300; k++) { stepCar(car, { steer: 0, gas: 0, brake: 0 }, 1 / 480, colliders); still(x, z); } hold = [x, z]; X.t = 0; X.p = GRID; X.splits = []; X.lost = 0; rec = []; X.last = null; };
  const still = (x, z) => { car.pos[0] = x; car.pos[2] = z; car.vel[0] = car.vel[2] = 0; car.w[1] = 0; car.steer = car.steerIn = 0; car.reverse = false; car.gear = 1; for (const w of car.wheels) w.om = 0; };
  X.title = () => { line(); X.phase = 'title'; };
  X.arm = (n = 3, beat = .65) => { car.repair(); line(); X.phase = 'count'; X.left = n; X.beat = beat; X.tick = 0; X.events.push(['count', n]); };
  X.recover = () => { if (X.phase !== 'run') return; car.reset(X.p, 0); X.lost = 0; X.events.push(['back']); };
  X.free = () => { X.phase = 'free'; };
  // one physics step; `inp` is what the player holds down
  X.step = (inp, h) => {
    if (X.phase === 'title' || X.phase === 'count') {
      stepCar(car, { steer: 0, gas: 0, brake: 0 }, h, colliders); still(...hold);
      const want = X.phase === 'count' && inp.gas ? 5600 + 260 * Math.sin(car.time * 38) : car.P.idle; X.rev += (want - X.rev) * h * (want > X.rev ? 6 : 3.2); car.rpm = Math.max(car.P.idle, X.rev); car.throttle = inp.gas && X.phase === 'count' ? .7 : 0;
      if (X.phase === 'count') { X.tick += h; if (X.tick >= X.beat) { X.tick -= X.beat; X.left--; if (X.left > 0) X.events.push(['count', X.left]); else { X.phase = 'run'; X.t = 0; X.events.push(['go']); } } }
      return;
    }
    stepCar(car, inp, h, colliders); if (X.phase !== 'run') return;
    if (rec.length / W <= X.t * RATE) sample();
    X.t += h; const d = wrap(car.s - X.p);
    if (Math.abs(d) < 25) { // progress only counts along the road; jumping across to another stretch does not
      const a = X.p, b = a + d; X.p = b; X.lost = Math.abs(car.d) > 14 ? X.lost + h : 0;
      const gate = X.splits.length < SPLITS.length ? SPLITS[X.splits.length] : FINISH;
      if (a < gate && b >= gate) { const t = X.t - h * (b - gate) / Math.max(b - a, 1e-9); if (gate === FINISH) finish(t); else { X.splits.push(t); X.events.push(['split', X.splits.length, t, X.tape ? t - X.tape.splits[X.splits.length - 1] : null]); } }
    } else X.lost += h;
    if (X.lost > 3) X.recover();
  };
  // samples sit on an even beat, a hair before or after this step
  function sample() { const e = rec.length / W / RATE - X.t; rec.push(...car.pos.map((v, k) => v + car.vel[k] * e), ...car.q, X.p + car.fwd * e); }
  function finish(t) {
    sample(); runs++; X.runs = runs; const old = X.best ? X.best.t : null, was = old === null ? null : medalOf(old), isBest = old === null || t < old; X.t = t;
    X.last = { t, splits: [...X.splits], old, vs: X.tape ? { name: X.tape.name, t: X.tape.t, splits: X.tape.splits } : null, isBest, medal: medalOf(t), newMedal: isBest && medalOf(t) !== was ? medalOf(t) : null, next: nextMedal(t) };
    if (isBest) { X.best = { t, splits: [...X.splits], rec: pack(rec) }; pick(); } if (X.best) save(); X.phase = 'done'; X.events.push(['finish', X.last]);
  }
  X.recording = () => ({ t: X.t, splits: [...X.splits], rec: pack(rec) });
  X.ghost = () => X.phase === 'run' && X.tape && X.t < X.tape.t ? X.tape.pose(X.t) : X.phase === 'count' && X.tape ? X.tape.pose(0) : null;
  X.delta = () => X.phase === 'run' && X.tape && X.p > LINE + 40 ? X.t - X.tape.when(X.p) : null;
  return X;
}
