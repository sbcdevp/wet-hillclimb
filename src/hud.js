// SYSTEM 6 - what is written, and on what. Nothing floats on the picture: big words stand in the forest as painted signs, the clock is a screen bolted to the dash,
// and the pause is written with a finger in the mist on the windscreen. The flat sheet is for loading, before there is a scene, and for the technical views that have no cockpit to write on.
import { LINE, FINISH, SPLITS, MEDALS, clock, gap } from './race.js';
import { INK } from './ui.js';
const $ = s => document.querySelector(s), sat = v => Math.max(0, Math.min(1, v)), bump = (x, w) => Math.exp(-((x / w) ** 2)), out = t => 1 - (1 - sat(t)) ** 3, unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
export function makeHud(ui, web, pad) {
  const way = p => sat((p - LINE) / (FINISH - LINE)), NAME = 'WET HILLCLIMB', WIPE = .62, LEAVE = .5, LIFT = 1.15;
  // the parts of the work before the start, and roughly how much of the time each takes
  const WORK = [['forest', 22], ['car', 26], ['ground', 8], ['scans', web ? 60 : 8], ['leaves', 12], ['paint', 18], ['light', 6]], did = {}, whole = WORK.reduce((a, w) => a + w[1], 0);
  let phase = 'load', was = '', pt = 0, t = 0, step = 0, front = 0, speed = 0, free = false, best = null, tape = 80, climb = 0, num = null, note = null, kept = null, trip = 1, rest = 0, paused = 0, code = 0, sound = true, voice = true, dark = false, spot = null, gate = null, stuck = 0, mist = 0;
  const speak = s => { const e = $('#facts'); if (e.textContent !== s) e.textContent = s; };
  const go = p => { was = phase; phase = p; pt = 0; };
  const H = {
    pad,
    get phase() { return phase; }, get mist() { return mist; },
    profile(T) { const y = Array.from({ length: 160 }, (_, i) => T.roadY(LINE + (FINISH - LINE) * i / 159)), lo = Math.min(...y), hi = Math.max(...y); climb = Math.round(hi - lo); ui.setHill(y.map(v => (v - lo) / (hi - lo)), SPLITS.map(way)); },
    load(k, f) { did[k] = Math.max(did[k] || 0, f); speak('Loading'); step = WORK.reduce((a, w) => a + w[1] * (did[w[0]] || 0), 0) / whole; },
    get arrived() { return front > .995; },
    fail(s) { document.body.classList.add('failed'); speak(s); },
    ready(X, f) { free = f; step = 1; best = X.best && X.best.t; tape = X.tape ? X.tape.t : 0; speak(f ? '' : pad ? 'Wet Hillclimb. Tap to start.' : 'Wet Hillclimb. Press the up arrow to start.'); go(free ? 'free' : 'title'); if (free) was = ''; },
    pause(v, s, w, d) { if (!paused !== !v) rest = 0; paused = v ? 1 : 0; sound = s; voice = w; dark = d; speak(v ? 'Paused' : ''); },
    event(e, X, audio) {
      if (e[0] === 'count') { num = { s: String(e[1]), t: 0, beat: X.beat }; audio.tones([[620, .16]]); }
      else if (e[0] === 'go') { num = { s: 'GO', t: 0, beat: .9, go: true }; audio.tones([[1240, .5]]); }
      else if (e[0] === 'split') { const d = e[3], up = d !== null && d < 0; if (d !== null) code += (up ? 1 : 2) * 4 ** (e[1] - 1); gate = { a: `SPLIT ${e[1]}`, b: d === null ? clock(e[2]) : gap(d), c: d === null ? INK.white : up ? INK.gain : INK.loss, t: 0 }; speak(`Split ${e[1]} ${gate.b}`); audio.tones(up ? [[880, .1], [1320, .18, .1]] : [[700, .1], [560, .18, .1]], .09); }
      else if (e[0] === 'back') { note = { s: 'CLOCK RUNNING', t: 0, len: 2 }; stuck = 0; }
      else if (e[0] === 'finish') { const r = e[1]; kept = r; best = X.best && X.best.t; tape = X.tape ? X.tape.t : 0; speak(`Finished in ${clock(r.t)}. ${r.medal || 'No medal'}.`); audio.tones(r.isBest ? [[660, .16], [880, .16, .15], [1100, .16, .3], [1320, .5, .45]] : [[660, .18], [660, .3, .2]], .1); }
    },
    // time passes here; draw() only looks at the result
    frame(X, dt, car) {
      if (X && X.phase !== phase && phase !== 'load') { if (X.phase === 'count') { note = gate = null; code = 0; stuck = 0; } if (X.phase === 'free') { note = num = gate = null; } go(X.phase); }
      mist += ((paused ? 1 : 0) - mist) * Math.min(1, dt * (paused ? 4.5 : 3.2)); if (mist < .004) mist = 0;
      t += dt; if (paused) { rest += dt; return; } pt += dt; { const gap = sat(step) - front; speed += (Math.min(1.1, Math.max(0, gap) * 5) - speed) * (1 - Math.exp(-dt * 6)); front = step >= 1 && gap < .004 ? 1 : front + Math.max(0, Math.min(gap, speed * dt)); } trip = phase === 'title' && pt > 2 ? trip + dt / 5.5 : -.4; if (trip > 1.25) trip = -.3;
      if (num) { num.t += dt; if (num.t > (num.go ? 1.15 : num.beat + .1)) num = null; } if (note && (note.t += dt) > note.len) note = null; if (gate && (gate.t += dt) > 7) gate = null;
      stuck = car && phase === 'run' && X.t > 3 && car.speed < 1.2 ? stuck + dt : Math.max(0, stuck - dt * 3);
    },
    // V: the car, the track, where the lens is and which way it looks, and whether the dash screen is out of the picture
    draw(X, V) {
      ui.begin(); const { W, H: Hh, u } = ui, S = { W, h: Hh, u, m: Math.max(24 * u, W * .055) };
      if (phase === 'load') loading(S, 0); else if (was === 'load' && pt < LIFT) { const k = pt / LIFT; loading(S, Math.max(.001, k)); }
      if (V) {
        if (phase === 'title') title(V, 1); else if (was === 'title' && phase === 'count' && pt < LEAVE) title(V, 1 - pt / LEAVE); else if (num && (phase === 'run' || phase === 'count')) count(V); else if (gate && phase === 'run') split(V); else if (phase === 'done') result(V, 1); else if (was === 'done' && phase === 'count' && pt < LEAVE && V.car.s > FINISH) result(V, 1 - pt / LEAVE);
        board(X, V.flat); if (mist > 0) misted(V);
        if (V.flat) { ui.on('flat'); if (paused) H.pad || rests(S); else if (phase === 'run' || phase === 'count') corner(S, X); else if (phase === 'title') ui.text(H.pad ? 'TAP TO START' : '↑ START', S.m, Hh - 44 * u, 40 * u, { shade: .5 }); else if (phase === 'done') ui.text(H.pad ? 'TAP FOR ANOTHER' : 'R AGAIN', S.m, Hh - 44 * u, 34 * u, { shade: .5 }); }
        else if (V.bare && paused && !H.pad) { ui.on('flat'); rests(S); }
        if (H.pad && phase !== 'load' && !(was === 'load' && pt < LIFT)) pads(X, V);
      } ui.end();
    } };

  // ---- on the flat sheet
  function loading({ W, h, u }, w) {
    const k = Math.max(u, Math.min(W, h) / 900 * .92), slim = W < h * 1.1, m = W * (slim ? .08 : .10), wide = W - 2 * m, y = h * .64, rows = slim ? NAME.split(' ') : [NAME], fit = Math.min(...rows.map(s => wide / ui.measure(s))) * 10, size = Math.min(fit, h * .34), gapY = size * .22, foot = y - Math.max(30 * k, size * .34);
    const x0 = slim ? m : (W - ui.measure(NAME) * size / 10) / 2, x1 = W - x0, a = sat(1 - w * 5), n = Math.round(front * 100); ui.fill(t, front, rows.map((s, i) => [s, x0, foot - (rows.length - 1 - i) * (size + gapY), size]), w, k); if (a <= 0) return;
    const th = Math.max(2, 2.5 * k); ui.rect(x0, y, x1 - x0, th, INK.white, .16 * a); ui.rect(x0, y, (x1 - x0) * front, th, INK.tape, a);
    const s = 46 * k, by = y + 30 * k + s, q = ui.text(String(n), x0, by, s, { cut: 2, alpha: a }) + 9 * k, z = s * .44; { const o = { cut: 2, alpha: a * .8, weight: .12 }, d = ui.text('0', x0 + q, by - s + z, z, o); const e = ui.text('/', x0 + q + d * .75, by, s * .98, o); ui.text('0', x0 + q + d * .75 + e, by, z, o); }
  }
  function corner({ W, h, u }, X) { const size = 44 * u, x1 = W - 40 * u, y1 = h - 38 * u, w = ui.text(clock(X.t), x1, y1, size, { align: 'right', shade: .55, cut: 2, track: 1.2 }); ui.stage(x1 - w, y1 - size - 22 * u, w, 44 * u, 5 * u, { draw: way(X.p), bed: .34, code, shade: .45 }); const d = X.delta(); if (stuck > 2.2) ui.text('B BACK ON THE ROAD', x1, y1 - size - 84 * u, 17 * u, { align: 'right', color: INK.tape, shade: .6 }); else if (d !== null) ui.text(gap(d), x1 - w, y1 - size - 66 * u, 25 * u, { color: d < 0 ? INK.gain : INK.loss, shade: .55 }); }
  const menu = () => [['P', 'CARRY ON'], ['R', phase === 'free' ? 'RESET THE CAR' : phase === 'title' ? 'START THE RUN' : 'RESTART THE RUN'], ['B', 'BACK ON THE ROAD'], ['M', sound ? 'SOUND IS ON' : 'SOUND IS OFF'], ['C', voice ? 'PACE NOTES ARE ON' : 'PACE NOTES ARE OFF'], ['L', dark ? 'DUSK, BACK TO DAY' : 'DAY, GO TO DUSK'], ['1 2 3 4', 'COCKPIT AND TECHNICAL VIEWS'], ['↑ ↓ ← →', 'ACCELERATE, BRAKE, STEER']];
  function rests({ W, h, u, m }) { ui.rect(0, 0, W, h, INK.night, .72 * out(rest / .2)); const size = Math.min(h * .17, 150 * u); ui.text('PAUSED', m, h * .16 + size, size, { draw: i => sat((rest - i * .045) / .32) }); menu().forEach(([k, s], i) => { const a = out((rest - .15 - i * .04) / .25), y = h * .16 + size + (84 + i * 42) * u; ui.text(k, m, y, 22 * u, { color: INK.tape, alpha: a, space: 2.6 }); ui.text(s, m + 200 * u, y, 19 * u, { thin: true, alpha: a }); }); }

  // ---- on the windscreen: the glass steams over and the words are the places a finger wiped clear
  function misted(V) { ui.on('mist'); ui.rect(0, 0, ui.W, ui.H, [0, 0, 0]); if (H.pad) return; const k = paused ? rest : 9, W1 = [1, 1, 1]; const z = V.fit.k, oy = V.fit.top, ox = 250 + (1 - z) * 120; ui.text('PAUSED', ox, oy + 165 * z, 165 * z, { color: W1, draw: i => sat((k - .18 - i * .07) / .4) * 1.01 }); menu().forEach(([a, s], i) => { const q = j => sat((k - .45 - i * .07 - j * .012) / .3) * 1.01, y = oy + (252 + i * 57) * z; ui.text(a, ox + 330 * z, y, 36 * z, { color: W1, draw: q, cut: 0, space: 2.4 }); ui.text(s, ox + 560 * z, y, 36 * z, { color: W1, draw: q, cut: 0, track: 1.3 }); }); }

  // ---- on the dash screen
  function board(X, blank) {
    ui.on('board'); const { W, H: h } = ui, m = 26, x1 = W - m; ui.rect(0, 0, W, h, [.030, .042, .050]); if (blank) return;
    if (phase === 'title') {
      const beat = .5 + .5 * Math.sin(t * 4.2); if (H.pad) { const w = ui.text('TAP', m, 104, 58, { color: INK.tape, weight: beat * .3 - .1 }); ui.text('TO START', m + w + 26, 104, 58); } else { const w = ui.text('↑', m, 108, 82, { color: INK.tape, weight: beat * .3 - .1 }); ui.text('START', m + w + 28, 108, 82); } ui.rect(m, 134, W - 2 * m, 3, INK.mist, .4);
      const next = MEDALS.slice().reverse().find(([, s]) => !best || best > s), rows = [[best ? 'YOUR BEST' : 'HOUSE DRIVER', best || tape, INK.white]]; if (next) rows.push([next[0].toUpperCase(), next[1], INK[next[0]]]);
      rows.forEach(([a, s, c], i) => { ui.text(a, m, 192 + i * 56, 30, { cut: 2, color: c, track: 1.3 }); if (s) ui.text(clock(s), x1, 192 + i * 56, 36, { cut: 2, align: 'right', color: c, track: 1.2 }); }); ui.text(H.pad ? 'STEER LEFT   PEDALS RIGHT' : '← → STEER   ↓ BRAKE   P KEYS', m, h - 26, 25, { cut: 2, color: INK.mist, track: 1.3 }); return;
    }
    if (phase === 'free') { ui.text('FREE', m, 100, 74); const v = String(Math.round((V0.speed || 0) * 3.6)); ui.text(v, x1 - 92, 100, 74, { align: 'right', cut: 2 }); ui.text('KMH', x1, 100, 28, { align: 'right', cut: 2, color: INK.mist }); ui.stage(m, 270, W - 2 * m, 104, 8, { draw: way(V0.s), bed: .3 }); ui.text(H.pad ? '' : 'R RESET   P KEYS', m, h - 26, 27, { cut: 2, color: INK.mist, track: 1.3 }); return; }
    if (phase === 'done' && kept) {
      const r = kept, all = [...r.splits, r.t], ref = r.vs ? [...r.vs.splits, r.vs.t] : null, legs = ref ? all.map((v, i) => v - ref[i]) : null, cd = legs ? legs.reduce((s, d, i) => s + (d < 0 ? 1 : 2) * 4 ** i, 0) : 0, cw = (W - 2 * m) / 4, beat = .5 + .5 * Math.sin(t * 4.2);
      const w = ui.text(H.pad ? 'TAP' : 'R', m, 84, 58, { color: INK.tape, weight: beat * .3 - .1 }); ui.text('AGAIN', m + w + 20, 84, 58); ui.stage(m, 244, W - 2 * m, 104, 8, { draw: sat(pt / 1.6), bed: .25, code: cd }); all.forEach((v, i) => { const q = i < 3 ? way(SPLITS[i]) : 1; ui.text(legs ? gap(legs[i]) : clock(v), m + cw * (i + 1), 296, 33, { cut: 2, align: 'right', color: legs ? legs[i] < 0 ? INK.gain : INK.loss : INK.white, alpha: out((pt - 1.6 * q) / .3) }); if (i < 3) ui.rect(m + q * (W - 2 * m) - 1.5, 244 - ui.hillAt(q) * 104 - 11, 3, 22, INK.white, .8); });
      ui.text(r.vs ? 'GAP TO ' + (r.vs.name === 'your best' ? 'PREVIOUS BEST' : r.vs.name.toUpperCase()) : '', m, h - 18, 21, { cut: 2, color: INK.mist, track: 1.4 }); return;
    }
    const s = clock(X.t), k = (W - 2 * m) / ui.measure(s.replace(/\d/g, '0'), { cut: 2, track: 1.2 }) * 10; ui.text(s, m, h - 30, k, { cut: 2, track: 1.2 });
    const y0 = h - 30 - k - 34, A = 82, at = q => [m + q * (W - 2 * m), y0 - ui.hillAt(q) * A], p = way(X.p); ui.stage(m, y0, W - 2 * m, A, 9, { draw: p, bed: .30, code }); for (const q of SPLITS.map(way)) { const [x, y] = at(q); ui.rect(x - 1.5, y - 13, 3, 26, INK.white, .85); }
    const g = X.ghost(); if (X.tape && phase === 'run') { const [x, y] = at(g ? way(g.p) : 1); ui.rect(x - 4, y - 20, 8, 40, INK.past); } { const [x, y] = at(p); ui.rect(x - 7, y - 17, 14, 34, INK.tape); }
    const d = X.delta(); if (stuck > 2.2 && !H.pad) { ui.text('B', m, 66, 44, { color: INK.tape, cut: 0 }); ui.text('BACK ON THE ROAD', m + 58, 62, 34, { cut: 2, alpha: .55 + .45 * Math.sin(t * 5) }); } else if (note) ui.text(note.s, m, 64, 36, { cut: 2, color: INK.tape }); else if (d !== null) ui.text(gap(d), m, 72, 52, { cut: 2, color: d < 0 ? INK.gain : INK.loss, alpha: out((X.p - LINE - 40) / 30) });
  }
  // ---- under the thumbs (phones). What can be tapped is noted as it is drawn, so the two never disagree
  function pads(X, V) {
    ui.on('flat'); const P = H.pad, c = ui.W / innerWidth, iw = innerWidth, ih = innerHeight, [st, sr, sb, sl] = P.safe, say = (s, x, y, size, o = {}) => ui.text(s, x * c, y * c, size * c, { cut: 2, shade: .5, ...o }), box = (x, y, w, h, col, a) => ui.rect(x * c, y * c, w * c, h * c, col, a), tap = (code, x, y, w, h) => P.hits.push({ code, x, y, w, h }); P.hits = []; P.menu = paused || phase === 'title' || phase === 'done';
    if (paused) {
      const rows = menu().filter(([k]) => k.length === 1), rh = Math.min(46, (ih - st - sb - 20) / rows.length), x = Math.max(sl + 22, iw * .07), y0 = (ih - rh * rows.length) / 2; ui.rect(0, 0, ui.W, ui.H, INK.night, .35 * out(rest / .25));
      rows.forEach(([k, s], i) => { const a = out((rest - i * .035) / .2), y = y0 + i * rh; box(x, y + rh - 1, Math.min(iw * .6, 420), 1, INK.white, .16 * a); say(s, x, y + rh * .5 + 8, 17, { cut: 0, alpha: a, color: i ? INK.white : INK.tape }); tap({ P: 'KeyP', R: 'KeyR', B: 'KeyB', M: 'KeyM', C: 'KeyC', L: 'KeyL' }[k], 0, y, Math.max(iw * .7, 320), rh); }); return;
    }
    if (ih > iw && phase !== 'run') say('TURN YOUR PHONE', iw / 2, st + 46, 15, { align: 'mid', color: INK.tape });
    { const x = iw - sr - 40, y = st + 16; box(x, y, 5, 18, INK.white, .75); box(x + 11, y, 5, 18, INK.white, .75); tap('KeyP', x - 22, 0, 90, y + 44); }
    if (phase === 'title' || phase === 'done') { tap('Enter', 0, 0, iw, ih); return; }
    if (stuck > 2.2) { say('BACK ON THE ROAD', iw / 2, st + 48, 18, { align: 'mid', cut: 0, color: INK.tape, alpha: .6 + .4 * Math.sin(t * 5) }); tap('KeyB', iw / 2 - 150, 0, 300, st + 74); }
    // the wheel: a short rail under the thumb with the yellow mark of the rim on it
    const r = P.reach, wx = P.held ? P.x0 : sl + 34 + r, wy = P.held ? Math.min(ih - 24, P.y0 + 54) : ih - sb - 34, a = P.held ? .85 : .42; box(wx - r, wy, 2 * r, 2, INK.white, a * .7); box(wx - 1, wy - 5, 2, 12, INK.white, a * .7); box(wx + (P.held ? Math.max(-r, Math.min(r, P.x - P.x0)) : 0) - 5, wy - 11, 10, 24, INK.tape, a + .1); if (!P.held && pads.fresh > 0) say('SLIDE TO STEER', wx, wy - 26, 11, { align: 'mid', alpha: Math.min(1, pads.fresh) });
    // pedals: a bar that lights up when pressed
    const pedal = (name, x, y, w, h, v, col) => { box(x, y, w, h, INK.night, .34); box(x, y + h - 4, w, 4, v ? col : INK.white, v ? 1 : .55); for (let j = 0; j < 3; j++) box(x + 9, y + 12 + j * (h - 40) / 3, w - 18, 2, v ? col : INK.white, v ? .8 : .28); say(name, x + w / 2, y + h - 13, 11, { align: 'mid', color: v ? col : INK.white, shade: 0 }); }, up = ih > iw ? ih * .16 : ih * .30;
    pedal('GAS', iw - sr - 84, ih - sb - up - 104, 64, 98, P.gas, INK.gain); pedal('BRAKE', iw - sr - (ih > iw ? 164 : 248), ih - sb - (ih > iw ? up + 78 : 96), 70, 72, P.brake, INK.loss); if (pads.fresh > 0 && phase === 'run') pads.fresh -= 1 / 60;
  }
  pads.fresh = 6;
  let V0 = { s: 0 };

  // ---- standing in the forest (1 unit = 1 cm)
  const Y = [0, 1, 0], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // a spot in front of the lens: so many metres off, moved right and up by angles; the sign faces the lens and then stays where it is
  const ahead = (V, d, yaw, up, k = 1) => { const f = unit([V.fwd[0], 0, V.fwd[2]]), c = Math.cos(yaw), s = Math.sin(yaw), g = [f[0] * c - f[2] * s, 0, f[2] * c + f[0] * s], n = g.map(v => -v); return { o: [V.cam[0] + g[0] * d, V.cam[1] + up * d, V.cam[2] + g[2] * d], n, x: unit(cross(Y, n)).map(v => v * k), y: Y.map(v => v * k) }; };
  // over the road at a point of the stage, facing whoever comes up it
  const over = (V, s, high, k = 1) => { const T = V.T, a = s - 26, p = [T.lerpA(T.X, s), T.roadY(s) + high, T.lerpA(T.Z, s)], n = unit([T.lerpA(T.X, a) - p[0], 0, T.lerpA(T.Z, a) - p[2]]); return { o: p, n, x: unit(cross(Y, n)).map(v => v * k), y: Y.map(v => v * k) }; };
  const stand = (key, make, glow, thick) => { if (!spot || spot.key !== key) spot = { key, ...make() }; ui.on('sign').place(spot.o, spot.x, spot.y || Y, spot.n, glow, thick); };
  function title(V, stay) {
    stand('title' + (phase === 'title' ? '' : ''), () => ahead(V, 7.6, .075 + V.fit.dx, -.062 - V.fit.dy, V.fit.k), .16, .22); const units = ui.measure(NAME, { space: 5 }), wide = 700, k = wide / units, x0 = -wide / 2, y0 = 70, amp = 118, th = 9, fr = Math.min(sat((pt - .5) / 1.3) + (phase === 'title' ? 0 : 1), 1) * (phase === 'title' ? 1 : stay);
    ui.stage(x0, y0, wide, amp, th, { draw: fr }); const xs = [], foot = th * .5 + 8, hy = x => y0 - ui.hillAt((x - x0) / wide) * amp;
    ui.text(NAME, x0, 0, k * 10, { space: 5, cut: 0, ride: (x, adv) => { const e = (hy(x + adv * 1.5) - hy(x - adv * .5)) / (adv * 2), l = Math.hypot(1, e), c = 1 / l, s = e / l; let y = 1e9; for (let j = 0; j <= 8; j++) { const q = adv * j / 8; y = Math.min(y, hy(x + q) - e * q); } xs.push((x - x0) / wide); return [x + s * foot, y - c * foot, c, s]; }, draw: j => sat((fr * 1.18 - (xs[j] ?? 0)) / .17), weight: j => .26 * bump((xs[j] ?? 0) + .035 - trip, .055) });
  }
  function count(V) {
    stand('count', () => ahead(V, 9.5, .03 + V.fit.dx, -.035 - V.fit.dy, V.fit.k), .20, .34); const n = num, gone = n.go ? sat((n.t - .62) / .45) : sat((n.t - n.beat + .06) / .12);
    ui.text(n.s, 0, 100, n.go ? 200 : 215, { align: 'mid', cut: 0, color: n.go ? INK.tape : INK.white, draw: i => (n.go ? out(n.t / .24 - i * .2) : sat(n.t / (n.beat * .8))) * (1 - gone) });
  }
  function split(V) {
    const g = gate; if (!g.at) g.at = V.car.s + V.car.speed * 1.75 + 12; stand('split' + g.a, () => over(V, g.at, 3.0), .30, .22);
    ui.text(g.b, 0, 0, 165, { align: 'mid', cut: 0, color: g.c, draw: i => sat((g.t - i * .05) / .34) }); ui.text(g.a, 0, -192, 46, { align: 'mid', cut: 2, track: 1.4 });
  }
  function result(V, stay) {
    const r = kept; if (!r) return; stand('done', () => over(V, FINISH + 112, 1.75 - V.fit.dy * 5, V.fit.k), .24, .26); const k = pt < LEAVE && phase !== 'done' ? stay : 1, T = phase === 'done' ? pt : 9;
    ui.text(clock(r.t), 0, 0, 158, { align: 'mid', cut: 0, draw: i => sat((T - .15 - i * .07) / .5) * k, weight: i => .26 * bump(T - .85 - i * .06, .12) });
    const a = r.medal ? r.medal.toUpperCase() : 'NO MEDAL', b = r.isBest ? r.old ? (r.old - r.t).toFixed(2) + ' FASTER' : 'FIRST TIME' : '+' + (r.t - r.old).toFixed(2) + ' TO YOUR BEST', wa = ui.measure(a) * 5.6, wb = ui.measure(b, { cut: 2, track: 1.3 }) * 3.6, x0 = -(wa + wb + 46) / 2;
    ui.text(a, x0, 84, 56, { cut: 0, color: r.medal ? INK[r.medal] : INK.white, draw: i => sat((T - .7 - i * .06) / .4) * k }); ui.text(b, x0 + wa + 46, 84, 36, { cut: 2, track: 1.3, color: r.isBest && r.old ? INK.gain : INK.white, draw: () => sat((T - 1) / .4) * 1.01 * k });
    if (r.next) ui.text((r.t - r.next[1]).toFixed(2) + ' TO ' + r.next[0].toUpperCase(), 0, 142, 30, { cut: 2, track: 1.4, align: 'mid', draw: () => sat((T - 1.3) / .4) * 1.01 * k });
  }
  H.where = c => { V0 = c; }; return H;
}
