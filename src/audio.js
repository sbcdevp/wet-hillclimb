// SYSTEM 4 - sound, synthesised sample by sample from physics state. The DSP is a plain class so the tests can render it offline.
export const DSP_SRC = `
class RallyDSP {
  constructor(sr) { this.sr = sr; this.ph = 0; this.s = { rpm: 1100, load: 0, gas: 0, speed: 0, slip: 0, grass: 0, wheel: 0, ratio: 5, shift: 0, limit: 0, hit: 0, wip: 0, bump: 0, crash: 0, crunch: 0, brush: 0, shards: 0, splash: 0, wood: 0, roof: 0 }; this.t = { ...this.s }; this.cy = [1, .86, .95, .80]; this.pu = [0, 0, 0, 0]; this.n = 0; this.seed = 1; this.d1 = new Float32Array(4096); this.d2 = new Float32Array(4096); this.w = 0; this.gp = 0; this.gp2 = 0; this.pop = 0; this.drop = 0; this.stone = 0; this.tin = 0; this.grit = 0; this.eb = new Float32Array(16384); this.ew = 0; this.sf = 900; this.wph = 0; this.jit = 0;
    this.f = { ex1: this.bp(118, 1.1), ex2: this.bp(228, 1.6), ex3: this.bp(455, 1.7), ex4: this.bp(760, 2.2), ex5: this.bp(1650, 1.1), hiss: this.bp(2300, .55), road: this.bp(170, .6), wind: this.bp(520, .4), rain: this.bp(3600, .7), rain2: this.bp(1350, 1.5), sq: this.bp(980, 5), st: this.bp(1900, 3), wi: this.bp(780, 2), lp: this.lpf(5600), lpr: this.lpf(5600), hum: this.bp(58, 1.5), c1: this.bp(150, .7), c2: this.bp(620, .8), c3: this.bp(1900, 1.1), gl: this.bp(5200, 7), gl2: this.bp(3700, 9), br: this.bp(2900, .45), sp1: this.bp(640, .5), sp2: this.bp(2100, .5), rf: this.bp(410, 3), rf2: this.bp(1180, 4), ar: this.bp(520, 1.6), ec: this.lpf(1900), sub: this.bp(82, .9), sub2: this.bp(66, .8) }; }
  bp(f, q) { const w = 2 * Math.PI * f / this.sr, a = Math.sin(w) / (2 * q), k = 1 / (1 + a); return { b: a * k, a1: -2 * Math.cos(w) * k, a2: (1 - a) * k, x1: 0, x2: 0, y1: 0, y2: 0 }; }
  lpf(f) { return { k: 1 - Math.exp(-2 * Math.PI * f / this.sr), a: 0, b: 0 }; }
  B(f, x) { const y = f.b * (x - f.x2) - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y; return y; }
  L(f, x) { f.a += (x - f.a) * f.k; f.b += (f.a - f.b) * f.k; return f.b; }
  r() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return this.seed / 2147483648; }
  run(Lo, Ro) {
    const s = this.s, t = this.t, sr = this.sr, f = this.f, G = RallyDSP.GAIN;
    for (let i = 0; i < Lo.length; i++) {
      for (const k of ['rpm', 'load', 'gas', 'speed', 'slip', 'grass', 'wheel', 'wip']) s[k] += (t[k] - s[k]) * .0009; s.ratio = t.ratio;
      const n = this.r(), n2 = this.r(); this.n += (n - this.n) * .12;
      // four-cylinder firing order, each pot with its own strength and a little cycle-to-cycle scatter
      this.ph += s.rpm / 120 / sr; if (this.ph >= 1) { this.ph -= 1; this.jit = this.r() * .10; if (t.gas < .1 && s.rpm > 4200 && Math.abs(this.r()) < .16) this.pop = 1; }
      const q = this.ph * 4, c = q | 0, x = q - c, on = .30 + .70 * Math.max(0, s.load) , cut = t.limit || t.shift ? .18 : 1;
      const pr = Math.exp(-x * (5.5 - 2.6 * on)) * (1 - Math.exp(-x * 60)), pulse = (pr - .30) * (this.cy[c] + this.jit) * on * cut, burst = n * pr * pr * on * cut;
      this.pop *= .9968; const pp = this.pop * n2 * this.pop * .9;
      let e = pulse * 1.7 + burst * .55 + pp; const w = this.w = (this.w + 1) & 4095, a = this.d1[(w - (sr / 236 | 0)) & 4095], b = this.d2[(w - (sr / 151 | 0)) & 4095]; this.d1[w] = e - a * .52; this.d2[w] = e + b * .42; e = e * .55 + a * .45 + b * .30; e = Math.tanh(e * (1.4 + 1.5 * on));
      const br = .55 + .45 * s.rpm / 7000, ex = this.B(f.sub, e) * G.b0 + this.B(f.ex1, e) * G.b0 + this.B(f.ex2, e) * G.b1 + this.B(f.ex3, e) * G.b2 + this.B(f.ex4, e) * G.b3 * br + this.B(f.ex5, e + burst * .6) * G.b4 * br;
      // straight-cut gears: tooth mesh of the engaged pair and of the final drive, louder under torque either way
      this.gp += s.rpm / 60 * 7 / sr; this.gp %= 1; this.gp2 += s.wheel / 6.28318 * 41 / sr; this.gp2 %= 1; const lo = .25 + Math.abs(s.load), wh = (Math.sin(6.28318 * this.gp) + .4 * Math.sin(12.566 * this.gp + 1)) * .035 * lo + (Math.sin(6.28318 * this.gp2) + .35 * Math.sin(12.566 * this.gp2)) * .030 * lo * Math.min(1, s.speed / 12);
      const v = Math.min(1.3, s.speed / 32), v2 = v * v;
      const road = this.B(f.sub2, n) * v * 1.2 * G.low + this.B(f.road, n) * v * .55 * (1 + s.grass * 2.2) + this.B(f.hiss, n2) * v2 * .34 * G.hiss * (1 - s.grass * .5) + this.B(f.wind, n) * v2 * .26;
      const sl = Math.max(0, Math.min(1.6, s.slip - .9)) * (1 - s.grass) * Math.min(1, s.speed / 8), sq = this.B(f.sq, n + Math.sin(this.gp2 * 40)) * sl * .40;
      if (Math.abs(n) > 1 - .0022 * (1 + v)) this.drop = .4 + .6 * Math.abs(n2); this.drop *= .988; const rain = this.B(f.rain, n * (.055 + this.drop * .5)) * .5 * G.hiss + this.B(f.rain2, n2 * this.drop) * .30;
      if (Math.abs(n2) > 1 - .0011 * v * (.25 + s.grass * 9)) this.stone = 1; this.stone *= .982; const st = this.B(f.st, n * this.stone) * .9;
      const wi = this.B(f.wi, n) * s.wip * .10; t.hit *= .9992; t.bump *= .9985; const th = this.B(f.hum, n * 6) * (t.hit * 5 + t.bump * 1.6) + n * t.hit * t.hit * .35;
      // sheet metal folding, glass, branches dragging along the doors
      s.crash += (t.crash - s.crash) * .004; s.crunch += (t.crunch - s.crunch) * .003; s.brush += (t.brush - s.brush) * .002; s.shards += (t.shards - s.shards) * .002; let wr = 0; if (s.crash + s.crunch + s.brush + s.shards > .002) { if (Math.abs(n2) > .985) this.tear = .3 + Math.abs(n) * .7; this.tear = (this.tear || 0) * .9965; if (Math.abs(n) > .9992) this.ting = 1; this.ting = (this.ting || 0) * .994; const me = n * (s.crash * s.crash * 1.6 + s.crunch * this.tear * 1.5); wr = this.B(f.c1, me) * 3.2 + this.B(f.c2, me) * 1.7 + this.B(f.c3, me * this.tear) * 1.3 + (this.B(f.gl, n2 * this.ting) * 2.2 + this.B(f.gl2, n * this.ting) * 1.6) * s.shards + this.B(f.br, n2 * (.4 + .6 * this.drop)) * s.brush * .8; }
      // water thrown at the arches, stones rattling under the floor, big drops drumming on bare roof metal
      s.splash += (t.splash - s.splash) * .003; s.wood += (t.wood - s.wood) * .0004; s.roof += (t.roof - s.roof) * .0004; wr += (this.B(f.sp1, n) * 1.5 + this.B(f.sp2, n2) * .8) * s.splash * (.6 + .4 * this.drop) * .9;
      if (Math.random() * sr < 170 * s.grass * v) this.grit = .4 + .6 * Math.abs(n2); this.grit *= .972; wr += this.B(f.ar, n2 * this.grit) * s.grass * v * 5.5; if (Math.random() * sr < 26) this.tin = .3 + .7 * Math.abs(n); this.tin *= .985; wr += (this.B(f.rf, n * this.tin) * 2.6 + this.B(f.rf2, n2 * this.tin) * 1.1) * s.roof;
      // the forest answers: trunks close by throw the engine back, open ground does not
      { const e = this.eb, k = this.ew = (this.ew + 1) & 16383, r1 = e[(k - (sr * .043 | 0)) & 16383], r2 = e[(k - (sr * .071 | 0)) & 16383], r3 = e[(k - (sr * .113 | 0)) & 16383], ref = r1 * .5 + r2 * .38 + r3 * .3; e[k] = this.L(f.ec, ex * G.engine + wr * .5) + ref * .30; wr += ref * s.wood * 1.15; }
      const m = ex * G.engine + wh * G.whine + (road + st + rain + wi) * G.air + sq * .5 + th * .5 + wr, y = Math.tanh(this.L(f.lp, m) * 1.25), z = Math.tanh(this.L(f.lpr, m * .94 + rain * .12 - wh * .2) * 1.25); Lo[i] = y * .62; Ro[i] = z * .62;
    }
  }
}
RallyDSP.GAIN = { b0: 0.286, b1: 0.745, b2: 0.924, b3: 1.342, b4: 0.743, engine: 0.511, whine: 0.654, air: 1.882, low: 1.682, hiss: 0.392 };
`;
export function makeAudio() {
  let ctx, node, gain, muted = false, resting = false, lastShift = 0, lastComp = 0;
  const A = {
    async start() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; } ctx = new AudioContext({ latencyHint: 'interactive' });
      const src = DSP_SRC + `registerProcessor('rally', class extends AudioWorkletProcessor { constructor() { super(); this.d = new RallyDSP(sampleRate); this.port.onmessage = e => { const h = this.d.t.hit, b = this.d.t.bump; Object.assign(this.d.t, e.data); this.d.t.hit = Math.max(h, e.data.hit); this.d.t.bump = Math.max(b, e.data.bump); }; } process(_, o) { this.d.run(o[0][0], o[0][1] || new Float32Array(128)); return true; } });`;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); try { await ctx.audioWorklet.addModule(url); } catch { await ctx.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent(src)); }
      node = new AudioWorkletNode(ctx, 'rally', { numberOfInputs: 0, outputChannelCount: [2] }); gain = ctx.createGain(); gain.gain.value = 0; gain.gain.linearRampToValueAtTime(muted ? 0 : 1, ctx.currentTime + .4); node.connect(gain).connect(ctx.destination);
    },
    // clean tones for the start clock and the splits: [frequency, length, delay]
    tones(list, v = .12) { if (!ctx || muted || ctx.state !== 'running') return; for (const [f, d, at = 0] of list) { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .006); g.gain.setValueAtTime(v, t + d * .6); g.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + d + .02); } },
    toggle() { muted = !muted; if (muted && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); A.level(); },
    pause(v) { resting = v; if (v && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); A.level(); },
    level() { if (gain) gain.gain.setTargetAtTime(muted || resting ? 0 : 1, ctx.currentTime, .03); },
    get on() { return !muted; },
    voice: true,
    // the co-driver: a voice of the computer itself, on the machine, nothing sent anywhere. Without one he stays silent
    say(text) { if (!A.voice || muted || resting || !ctx || typeof speechSynthesis === 'undefined') return; const all = speechSynthesis.getVoices().filter(v => v.localService && /^en/i.test(v.lang)), v = ['Daniel', 'Oliver', 'Arthur', 'Jamie', 'Samantha', 'Alex'].map(n => all.find(x => x.name.startsWith(n))).find(Boolean) || all[0]; if (!v) return; if (speechSynthesis.pending) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = 1.22; u.pitch = .94; u.volume = .95; A.last = text; if (gain) { u.onstart = () => gain.gain.setTargetAtTime(muted || resting ? 0 : .62, ctx.currentTime, .05); u.onend = u.onerror = () => A.level(); } speechSynthesis.speak(u); },
    state(c, a, r) { const comp = Math.max(...c.wheels.map(w => Math.abs(w.vel))); const b = Math.max(0, comp - .55) * .5; return { rpm: c.rpm, load: c.load, gas: c.throttle, speed: c.speed, slip: Math.max(...c.wheels.map(w => w.contact ? w.slip : 0)), grass: c.wheels.reduce((s, w) => s + w.grass, 0) / 4, wheel: Math.abs(c.wheels[2].om), ratio: c.P.gears[c.gear - 1], crash: c.crash, crunch: c.crunch, brush: c.brush, shards: c.shards, splash: c.splash, wood: r ? r.wood : 0, roof: r ? 1 : 0, shift: c.shiftT > 0 ? 1 : 0, limit: c.limiter, hit: c.hit > .05 ? Math.min(1, c.hit) : 0, bump: Math.min(1, b + (c.shiftT > 0 ? .22 : 0)), wip: Math.min(1, Math.abs(a.wiperVel) / 5) }; },
    update(c, a, r) { if (node) node.port.postMessage(A.state(c, a, r)); },
    get running() { return ctx && ctx.state; },
  };
  return A;
}
