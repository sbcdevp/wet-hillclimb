import { makeTrack, clamp } from './track.js';
import { makeCar, stepCar, autopilot, CAR } from './physics.js';
import { makeAnim, M4, WIPE, wiperAngle } from './anim.js';
import { planting, gatePosts } from './world.js';
import { makeCrew, openUp, inSlices, breath } from './prep.js';
import { BAKED } from './baked.js';
import { isPhone, makeTouch, settle } from './touch.js';
import { makeNotes } from './notes.js';
import { makeSpray } from './spray.js';
import { slideFor } from './cockpit.js';
import { makeRace, LINE, SPLITS, FINISH, GRID } from './race.js';
import { RIVAL } from './rival.js';
import { openGpu, makeUi } from './ui.js';
import { makeHud } from './hud.js';
import { makeRenderer } from './render.js';
import { makeAudio } from './audio.js';

const $ = s => document.querySelector(s), qs = new URLSearchParams(location.search), H = 1 / 480;
let hud = null;
// phones carry fewer small plants: each one stands up to a shorter distance
const thin = p => { for (const s of p.small) for (let i = 0; i < s.n; i++) { const f = s.far[i], n = Math.max(12, Math.floor(f * .62)), o = i * 8 + 6; s.far[i] = n; s.D[o] = s.D[o] - Math.floor(s.D[o]) + n; } };
async function boot() {
  // helpers set off first; the loading screen follows as soon as there is a graphics card to draw it on
  const crew = makeCrew(HELPER), jobs = { car: crew.run('car', CAR), ground: crew.run('ground'), noise: crew.run('noise') }; Object.values(jobs).forEach(j => j.catch(() => {}));
  const [dev, B] = await Promise.all([openGpu(), openUp(BAKED)]), ui = makeUi($('#ui'), dev, B.type), T = makeTrack(), phone = isPhone(qs), touch = phone ? makeTouch(c => press(c), () => woken()) : null; let press = () => {}, woken = () => {}; hud = makeHud(ui, WEB, touch); hud.profile(T); const tell = hud.load; tell('forest', 0); jobs.car.then(() => tell('car', 1)); jobs.ground.then(() => tell('ground', 1));
  let ready = false, seen = performance.now(); const beat = () => { if (ready) return; const n = performance.now(); hud.frame(null, Math.min(.1, (n - seen) / 1000)); seen = n; hud.draw(null); requestAnimationFrame(beat); }; beat(); document.body.classList.add('up');
  const planted = inSlices(planting(T), f => tell('forest', f)).then(p => { if (phone) thin(p); tell('forest', 1); return p; }), R = await makeRenderer($('#scene'), T, planted, CAR, tell, dev, ui, crew, jobs, B, phone), plants = await planted, spray = makeSpray(T), notes = makeNotes(T, 60, 1959), car = makeCar(T), anim = makeAnim(), audio = makeAudio(); crew.close();
  const keys = {}; let auto = true, paused = false, held = false, acc = 0, last = 0, idle = 0, slow = 0, frames = 0, calm = 0, wait = 4, pin = false; const SMALL = .6;
  // drawn size (width, share of it for the outdoors, which is rebuilt from several frames). It climbs while the frames keep time and steps back when they do not, below 1600 only if the game would really stutter: a sharp picture comes first; a step that failed twice is not tried again
  const SIZES = phone ? [[560, 1], [660, 1], [780, 1], [900, 1], [1060, 1], [1240, 1], [1440, 1]] : [[1000, 1], [1160, 1], [1360, 1], [1600, 1], [1920, .75], [2240, .66], [2560, .6]], fails = SIZES.map(() => 0); let size = phone ? 2 : 3, avg = 1 / 60; const setSize = k => { size = k; R.scale = SIZES[k][0]; if (!pin) R.upscale = SIZES[k][1]; frames = 0; slow = 0; calm = 0; avg = 1 / 60; }, more = () => size + 1 < SIZES.length && fails[size + 1] < 2 && SIZES[size][0] < innerWidth * devicePixelRatio;
  R.scale = SIZES[size][0]; const start = +(qs.get('s') || 60); car.reset(start, 24);
  // the race: off for the tests and for ?free, which just drives
  const free = ['test', 's', 'free'].some(k => qs.has(k)), posts = gatePosts(T, [[LINE], ...SPLITS.map(s => [s]), [FINISH]]), solid = (x, z) => { const near = posts.filter(p => Math.abs(p.x - x) < 4 && Math.abs(p.z - z) < 4), o = plants.colliders(x, z); return near.length ? [...o, ...near] : o; };
  const store = { get: () => localStorage.getItem('wet-hillclimb'), set: v => localStorage.setItem('wet-hillclimb', v) }, race = makeRace(T, car, solid, store, RIVAL); if (!free) { race.title(); auto = false; }
  const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
  const rest = v => { paused = v; audio.pause(v); hud.pause(v, audio.on, audio.voice, R.dusk); }; R.spray = spray; let said = -1, light = 1, splat = 0;
  press = (code, repeat = false) => { const e = { code, repeat };
    if (paused && (e.code === 'KeyR' || e.code === 'KeyB' || e.code === 'Backspace' || e.code === 'Enter')) { rest(false); if (e.code === 'Enter') return; }
    if ((race.phase === 'title' && (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Enter' || e.code === 'KeyR')) || (race.phase === 'done' && e.code === 'Enter')) { if (!e.repeat) { audio.start(); race.arm(race.phase === 'title' ? 5 : 3, race.phase === 'title' ? .9 : .65); } }
    if (map[e.code]) { keys[map[e.code]] = true; if (auto) auto = false; audio.start(); }
    else if (e.repeat) return; else if (e.code === 'KeyR') { if (race.phase === 'free') { car.repair(); plants.restore(); car.reset(car.s, 0); } else if (race.phase !== 'title') { audio.start(); race.arm(3); } } else if (e.code === 'KeyB' || e.code === 'Backspace') race.recover(); else if (e.code === 'KeyM') { audio.toggle(); if (paused) rest(true); } else if (e.code === 'KeyC') { audio.voice = !audio.voice; if (paused) rest(true); } else if (e.code === 'KeyL') { R.dusk = !R.dusk; if (paused) rest(true); } else if (e.code === 'KeyU') { pin = true; R.upscale = R.upscale < 1 ? 1 : SMALL; } else if (e.code === 'KeyP' || e.code === 'Escape') rest(!paused); else if (/^Digit[1-4]$/.test(e.code)) { R.mode = +e.code[5] - 1; audio.start(); }
  }; addEventListener('keydown', e => { if (map[e.code]) e.preventDefault(); press(e.code, e.repeat); });
  let full = false; woken = () => { audio.start(); if (!full) { full = true; settle(); } }; if (phone) addEventListener('visibilitychange', () => { if (document.hidden && race.phase === 'run' && !paused) rest(true); });
  addEventListener('keyup', e => { if (map[e.code]) keys[map[e.code]] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; }); addEventListener('pointerdown', () => audio.start());
  // past the line he rolls up to the board with his time on it and stops there, as at a real stage end
  const pullUp = () => { const left = FINISH + 112 - 12.5 * Math.max(1, innerWidth / innerHeight / 1.85, 1.5 / Math.max(.93, innerWidth / innerHeight)) - car.s, i = autopilot(car, .4), want = Math.sqrt(Math.max(0, 9.5 * left)); if (left < .6 || (left < 6 && car.fwd < .5)) return { steer: 0, gas: 0, brake: 1, hold: true }; if (car.fwd > want) return { steer: i.steer, gas: 0, brake: clamp((car.fwd - want) * .5 + .45, 0, 1), hold: true }; return car.fwd > 9 ? { ...i, gas: 0 } : { ...i, gas: Math.max(i.gas * .6, .25), brake: 0 }; };
  const input = () => race.phase === 'done' ? pullUp() : auto ? autopilot(car) : touch && touch.used && !(keys.left || keys.right || keys.up || keys.down) ? { steer: touch.steer, gas: touch.gas, brake: touch.brake } : { steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), gas: keys.up ? 1 : 0, brake: keys.down ? 1 : 0 };
  // the co-driver reads each bend early enough to act on it, and never one that is already behind
  const coach = () => { if (race.phase !== 'run') { said = -1; return; } const at = car.s + car.speed * 2.7 + 14; for (let i = Math.max(said + 1, 0); i < notes.length; i++) { if (notes[i].s > at) break; said = i; if (notes[i].s > car.s + car.speed * .7) { audio.say(notes[i].text); break; } } };
  // what comes up from the road lands on the glass too
  const dirt = dt => { spray.step(dt, car); const [a, b, c2, d] = car.wheels, side = (a.pool + a.grass) - (b.pool + b.grass) > 0 ? -1 : 1, v = Math.min(1.3, car.speed / 24); splat += dt * v * v * (car.splash * 130); while (splat > 1) { splat--; R.water.burst(2, side); if (Math.random() < .10) R.water.mud(1, side, .7); } if (car.speed > 7 && Math.random() < dt * v * 26 * Math.max(a.grass, b.grass)) R.water.mud(1 + Math.random() * 3 | 0, side); const g = R.dusk ? 0 : 1; if (R.day !== g) { light += Math.sign(g - light) * dt / 3.5; light = clamp(light, 0, 1); R.day = light < .004 ? 0 : light > .996 ? 1 : light * light * (3 - 2 * light); } };
  const advance = dt => { acc += dt; while (acc >= H) { race.step(input(), H); acc -= H; } anim.step(car, dt); plants.tick(dt); coach(); dirt(dt); for (const e of race.events.splice(0)) { hud.event(e, race, audio); if (e[0] === 'back' || (e[0] === 'count' && race.phase === 'count' && race.tick === 0)) { R.fresh(); if (e[0] === 'count') { plants.restore(); spray.clear(); R.water.clean(); } } } hud.frame(race, dt, car); const g = race.ghost(); R.ghost = g ? { m: M4.qt(g.q, g.pos), a: race.phase === 'count' ? .0 : Math.min(1, race.t / 1.5) } : null; R.orbit += dt * .22;
    if (car.pos[1] < T.ground(car.pos[0], car.pos[2]) - 4 || M4.qt(car.q, [0, 0, 0])[5] < .1 || Math.abs(car.d) > 26 || !isFinite(car.pos[0])) { idle += dt; if (idle > 1.5 || !isFinite(car.pos[0])) { if (race.phase === 'run') race.recover(); else car.reset(isFinite(car.s) ? car.s : 60, 0); idle = 0; } } else idle = 0; };
  // everything is fitted to the shape of the window: the screen slides along the dash, signs and mist writing move into the part of the glass that is in view
  const fitFor = a => { const hx = (a >= 1.5 ? .767 : .767 * Math.max(.62, a / 1.5)) / .000938, top = Math.max(0, 459.5 - hx / a - 34), cut = Math.max(0, 1500 - (818 + hx - 26)); return { k: Math.min(1, (1100 - cut) / 1100, (430 - top) / 430), dy: top * .62 * .000938, dx: -cut * .5 * .000938, top: 200 + top * 1.62 }; };
  const words = () => { const m = M4.mul(M4.qt(car.q, car.pos), anim.camM), a = innerWidth / innerHeight; hud.where(car); hud.draw(race, { car, T, cam: [m[12], m[13], m[14]], fwd: [-m[8], -m[9], -m[10]], fit: fitFor(a), flat: R.mode === 1, bare: R.mode === 2 }); R.slide = slideFor(a); R.mist = R.mode === 0 || R.mode === 3 ? hud.mist : 0; };
  const draw = dt => { words(); const p = car.pos; car.pos = [0, 1, 2].map(k => p[k] + car.vel[k] * acc); R.frame(car, anim, dt); car.pos = p; audio.update(car, anim, R); };
  const loop = t => { const dt = clamp((t - last) / 1000, 0, .05); last = t; if (paused && !held) { anim.park += (WIPE.a0 - wiperAngle(anim.t) - anim.park) * (1 - Math.exp(-dt * 7)); anim.wiper = wiperAngle(anim.t) + anim.park; anim.wiperVel = 0; hud.frame(race, dt); words(); const p = car.pos; car.pos = [0, 1, 2].map(k => p[k] + car.vel[k] * acc); R.frame(car, anim, 0); car.pos = p; } else if (!held && !document.hidden) { advance(dt); draw(dt); if ((frames += dt * 60) > 90) { const u = 1 - Math.exp(-dt * 1.21); /* by the clock, so a slow machine is helped just as soon */ slow += ((dt > (size > 3 ? .024 : .036) ? 1 : 0) - slow) * u; avg += (dt - avg) * u; calm = avg < (size < 3 ? .026 : .0175) && slow < .08 ? calm + dt : 0; if ((slow > .6 || (size > 3 && avg > .0187)) && size > 0) { fails[size]++; wait = Math.min(60, wait * 2); setSize(size - 1); } else if (calm > wait && more()) setSize(size + 1); } } requestAnimationFrame(loop); };
  // deterministic hook for the visual hill-climb tests
  window.rally = { plants, race, hud, T, car, anim, R, audio, keys, setAuto: v => { auto = v; }, seek(s, v = 24, settle = 2) { race.free(); car.repair(); plants.restore(); car.reset(s, v); auto = true; for (let k = 0; k < settle * 60; k++) { advance(1 / 60); R.water.step(1 / 60, car.speed, anim.wiper, 0); } }, shot(dt = 1 / 60) { for (let i = 0; i < 40; i++) { advance(1 / 60); draw(1 / 60); } return R.dev.queue.onSubmittedWorkDone(); }, tick(dt) { advance(dt); draw(dt); }, skip(sec) { for (let k = 0; k < sec * 60; k++) { advance(1 / 60); R.water.step(1 / 60, car.speed, anim.wiper, 0); } }, hold() { held = true; }, ui, rest, touch, press: c => press(c), pic: () => { words(); R.frame(car, anim, 0); } };
  // the first pictures are drawn behind the loading screen, so that what the wiper uncovers is already moving
  if (!qs.has('test')) { for (let k = 0; k < 4; k++) { advance(1 / 60); draw(1 / 60); await dev.queue.onSubmittedWorkDone(); tell('light', (k + 1) / 4); await breath(); } for (const a = performance.now(); !hud.arrived && performance.now() - a < 1500;) await breath(); }
  ready = true; document.body.classList.add('ready'); hud.ready(race, free); if (qs.has('test')) held = true; else requestAnimationFrame(t => { last = t; loop(t); });
}
boot().catch(e => { console.error(e); if (hud) hud.fail(e.message); else { document.body.classList.add('failed'); $('#facts').textContent = e.message; } });
