// SYSTEM 3f - what the wheels throw up: water out of the puddles, mud off the verge, leaves out of a hedge.
import { rng, clamp } from './track.js';
import { qrot } from './physics.js';
export const MAXP = 700;
export function makeSpray(T) {
  const R = rng(5150), P = [], data = new Float32Array(MAXP * 12), owed = [0, 0, 0, 0]; let leaf = 0;
  const add = (p, v, size, kind, life) => { if (P.length >= MAXP) P.shift(); P.push({ p, v, size, kind, life, t: 0, seed: R() }); };
  const step = (dt, c) => {
    const f = qrot(c.q, [0, 0, -1]), r = qrot(c.q, [1, 0, 0]), sp = c.speed;
    c.wheels.forEach((w, i) => { if (!w.contact || sp < 5) return; const pool = w.pool || 0, mud = w.grass, sg = i & 1 ? 1 : -1; owed[i] += dt * ((pool * 200 + 9) * Math.min(1.4, sp / 20) + mud * 90 * Math.min(1, sp / 14)); const g = [w.hx, w.ground + .05, w.hz];
      while (owed[i] > 1) { owed[i]--; const m = R() < mud * .8, wet = pool > .2 && !m, out = sg * (wet ? 1.2 + R() * 4.2 : .3 + R() * 1.6), up = wet ? .8 + R() * 3.6 * Math.min(1, sp / 22) : .4 + R() * 2.2, k = i < 2 ? .72 : .5; // thrown sideways and up, dragged along by the car
        add(g.map((v, q) => v + r[q] * sg * .12 + f[q] * (R() - .3) * .5), [0, 1, 2].map(q => c.vel[q] * k * (.8 + .3 * R()) + r[q] * out + (q === 1 ? up : 0)), m ? .018 + R() * .05 : wet ? .10 + R() * .22 : .14 + R() * .2, m ? 1 : wet ? 0 : 3, m ? 1.1 : wet ? .7 : .55); } });
    leaf += dt * (c.brush || 0) * 160; while (leaf > 1) { leaf--; const a = [(R() - .5) * 1.7, .1 + R() * .9, -1.9 - R() * .6], q = qrot(c.q, a); add(c.pos.map((v, k) => v + q[k]), c.vel.map((v, k) => v * (.35 + R() * .5) + (R() - .5) * 3 + (k === 1 ? 2.2 : 0)), .02 + R() * .035, 2, 1.6); }
    for (let i = P.length - 1; i >= 0; i--) { const o = P[i]; o.t += dt; const drag = [2.1, .5, 1.6, 3][o.kind], gr = [5.5, 9.8, 2.2, 1][o.kind], e = Math.exp(-dt * drag); for (let k = 0; k < 3; k++) { o.v[k] *= e; o.p[k] += o.v[k] * dt; } o.v[1] -= gr * dt; if (o.t > o.life || (o.kind !== 3 && o.v[1] < 0 && o.t > .15 && o.p[1] < T.roadY(c.s) - 3)) P.splice(i, 1); }
    P.forEach((o, i) => { const a = o.t / o.life, k = i * 12, grow = o.kind === 0 ? 1 + a * 2.2 : o.kind === 3 ? 1 + a * 4 : 1; data[k] = o.p[0]; data[k + 1] = o.p[1]; data[k + 2] = o.p[2]; data[k + 3] = o.size * grow; data[k + 4] = o.v[0]; data[k + 5] = o.v[1]; data[k + 6] = o.v[2]; data[k + 7] = o.kind; data[k + 8] = o.seed; data[k + 9] = o.kind === 0 ? .50 * (1 - a) * Math.min(1, o.t * 30) : o.kind === 3 ? .13 * (1 - a) : clamp((1 - a) * 4, 0, 1); });
  };
  return { step, data, clear() { P.length = 0; }, get n() { return P.length; } };
}
