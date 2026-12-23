// LETTERS, BARS AND THE STAGE LINE - one set of shapes, laid on four things: signs standing in the forest, the screen on the dash, the mist on the windscreen, and (only while loading or in odd window shapes) a flat sheet on top.
import { kern } from './type.js';
const SHAPES = /* wgsl */`
struct I { org: vec4f, box: vec4f, cel: vec4f, col: vec4f, k: vec4f, m: vec4f }
@group(GRP) @binding(11) var<storage, read> inst: array<I>;
@group(GRP) @binding(12) var sheet: texture_2d<f32>;
@group(GRP) @binding(13) var smpU: sampler;
@group(GRP) @binding(14) var<storage, read> hill: array<f32>;
// how far along the road this spot is: neighbours on another strip, or past the end of a loop, have no say
fn along(uv: vec2f) -> f32 { let f = uv - .5; let b = floor(f); let r = f - b; let g = textureGather(3, sheet, smpU, (b + 1.) / 1024.); let near = select(select(g.w, g.z, r.x > .5), select(g.x, g.y, r.x > .5), r.y > .5);
  let w = vec4f((1. - r.x) * r.y, r.x * r.y, r.x * (1. - r.y), (1. - r.x) * (1. - r.y)) * step(abs(g - near), vec4f(.10)); return dot(g, w) / max(dot(w, vec4f(1.)), 1e-4); }
fn hillAt(x: f32) -> f32 { let f = clamp(x, 0., 1.) * 159.; let i = u32(min(f, 158.)); return mix(hill[i], hill[i + 1u], f - f32(i)); }
fn sector(c: f32, x: f32, base: vec3f) -> vec4f { let k = select(select(select(3., 2., x < hill[162]), 1., x < hill[161]), 0., x < hill[160]); let v = floor(c / pow(4., k)) % 4.;
  if (v == 1.) { return vec4f(GAIN, 1.); } if (v == 2.) { return vec4f(LOSS, 1.); } return vec4f(base, 1.); }
struct P { c: vec3f, a: f32, under: f32 }
// colour and cover of one shape; g = screen pixels to one unit of the layer
fn ink(n: I, q: vec2f, g: f32) -> P {
  let S = length(n.org.zw) * g; var a = 0.; var c = n.col.rgb; var under = 0.; let kind = n.k.x;
  if (kind == 0.) {
    let uv = n.cel.xy + clamp(q * n.cel.zw, vec2f(.5), n.cel.zw - .5); var t = textureSampleLevel(sheet, smpU, uv / 1024., 0.); if (n.k.y < 1.3) { t.a = along(uv); } let d = (max(min(t.r, t.g), min(max(t.r, t.g), t.b)) - .5) * RAMP;
    let on = clamp((n.k.y * .8 - t.a) * 36., 0., 1.); a = clamp((d + n.k.z) * S + .5, 0., 1.) * mix(n.m.y, 1., on); c = mix(TAPE, c, clamp((n.k.y * 1.3 - t.a - .02) * 7., 0., 1.)); if (n.k.y >= 1.3) { c = n.col.rgb; }
    under = smoothstep(-.68, .1, d) * n.k.w * mix(n.m.y, 1., on);
  } else if (kind == 1.) { a = 1.; }
  else {
    let W = n.box.z; let H = n.box.w; let x = (q.x * W - n.cel.y) / (W - 2. * n.cel.y); let L = W - 2. * n.cel.y; let y = (1. - q.y) * H - n.cel.y; let A = H - 2. * n.cel.y; let sl = (hillAt(x + .004) - hillAt(x - .004)) * A / (L * .008);
    let e = abs(y - hillAt(x) * A) / sqrt(1. + sl * sl); let ends = clamp(min(x, 1. - x) * L * g + .5, 0., 1.); let w = n.cel.x * .5; let line = clamp((w - e) * g + .5, 0., 1.) * ends; let on = clamp((n.k.y - x) * L * g + .5, 0., 1.);
    a = line * mix(n.m.y, 1., on); let s = sector(n.cel.z, x, c); c = mix(c, s.rgb, on); let tl = (n.cel.w - x) * 14.; if (n.cel.w > 0. && tl > 0.) { c = mix(c, TAPE, exp(-tl) * on); } under = smoothstep(w + 7., w, e) * n.k.w * ends;
  }
  return P(c, a, under);
}`;
const FLAT = /* wgsl */`
struct U { res: vec2f, piv: vec2f, time: f32, a: f32, b: f32, c: f32 }
@group(0) @binding(0) var<uniform> G: U;
struct O { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) i: u32 }
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> O {
  let n = inst[i]; let c = vec2f(f32(v & 1u), f32(v >> 1u)); let l = vec2f(n.box.x + c.x * n.box.z, n.box.y - c.y * n.box.w);
  let p = n.org.xy + l.x * n.org.zw + l.y * vec2f(n.org.w, -n.org.z); var o: O; o.pos = vec4f(p.x / G.res.x * 2. - 1., 1. - p.y / G.res.y * 2., 0., 1.); o.q = c; o.i = i; return o;
}
fn hash(x: f32) -> f32 { return fract(sin(x * 91.7) * 43758.5); }
fn rub(x: f32) -> f32 { let i = floor(x); let f = x - i; return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f)); }
// a wiper blade takes the layer away: it turns about a point below the screen, and the rubber leaves streaks behind it
fn blade(p: vec2f, w0: f32) -> f32 {
  if (w0 == 0.) { return 1.; } let w = abs(w0); let d = p - G.piv; let r = length(d) / G.res.y; let a = atan2(-d.y, d.x) / 3.14159; let lag = rub(r * 34.) * .05 + rub(r * 190.) * .035;
  let e = 1.04 - w * 1.2 + lag * smoothstep(0., .12, w); let left = clamp((e - a) * 90. + .5, 0., 1.); return select(left, 1. - left, w0 < 0.); // a negative stroke uncovers instead
}
@fragment fn fs(i: O) -> @location(0) vec4f {
  let n = inst[i.i]; let p = ink(n, i.q, 1.);
  let v = blade(i.pos.xy, n.m.x) * n.col.a; return vec4f(p.c * p.a, p.a + p.under * (1. - p.a)) * v;
}`;
// loading: the name fills with water, seen through a wet windscreen. At the end one flies through a letter into the game
const FILL = /* wgsl */`
struct K { res: vec2f, k: f32, n: f32, t: f32, front: f32, w: f32, u: f32, top: f32, foot: f32, piv: vec2f, g: array<array<vec4f, 2>, 16> }
@group(0) @binding(0) var<uniform> G: K;
@group(0) @binding(12) var sheet: texture_2d<f32>;
@group(0) @binding(13) var smpU: sampler;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.); }
fn h2(p: vec2f) -> f32 { var q = fract(p * vec2f(.1031, .1030)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x * 7.31); }
fn vn(p: vec2f) -> f32 { let i = floor(p); let f = p - i; let u = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2f(1., 0.)), u.x), mix(h2(i + vec2f(0., 1.)), h2(i + 1.), u.x), u.y); }
// how deep inside a letter this spot is, in tenths of the letter height; below zero outside
fn name(p: vec2f) -> f32 { var d = -.68; for (var i = 0; i < i32(G.n); i++) { let a = G.g[i][0]; let q = (p - a.xy) / a.zw; if (any(q < vec2f(0.)) || any(q > vec2f(1.))) { continue; } let c = G.g[i][1]; let t = textureSampleLevel(sheet, smpU, (c.xy + clamp(q * c.zw, vec2f(.5), c.zw - .5)) / 1024., 0.); d = max(d, (max(min(t.r, t.g), min(max(t.r, t.g), t.b)) - .5) * RAMP); } return d; }
struct D { n: vec2f, r: f32, m: f32 } // which way the drop bulges here, its size in pixels, how much of it is here
fn still(p: vec2f, s: f32, seed: f32) -> D { let c = p / s; let i = floor(c); let a = h2(i + seed); let b = h2(i + seed + 31.7); let e = h2(i + seed + 77.1); let life = fract(G.t * (.05 + .07 * b) + a); let r = (.09 + .19 * e * e) * smoothstep(0., .10, life); let v = c - i - .5 - (vec2f(a, b) - .5) * .5; let l = length(v * vec2f(1., .88)); return D(v / max(r, .001), r * s, smoothstep(r, r - 1.3 / s, l) * step(.58, h2(i + seed + 5.)) * smoothstep(1., .85, life)); }
// a drop that sticks, lets go and runs, and leaves small beads behind it
fn runner(p: vec2f, s: f32, seed: f32) -> D {
  let H = 6.; let col = floor(p.x / s); let a = h2(vec2f(col, seed)); let y0 = p.y / (s * H) - G.t * (.10 + .12 * a) + a * 7.; let row = floor(y0); let b = h2(vec2f(col, row + seed)); let e = h2(vec2f(row, col + seed + 9.)); if (e < .35) { return D(vec2f(0.), 1., 0.); }
  let T = G.t * .8 + b * 6.283; let fall = .56 + .26 * sin(T + sin(T + .6 * sin(T))); let wig = (b - .5) * .42 + .07 * sin(p.y / s * 1.7 + b * 40.); let q = vec2f(p.x / s - col - .5 - wig, (y0 - row - fall) * H); let r = .13 + .09 * e; let v = q * vec2f(1., select(1., .72, q.y < 0.)); let head = smoothstep(r, r - 1.3 / s, length(v)); if (head > 0.) { return D(v / r, r * s, head); }
  let up = -q.y; let j = floor(p.y / s * 3.4); let bq = vec2f(q.x + (h2(vec2f(j, col)) - .5) * .06, (fract(p.y / s * 3.4) - .5) / 3.4); let br = (.025 + .055 * h2(vec2f(col, j + seed))) * smoothstep(3.2, .2, up) * step(.1, up); return D(bq / max(br, .001), br * s, smoothstep(br, br - 1.3 / s, length(bq)) * step(.004, br));
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let u = G.u; let t = G.t; let go = smoothstep(0., .22, G.w); let z = exp(G.w * G.w * 5.1); let p0 = G.piv + (fc.xy - mix(G.piv, G.res * .5, smoothstep(0., .8, G.w))) / z;
  // rain on the glass: every drop is a small lens and shows what is on its other side
  var o = D(vec2f(0.), 1., 0.); if (go < 1.) { let a = still(fc.xy, 58. * u, 3.); let b = still(fc.xy + 11., 30. * u, 60.); let c = runner(fc.xy, 92. * u, 2.); let d = runner(fc.xy + 40. * u, 60. * u, 8.); if (b.m > 0.) { o = b; } if (a.m > 0.) { o = a; } if (d.m > 0.) { o = d; } if (c.m > 0.) { o = c; } o.m *= 1. - go; }
  let l2 = min(dot(o.n, o.n), 1.); let p = p0 - o.n * o.r * (1.5 + 1.8 * l2) * o.m; let d = name(p); let S = G.k * z; let cov = clamp(d * S + .5, 0., 1.);
  // water: waves on top, light dancing inside
  let H = G.foot - G.top; let calm = smoothstep(1., .93, G.front); let x = p.x / H; let wave = (sin(x * 7. + t * 2.3) * .5 + sin(x * 12.7 - t * 3.1) * .28 + (vn(vec2f(x * 5. - t * .7, t * .8)) - .5) * .9) * H * .028 * calm; let lev = mix(G.foot + H * .06, G.top - H * .08, G.front) + wave; let deep = p.y - lev; let wet = clamp(deep + .5, 0., 1.);
  let cq = vec2f(x * 5.5, p.y / H * 7.); let w1 = vec2f(vn(cq + vec2f(t * .5, 3.)), vn(cq + vec2f(9., -t * .45))) * 1.5; let ca = pow(1. - abs(vn(cq * 1.3 + w1 + t * .22) * 2. - 1.), 5.) + .6 * pow(1. - abs(vn(cq * 2.3 - w1 - t * .3) * 2. - 1.), 6.);
  let dk = clamp(deep / H, 0., 1.); var water = mix(vec3f(.78, .87, .90), vec3f(.26, .43, .52), pow(dk, .7)) + vec3f(.55, .62, .60) * ca * (.30 + .35 * dk); water = mix(water, WHITE, smoothstep(.90, 1., G.front)); let rim = smoothstep(.42, .0, d); water += vec3f(.20, .24, .25) * rim * calm;
  let line = exp(-abs(deep) / (1.6 * u)) + .30 * exp(-max(deep, 0.) / (9. * u)) * step(0., deep); var ink = mix(vec3f(.050, .068, .078) + vec3f(.25, .31, .34) * smoothstep(.22, .02, d), water, wet); ink = mix(ink, TAPE * 1.05, clamp(line, 0., 1.) * calm * smoothstep(0., .02, G.front));
  // the dark behind, lit by what is in the letters
  let mid = vec2f(G.res.x * .5, mix(G.foot, G.top, .5 * G.front)); let e = (p - mid) / vec2f(G.res.x * .52, G.res.y * .42); let air = vn(p / (260. * u) + vec2f(t * .12, -t * .05)) * .6 + vn(p / (110. * u) - vec2f(t * .16, 0.)) * .4; var c = vec3f(.022, .032, .039) + vec3f(.055, .085, .100) * exp(-dot(e, e) * 1.7) * (.25 + .75 * G.front) * (.5 + air);
  c += TAPE * .10 * exp(-abs(p.y - lev) / (20. * u)) * smoothstep(-.68, -.1, d) * calm; c = mix(c, ink, cov);
  if (o.m > 0.) { let n = o.n; c *= mix(1., mix(1.12, .50, l2 * l2), o.m); let big = smoothstep(1.5 * u, 7. * u, o.r); c += (vec3f(.13, .18, .205) * (smoothstep(-.1, 1., n.y) * l2 + .10) * (.45 + .55 * big) + vec3f(.62, .70, .74) * big * smoothstep(.26, .08, length(n - vec2f(-.36, -.42)))) * o.m; }
  c += (h2(fc.xy + fract(t) * 61.) - .5) / 220.; let hole = cov * go; return vec4f(max(c, vec3f(0.)), 1.) * (1. - hole) * (1. - smoothstep(.90, 1., G.w));
}`;
// signs: thick painted letters standing in the rain. Same light, fog, puddle reflections and raindrops as the trees around them
export const SIGN = /* wgsl */`
struct S { X: vec4f, Y: vec4f, N: vec4f, O: vec4f, m: vec4f } // m: shapes, slices, thickness, own light
@group(1) @binding(10) var<uniform> B: S;
struct SO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) i: u32, @location(2) @interpolate(flat) k: f32, @location(3) wp: vec3f, @location(4) l: vec2f, @location(5) L: vec3f }
@vertex fn vsSign(@builtin(vertex_index) v: u32, @builtin(instance_index) ii: u32) -> SO {
  let cnt = u32(B.m.x); let i = ii % cnt; let k = f32(ii / cnt); let n = inst[i]; let c = vec2f(f32(v & 1u), f32(v >> 1u)); let l = vec2f(n.box.x + c.x * n.box.z, n.box.y - c.y * n.box.w); let p = n.org.xy + l.x * n.org.zw + l.y * vec2f(n.org.w, -n.org.z);
  var o: SO; o.wp = B.O.xyz + B.X.xyz * p.x - B.Y.xyz * p.y - B.N.xyz * (k / max(B.m.y - 1., 1.) * B.m.z); o.pos = G.vp * vec4f(o.wp, 1.); o.q = c; o.i = i; o.k = k; o.l = p; o.L = lit(o.wp, normalize(B.N.xyz + vec3f(0., .7, 0.)), 3.); return o;
}
@fragment fn fsSign(i: SO) -> FO {
  let n = inst[i.i]; let g = 1. / max(length(vec2f(length(dpdx(i.l)), length(dpdy(i.l)))) * .7071, 1e-4); let p = ink(n, i.q, g); let cov = u32(floor(clamp(p.a, 0., 1.) * n.col.a * 4. + .5)); if (cov == 0u) { discard; }
  let v = i.wp - G.cam.xyz; let d = length(v); var c = p.c * p.c; // painted sheet: grime, rain running down the face, a lit skin inside
  let run = nl(vec2f(i.l.x * .021, i.l.y * .0016 - G.cam.w * .10)).r; let dirt = nl(i.l * .0031).g; c *= (.70 + .30 * smoothstep(.2, .7, dirt)); let sheen = smoothstep(.56, .74, run);
  if (i.k > .5) { c *= .16 + .05 * dirt; } let r = reflect(v / d, B.N.xyz); var o = c * (i.L * .95 + B.m.w * select(1., .25, i.k > .5)); if (i.k < .5) { o += sky(normalize(vec3f(r.x, abs(r.y) + .25, r.z))) * i.L * (.018 + .07 * sheen); }
  var f: FO; f.c = vec4f(fog(o, d, v / d), d); f.m = (1u << cov) - 1u; return f;
}`;
const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255);
// colours come from the car: white of the livery, the yellow tape on the wheel, the red of the helmet
export const INK = { white: rgb('#edf2f3'), mist: rgb('#a9b7bc'), tape: rgb('#ffc01f'), gain: rgb('#6fe7a2'), loss: rgb('#ff5b3d'), past: rgb('#a6d8ff'), night: rgb('#06090b'), ace: rgb('#a5e4ff'), gold: rgb('#f7c63a'), silver: rgb('#d3dde2'), bronze: rgb('#df9560') };
export async function openGpu() { const ad = navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (!ad) throw new Error('This game needs WebGPU, and this browser does not offer it. A recent Chrome, Edge or Safari will run it (on an iPhone: iOS 26 or later).'); return ad.requestDevice(); }
export function makeUi(canvas, dev, F) {
  const v3 = c => `vec3f(${c.map(v => v.toFixed(4)).join(', ')})`, fill = (c, g) => c.replace(/GRP/g, g).replace(/GAIN/g, v3(INK.gain)).replace(/LOSS/g, v3(INK.loss)).replace(/TAPE/g, v3(INK.tape)).replace(/WHITE/g, v3(INK.white)).replace(/RAMP/g, (F.range / F.px).toFixed(5));
  const fmt = navigator.gpu.getPreferredCanvasFormat(), ctx = canvas.getContext('webgpu'), MAX = 256, N = 24, Q = dev.queue; ctx.configure({ device: dev, format: fmt, alphaMode: 'premultiplied' });
  const B = GPUBufferUsage, hb = dev.createBuffer({ size: 656, usage: B.STORAGE | B.COPY_DST }), smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const tex = dev.createTexture({ size: [F.size, F.size], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); Q.writeTexture({ texture: tex }, F.data, { bytesPerRow: F.size * 4 }, [F.size, F.size]); const sheet = tex.createView();
  const m = dev.createShaderModule({ label: 'ui', code: fill(SHAPES + FLAT, 0) }), one = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const mk = format => dev.createRenderPipeline({ label: 'ui', layout: 'auto', vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format, blend: { color: one, alpha: one } }] }, primitive: { topology: 'triangle-strip' } });
  // each layer is a list of shapes and the size of the sheet they are written on. board and mist are corners of the cabin's own texture
  const layer = (W, H, at, pipe, ubSize = 32) => { const a = { W, H, at, pipe, n: 0, buf: new Float32Array(MAX * N), ub: dev.createBuffer({ size: ubSize, usage: B.UNIFORM | B.COPY_DST }), ib: dev.createBuffer({ size: MAX * N * 4, usage: B.STORAGE | B.COPY_DST }) }; if (pipe) a.bg = dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: entries(a, 0) }); return a; };
  const entries = (a, b) => [{ binding: b, resource: { buffer: a.ub } }, { binding: 11, resource: { buffer: a.ib } }, { binding: 12, resource: sheet }, { binding: 13, resource: smp }, { binding: 14, resource: { buffer: hb } }], inside = mk('rgba8unorm');
  const dm = dev.createShaderModule({ label: 'fill', code: fill(FILL, 0) }), dp = dev.createRenderPipeline({ label: 'fill', layout: 'auto', vertex: { module: dm, entryPoint: 'vs' }, fragment: { module: dm, entryPoint: 'fs', targets: [{ format: fmt }] } }), du = dev.createBuffer({ size: 560, usage: B.UNIFORM | B.COPY_DST }), dg = dev.createBindGroup({ layout: dp.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: du } }, { binding: 12, resource: sheet }, { binding: 13, resource: smp }] }); let sky = null;
  const L = { flat: layer(0, 0, null, mk(fmt)), board: layer(640, 352, [1024, 0], inside), mist: layer(1846, 1024, [0, 1024], inside), sign: layer(0, 0, null, null, 80) }; let cur = L.flat, into = null, hill = null; const val = (v, i) => typeof v === 'function' ? v(i) : v;
  const put = (org, box, cel, col, al, k, w) => { if (cur.n < MAX && al > .002) cur.buf.set([...org, ...box, ...cel, ...col, al, ...k, ...w, 0, 0], cur.n++ * N); };
  // the thickest spot of a letter, where there is room to fly through: place in its box, and how thick
  const hearts = new Map(), heart = a => { if (!hearts.has(a)) { let b = [.5, .5, -1]; for (let j = 0; j < a.H; j++) for (let i = 0; i < a.W; i++) { let m = 255; for (const [x, y] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) { const X = i + x, Y = j + y; if (X < 0 || Y < 0 || X >= a.W || Y >= a.H) { m = 0; break; } const o = ((Math.floor(a.v) + Y) * F.size + Math.floor(a.u) + X) * 4, [r, g, l] = [F.data[o], F.data[o + 1], F.data[o + 2]]; m = Math.min(m, Math.max(Math.min(r, g), Math.min(Math.max(r, g), l))); } if (m > b[2]) b = [(i + .5) / a.W, (j + .5) / a.H, m]; } hearts.set(a, [b[0], b[1], b[2] / 255]); } return hearts.get(a); };
  const U = {
    W: 0, H: 0, u: 1, type: F, wipe: 0, clear: false,
    begin() { const r = Math.min(2, devicePixelRatio || 1, sky ? 2000 / canvas.clientWidth : 9), w = Math.max(1, Math.round(canvas.clientWidth * r)), h = Math.max(1, Math.round(canvas.clientHeight * r)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; U.clear = false; } L.flat.W = w; L.flat.H = h; for (const k in L) L[k].n = 0; sky = null; U.on('flat'); },
    // the name on the loading screen. lines: [text, x, foot, size]; w: how far one has flown through it
    fill(t, front, lines, w, u) {
      const g = []; let best = 1e9, piv = [U.W / 2, U.H / 2]; for (const [s, x, y, size] of lines) { const k = size / 10; let X = x, p = ''; for (const c of s) { if (c === ' ') { X += 4.2 * k; p = ''; continue; } const a = F.cuts[0][c]; X += kern(p, c) * k; const r = [X + a.x * k, y - a.y * k, a.w * k, a.h * k]; g.push([...r, a.u, a.v, a.W, a.H]); const [i, j, q] = heart(a), at = [r[0] + i * r[2], r[1] + j * r[3]], far = Math.hypot(at[0] - U.W / 2, at[1] - U.H / 2) / U.W - q; if (far < best) { best = far; piv = at; } X += (a.adv + .9) * k; p = c; } }
      const k = lines[0][3] / 10, d = new Float32Array(140); d.set([U.W, U.H, k, g.length, t, front, w, u, lines[0][2] - lines[0][3], lines.at(-1)[2], ...piv]); g.forEach((a, i) => d.set(a, 12 + i * 8)); sky = d;
    },
    on(k) { cur = L[k]; U.W = cur.W; U.H = cur.H; U.u = k === 'flat' ? Math.min(U.W / 1600, U.H / 900) : 1; U.wipe = 0; return U; },
    inside(t) { into = t.createView(); },
    // where the sign stands: centre, its right, its up, the way it faces; one unit of the layer = 1 cm. glow = light of its own
    place(o, x, y, z, glow = .2, thick = .16) { L.sign.where = new Float32Array([...x.map(v => v * .01), 0, ...y.map(v => v * .01), 0, ...z, 0, ...o, 0, 0, 7, thick, glow]); },
    get sign() { const a = L.sign; if (!a.n || !a.where) return 0; a.where[16] = a.n; Q.writeBuffer(a.ub, 0, a.where); Q.writeBuffer(a.ib, 0, a.buf, 0, a.n * N); return a.n * 7; },
    signCode: fill(SHAPES + SIGN, 1), signGroup: layout => dev.createBindGroup({ layout, entries: entries(L.sign, 10) }),
    setHill(ys, marks) { hill = ys; Q.writeBuffer(hb, 0, Float32Array.from([...ys, ...marks, 0])); },
    hillAt(x) { const f = Math.max(0, Math.min(1, x)) * 159, i = Math.min(158, Math.floor(f)); return hill[i] + (hill[i + 1] - hill[i]) * (f - i); },
    get hasHill() { return !!hill; },
    // width in units of a tenth of the letter height
    measure(s, o = {}) { const G = F.cuts[o.cut ?? (o.thin ? 1 : 0)], tr = o.track ?? (o.thin ? 1.7 : .9); let x = 0, p = ''; for (const c of s) { if (c === ' ') { x += o.space ?? 4.2; p = ''; continue; } const g = G[c]; if (!g) { console.error('no letter for ' + c); continue; } x += kern(p, c) + g.adv + tr; p = c; } return Math.max(0, x - tr); },
    // size is the height of a capital in pixels, (x, y) the foot of the first letter; most options may be functions of the letter's index
    text(s, x, y, size, o = {}) {
      if (!o.thin && o.cut === undefined && size < 36 * U.u) o = { ...o, cut: 2, track: 1.2 }; const G = F.cuts[o.cut ?? (o.thin ? 1 : 0)], tr = o.track ?? (o.thin ? 1.7 : .9), k = size / 10, w = U.measure(s, o) * k; let X = x - (o.align === 'right' ? w : o.align === 'mid' ? w / 2 : 0), p = '', i = 0;
      for (const c of s) { if (c === ' ') { X += (o.space ?? 4.2) * k; p = ''; continue; } const g = G[c]; if (!g) continue; X += kern(p, c) * k; const at = o.ride ? o.ride(X, g.adv * k) : [X, y + (val(o.dy, i) || 0), 1, 0]; put([at[0], at[1], at[2] * k, at[3] * k], [g.x, g.y, g.w, g.h], [g.u, g.v, g.W, g.H], val(o.color, i) || INK.white, val(o.alpha, i) ?? 1, [0, (val(o.draw, i) ?? 1) * 1.3, val(o.weight, i) || 0, o.shade || 0], [U.wipe, val(o.bed, i) || 0]); X += (g.adv + tr) * k; p = c; i++; }
      return w;
    },
    rect(x, y, w, h, color, alpha = 1) { put([x, y, 1, 0], [0, 0, w, h], [0, 0, 0, 0], color, alpha, [1, 1, 0, 0], [U.wipe, 0]); },
    // the stage from the side: (x, y) is its low corner. code: four base-4 digits, one per sector (1 gained, 2 lost)
    stage(x, y, w, h, thick, o = {}) { const m = thick + 10; put([x - m, y - h - m, 1, 0], [0, 0, w + 2 * m, h + 2 * m], [thick, m, o.code || 0, o.spark || 0], o.color || INK.white, o.alpha ?? 1, [2, o.draw ?? 1, 0, o.shade || 0], [U.wipe, o.bed || 0]); },
    end() {
      const e = dev.createCommandEncoder(); let any = false; const run = (a, view, load) => { Q.writeBuffer(a.ub, 0, new Float32Array([a.W, a.H, a.W * .5, a.H * 1.12, 0, 0, 0, 0])); if (a.n) Q.writeBuffer(a.ib, 0, a.buf, 0, a.n * N); const g = e.beginRenderPass({ colorAttachments: [{ view, loadOp: load, storeOp: 'store', clearValue: [0, 0, 0, 0] }] }); if (a === L.flat && sky) { Q.writeBuffer(du, 0, sky); g.setPipeline(dp); g.setBindGroup(0, dg); g.draw(3); } if (a.at) g.setViewport(...a.at, a.W, a.H, 0, 1); if (a.n) { g.setPipeline(a.pipe); g.setBindGroup(0, a.bg); g.draw(4, a.n); } g.end(); any = true; };
      if (L.flat.n || sky || !U.clear) { U.clear = !L.flat.n && !sky; run(L.flat, ctx.getCurrentTexture().createView(), 'clear'); } if (into) for (const a of [L.board, L.mist]) if (a.n) run(a, into, 'load'); if (any) Q.submit([e.finish()]);
    } };
  return U;
}
