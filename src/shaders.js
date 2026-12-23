// SYSTEM 3c - WGSL
const COMMON = /* wgsl */`
diagnostic(off, derivative_uniformity);
struct Globals { vp: mat4x4f, pvp: mat4x4f, cam: vec4f, right: vec4f, up: vec4f, fwd: vec4f, vel: vec4f, p: vec4f, res: vec4f, hz: vec4f, hvp: mat4x4f, lp: vec4f, lr: vec4f, lf: vec4f };
@group(0) @binding(0) var<uniform> G: Globals;   // cam.w time | p: openness, speed, mode, exposure | res: w h, texture bias when the world is drawn smaller | right.w up.w: sub-pixel shift, fwd.w: 1 = start history afresh | hvp: last frame's camera
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var noiseT: texture_2d<f32>;
@group(0) @binding(3) var atlasT: texture_2d<f32>;
@group(0) @binding(4) var smpC: sampler;
@group(0) @binding(5) var gCol: texture_2d_array<f32>;   // scans: asphalt gravel litter straw
@group(0) @binding(6) var gNrm: texture_2d_array<f32>;
@group(0) @binding(7) var clothT: texture_2d_array<f32>; // linen suit suede leather : nx ny lum
@group(0) @binding(8) var envT: texture_2d<f32>;
@group(0) @binding(9) var giT: texture_2d_array<f32>;    // baked light field: near the ground, 7 m up, bounce colour
fn h11(x: f32) -> f32 { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
fn h21(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn sat(x: f32) -> f32 { return clamp(x, 0., 1.); }
fn nz(p: vec2f) -> vec4f { return textureSampleBias(noiseT, smp, p, G.res.z); }
fn nl(p: vec2f) -> vec4f { return textureSampleLevel(noiseT, smp, p, 0.); }
const HAZE = vec3f(.355, .395, .42);
// time of day: lr.w = 1 full daylight, 0 the last blue light
fn dusk() -> vec3f { return mix(vec3f(.060, .082, .125), vec3f(1.), G.lr.w); }
// the two headlamps: a wide flat beam with a hot middle, a little yellow. lp = between them, lp.w and lf.w = what is left of the left and right one
fn beam(p: vec3f) -> vec4f { let c0 = p - G.lp.xyz; let f0 = dot(c0, G.lf.xyz); if (f0 < 0. || f0 > 130. || dot(c0, c0) > f0 * f0 * 4.5 + 2.) { return vec4f(0.); } var s = 0.; var L = vec3f(0.); let up = cross(G.lr.xyz, G.lf.xyz); for (var k = 0; k < 2; k++) { let pw = select(G.lp.w, G.lf.w, k == 1); let v = p - G.lp.xyz - G.lr.xyz * (f32(k) * 1.1 - .55); let f = dot(v, G.lf.xyz); if (f < .15 || pw < .01) { continue; } let ax = dot(v, G.lr.xyz) / f; let ay = dot(v, up) / f; let d2 = dot(v, v);
  let i = pw * (exp(-ax * ax * 9. - (ay + .012) * (ay + .012) * 75.) + .20 * exp(-ax * ax * 1.8 - ay * ay * 11.)) * 150. / (d2 + 75.) * smoothstep(.15, .9, f); s += i; L -= v * i / sqrt(d2); } return vec4f(L / max(s, 1e-4), s); }
// the same light seen as glow in the mist: both lamps as one
fn glow(p: vec3f) -> f32 { let v = p - G.lp.xyz; let f = dot(v, G.lf.xyz); if (f < .3) { return 0.; } let d2 = dot(v, v); let up = cross(G.lr.xyz, G.lf.xyz); let ax = dot(v, G.lr.xyz) / f; let ay = dot(v, up) / f; return (G.lp.w + G.lf.w) * (exp(-ax * ax * 8. - ay * ay * 60.) + .20 * exp(-ax * ax * 1.8 - ay * ay * 11.)) * 150. / (d2 + 75.) * smoothstep(.3, .9, f); }
const LAMP = vec3f(1.06, .96, .74);
fn sky(d: vec3f) -> vec3f {
  let e = max(d.y, 0.); let cl = nl(d.xz / (e + .28) * .035 + G.cam.w * .0004).r;
  var c = mix(vec3f(.80, .86, .91), vec3f(.52, .575, .63), sat(e * 1.5)) * (.80 + .36 * cl);
  let az = atan2(d.x, d.z) / 6.28318; // two foggy ridges of forest behind everything
  let r1 = .115 + .16 * (nl(vec2f(az * 2., .13)).r - .4) + .010 * (nl(vec2f(az * 22., .53)).g - .5);
  let r2 = .035 + .10 * (nl(vec2f(az * 3., .71)).r - .4) + .016 * (nl(vec2f(az * 34., .33)).g - .5);
  c = mix(c, vec3f(.40, .45, .485), smoothstep(.006, -.004, d.y - r1) * .8);
  return mix(c, vec3f(.24, .275, .29), smoothstep(.005, -.004, d.y - r2) * .85) * dusk();
}
fn fog(c: vec3f, dist: f32, dir: vec3f) -> vec3f { let f = 1. - exp(-pow(dist * .0050, 1.35)); return mix(c, (HAZE * dusk()) * mix(.70, 1.20, G.p.x) * (1. + .5 * sat(dir.y * 3.)), f); }
// light arriving at a point: sky seen past hills and trees, leaning to the open side, plus what the surroundings send back
fn lit(p: vec3f, n: vec3f, h: f32) -> vec3f { let uv = (p.xz - G.hz.xy) * G.hz.zw; let m = mix(textureSampleLevel(giT, smpC, uv, 0, 0.).rgb, textureSampleLevel(giT, smpC, uv, 1, 0.).rgb, sat(h / 7.)); let b = textureSampleLevel(giT, smpC, uv, 2, 0.).rgb * .2; let o = m.x * m.x * .55 + m.x * .62;
  let hb = beam(p); return (vec3f(.95, .99, 1.04) * max(o * (.62 + .50 * n.y) + dot(m.yz * 2. - 1., n.xz) * .85, .02) + b * (1.9 - .8 * n.y) * (1.1 - .6 * m.x)) * dusk() + LAMP * hb.w * (.16 + .84 * sat(dot(n, hb.xyz) * .8 + .2 * step(.01, h))); }
fn opn(p: vec3f, l: i32) -> f32 { return textureSampleLevel(giT, smpC, (p.xz - G.hz.xy) * G.hz.zw, l, 0.).r; }
fn lin(c: vec3f) -> vec3f { return c * (c * (c * .305306 + .682171) + .012523); }
struct FS { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsNear(@builtin(vertex_index) i: u32) -> FS { var o: FS; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.uv = vec2f(p.x, 1. - p.y); o.pos = vec4f(p * 2. - 1., 0., 1.); return o; }
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> FS { var o: FS; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.uv = vec2f(p.x, 1. - p.y); o.pos = vec4f(p * 2. - 1., 1., 1.); return o; }
struct Sc { c: vec3f, n: vec2f };
// a scan as relative colour (1 = its own mean), sampled twice at odd scale and angle so the repeat never shows
fn scan(k: i32, q: vec2f, size: f32, w: f32) -> Sc { let u = q / size; let gx = dpdx(u) * exp2(G.res.z); let gy = dpdy(u) * exp2(G.res.z); let R = mat2x2f(.584, .440, -.440, .584); let v = R * u + .37; let vx = R * gx; let vy = R * gy; let t = smoothstep(.40, .60, w); let m = textureSampleLevel(gCol, smpC, u, k, 20.).rgb; var c = vec3f(0.); var n = vec2f(0.);
  if (t < .99) { c += (1. - t) * textureSampleGrad(gCol, smp, u, k, gx, gy).rgb; n += (1. - t) * (textureSampleGrad(gNrm, smp, u, k, gx, gy).rg * 2. - 1.); }
  if (t > .01) { c += t * textureSampleGrad(gCol, smp, v, k, vx, vy).rgb; let nb = textureSampleGrad(gNrm, smp, v, k, vx, vy).rg * 2. - 1.; n += t * vec2f(nb.x * .799 + nb.y * .602, -nb.x * .602 + nb.y * .799); }
  var o: Sc; o.c = lin(c) / max(lin(m), vec3f(.002)); o.n = n; return o; }
fn prbUV(d: vec3f) -> vec3f { let r = normalize(G.right.xyz); let u = normalize(G.up.xyz); let f = G.fwd.xyz; let v = vec3f(dot(d, r), dot(d, u), dot(d, f)); let l = length(v); let k = 1. / (max(v.z + l, .02 * l) * 1.75); return vec3f(v.xy * k, v.z / l); }
fn rayOf(uv: vec2f) -> vec3f { let q = uv * 2. - 1.; return G.fwd.xyz + G.right.xyz * q.x - G.up.xyz * q.y; }
`;
export const WORLD = COMMON + /* wgsl */`
@group(1) @binding(0) var sceneT: texture_2d<f32>;
override PROBE: bool = false; // the same world drawn once more, small and very wide, for the cabin to be lit by and mirrored in
fn place(wp: vec3f) -> vec4f { if (!PROBE) { return G.vp * vec4f(wp, 1.); } let v = wp - G.cam.xyz; let l = length(v); let q = prbUV(v); return vec4f(q.xy, clamp(l / 340., 0., 1.), select(1., -1., q.z < -.62)); }
@fragment fn fsSkyP(i: FS) -> @location(0) vec4f { let q = (i.uv * 2. - 1.) * 1.75; let r2 = dot(q, q); let d = normalize(G.right.xyz) * q.x * 2. - normalize(G.up.xyz) * q.y * 2. + G.fwd.xyz * (1. - r2); return vec4f(sky(normalize(d)), 1500.); }
// a cheap road for the mirror image: wet grey tarmac that carries the sky
@fragment fn fsRoadP(i: GO) -> @location(0) vec4f { let v = i.wp - G.cam.xyz; let dist = length(v); let ad = abs(i.ds.x); if (ad > 2.6) { discard; } let B = nz(i.wp.xz * .16); let L = lit(i.wp, vec3f(0., 1., 0.), 0.); let nv = sat(-v.y / dist); return vec4f(fog((vec3f(.072, .076, .080) * (.6 + .8 * B.r) * 1.7 + (.03 + .55 * pow(1. - nv, 5.)) * .8) * L, dist, v / dist), dist); }
@fragment fn fsSky(i: FS) -> @location(0) vec4f { let d = normalize(rayOf(i.uv)); return vec4f(sky(d), 1500.); }

// ---------- plants
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) sh: f32, @location(2) @interpolate(flat) tile: f32, @location(3) wp: vec3f, @location(4) @interpolate(flat) tint: vec2f, @location(5) h: f32, @location(6) cn: vec3f, @location(7) L: vec3f, @location(8) @interpolate(flat) fade: f32 };
fn sway(p: vec3f, w: f32, hgt: f32) -> vec3f { let t = G.cam.w; return p + vec3f(sin(t * 1.7 + p.x * .35) + .5 * sin(t * 4.3 + p.z * 1.3), 0., cos(t * 1.4 + p.z * .3)) * w * hgt * .014; }
@vertex fn vsPlant(@location(0) p: vec3f, @location(1) uv: vec2f, @location(2) m: vec3f, @location(3) a0: vec4f, @location(4) b0: vec4f) -> VO {
  var o: VO; var a = a0; var b = b0; o.fade = 1.; { let cd = floor(b0.z); b.z = b0.z - cd; if (cd >= 2000.) { o.fade = -(cd - 2000.) / 63. - .0001; } else if (cd >= 1000.) { o.fade = (cd - 1000.) / 63.; } else if (cd > 0. && !PROBE) { a.w *= smoothstep(cd, cd * .80, distance(a0.xyz, G.cam.xyz)); } } var q = p * a.w; if (m.y == 4. || m.y == 5. || m.y == 16.) { let k = h11(b.z * 91.7); q = vec3f(q.x * (.7 + .9 * k), q.y * (1.18 - .45 * k), q.z * (.7 + .9 * k)); let g = vec2f(h11(b.z * 37.1) - .5, h11(b.z * 53.9) - .5) * q.y * .55; q.x += g.x; q.z += g.y; } var rel = vec3f(q.x * b.x - q.z * b.y, q.y, q.x * b.y + q.z * b.x); if (b.w > 1.005) { let e = floor(b.w - 1.); let an = (e % 64.) / 40.; let di = floor(e / 64.) / 64. * 6.28318; let f = vec3f(cos(di), 0., sin(di)); let h = dot(rel, f); rel += f * (h * (cos(an) - 1.) + rel.y * sin(an)) + vec3f(0., rel.y * (cos(an) - 1.) - h * sin(an) + .06 * an, 0.); } let wp = sway(a.xyz + rel, m.z, min(a.w, 9.));
  o.pos = place(wp); o.uv = uv; o.sh = m.x; o.tile = m.y; o.wp = wp; o.tint = vec2f(b.z, select(b.w, fract(b.w), b.w > 1.005)); o.h = p.y * a.w; o.cn = vec3f(q.x * b.x - q.z * b.y, (p.y - .5) * a.w * .5, q.x * b.y + q.z * b.x); let ln = normalize(vec3f(o.cn.x, max(o.cn.y, 0.) + .35 * length(o.cn) + .01, o.cn.z)); o.L = lit(wp, ln, o.h); return o;
}
@vertex fn vsFence(@location(0) p: vec3f, @location(1) uv: vec2f, @location(2) m: vec3f) -> VO { var o: VO; o.fade = 1.; o.pos = place(p); o.uv = uv; o.sh = m.x; o.tile = m.y; o.wp = p; o.tint = vec2f(.5, .3); o.h = 1.; o.cn = vec3f(0., 1., 0.); o.L = lit(p, vec3f(0., 1., 0.), 1.); return o; }
struct FO { @location(0) c: vec4f, @builtin(sample_mask) m: u32 };
// gates: painted posts, a yellow start, red split boards, a chequered finish. Damp cloth, a bit dirty
fn cloth(uv: vec2f, tile: f32) -> vec3f { let g = .62 + .5 * nl(uv * vec2f(.9, .3) + tile).r; let W = vec3f(.52, .53, .52); let K = vec3f(.018); let Y = vec3f(.62, .36, .02); let R = vec3f(.42, .022, .018); if (tile < 20.5) { return mix(W, R, step(.5, fract(uv.y * .8))) * g; } let e = step(.09, uv.y) * step(uv.y, .91);
  if (tile < 21.5) { let a = fract(uv.x * 9. + (uv.y - .5) * .5); return mix(K, mix(Y, K, step(.72, a)), e) * g; } if (tile < 22.5) { let d = length((uv - .5) * 2.); return mix(R, W, step(.55, d) * step(d, .74) + step(d, .22)) * g; }
  let c = floor(uv * vec2f(34., 4.)); return mix(W, K, step(.5, fract((c.x + c.y) * .5 + .25))) * g; }
// leaves are pushed aside by the car: none inside the cabin, over the bonnet or right against the glass
fn parted(p: vec3f) -> bool { let v = p - G.lp.xyz; if (dot(v, v) > 20.) { return false; } let f = dot(v, G.lf.xyz); let x = abs(dot(v, G.lr.xyz)); let y = dot(v, cross(G.lr.xyz, G.lf.xyz)); let r = nl(p.xz * 1.3 + p.y * .7).r * .5; return f > -3.7 && f < .10 + r * .3 && x < .86 + r * .2 && y > -.7 && y < 1.10 + r * .4; }
@fragment fn fsPlant(i: VO) -> FO {
  let slot = select(i.tile, 14., i.tile == 16.); let tl = vec2f(slot % 4., floor(slot / 4.)); let sm = exp2(G.res.z); let dx = dpdx(i.uv) * .25 * sm; let dy = dpdy(i.uv) * .25 * sm;
  let solid = (i.tile > 7.5 && i.tile != 10. && i.tile < 14.5) || i.tile > 19.5; var f = i.uv; if (solid) { f = fract(i.uv); }
  let t = textureSampleGrad(atlasT, smpC, (tl + clamp(f, vec2f(.004), vec2f(.996))) * .25, dx * .62, dy * .62);
  var a = 1.; if (!solid) { a = sat((t.a - .42) / max(fwidth(t.a), .04) + .5); }
  let k = u32(floor(a * 4. + h21(floor(i.pos.xy) + i.tile) * .98)); var o: FO; if (k == 0u || (!solid && parted(i.wp))) { discard; }
  o.m = array<u32, 6>(0u, 1u, 9u, 11u, 15u, 15u)[min(k, 5u)]; if (i.fade < 1.) { let lv = array<u32, 6>(0u, 2u, 6u, 7u, 15u, 15u)[min(u32(floor(abs(i.fade) * 4. + h21(floor(i.pos.xy) + 31.) * .98)), 5u)]; o.m &= select(lv, 15u & ~lv, i.fade < 0.); if (o.m == 0u) { discard; } }
  let v = i.wp - G.cam.xyz; let dist = length(v); var al = lin(t.rgb);
  let r = i.tint.x; al *= mix(vec3f(.72, .86, .88), vec3f(1.08, 1., .84), r); al *= .55 + .55 * h11(r * 17.); al = mix(vec3f(dot(al, vec3f(.3, .6, .1))), al, .88); if (i.tile > 3.5 && i.tile < 6.5) { al *= 1.05; } if (i.tile == 5.) { al *= mix(vec3f(.76, .65, .48), vec3f(.64, .61, .50), h11(r * 41.)) * (.6 + .5 * h11(r * 7.)); } if (i.tile == 16.) { al *= mix(vec3f(.62, .50, .36), vec3f(.60, .60, .40), h11(r * 23.)) * (.65 + .5 * h11(r * 5.)); } if (i.tile == 2.) { al *= vec3f(.62, .60, .72); } if (i.tile == 10.) { al *= vec3f(.80, .78, .85); } if (i.tile == 3.) { al *= vec3f(.62, .62, .68); }
  // overcast: light only from above, and little of it reaches the floor of a stand
  var amb = i.sh * i.sh * 1.05 + .045; if (i.tile < 3.5 || i.tile == 10. || i.tile == 15.) { let cl = nl(i.wp.xz * .085 + i.wp.y * .031).r * .6 + nl(i.wp.zy * .19 + i.wp.x * .07).r * .4; let cn = normalize(i.cn + (cl - .5) * vec3f(1.5, 2.5, 1.5) * length(i.cn)); amb *= mix(.42, 1.75, smoothstep(-.55, .95, cn.y)) * mix(.45, 1.55, smoothstep(.34, .64, cl)); } let deep = mix(1., smoothstep(-1.5, 9., i.h) * .35 + .65, i.tint.y); amb *= deep; let L = i.L;
  if (i.tile >= 11. && i.tile < 14.5) { amb = i.sh * .9; if (i.tile > 13.5) { al = vec3f(.15); } }
  if (i.tile > 19.5) { al = cloth(i.uv, i.tile); amb = i.sh * .8; }
  if (i.tile == 11.) { let g = nl(i.wp.xz * .35 + i.wp.y * .3); al *= .45 + g.r; al = mix(al, vec3f(.062, .075, .028), smoothstep(.52, .68, g.r) * sat(i.sh)); }
  let sheen = pow(sat(1. - abs(v.y / dist)), 3.) * .010 * i.sh;
  o.c = vec4f(fog(al * amb * 2.35 * L + sheen * L, dist, v / dist), dist); return o;
}
// ---------- ground and road
struct GO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) ds: vec2f };
@vertex fn vsGround(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) ds: vec2f) -> GO { var o: GO; o.pos = place(p); o.wp = p; o.n = n; o.ds = ds; return o; }
@fragment fn fsPlantP(i: VO) -> @location(0) vec4f {
  let slot = select(i.tile, 14., i.tile == 16.); let tl = vec2f(slot % 4., floor(slot / 4.)); let solid = i.tile > 7.5 && i.tile != 10. && i.tile < 14.5; var f = i.uv; if (solid) { f = fract(i.uv); } let t = textureSampleGrad(atlasT, smpC, (tl + clamp(f, vec2f(.004), vec2f(.996))) * .25, dpdx(i.uv) * .12, dpdy(i.uv) * .12); if (!solid && (t.a < .38 || parted(i.wp))) { discard; }
  let v = i.wp - G.cam.xyz; let dist = length(v); var al = lin(t.rgb); let r = i.tint.x; al *= mix(vec3f(.72, .86, .88), vec3f(1.08, 1., .84), r) * (.55 + .55 * h11(r * 17.)); let cn = normalize(i.cn + vec3f(0., .001, 0.)); return vec4f(fog(al * (i.sh * i.sh * 1.05 + .045) * mix(.5, 1.5, smoothstep(-.55, .95, cn.y)) * 2.2 * i.L, dist, v / dist), dist); }
@fragment fn fsGround(i: GO) -> @location(0) vec4f {
  let v = i.wp - G.cam.xyz; let dist = length(v); let q = i.wp.xz; let a = nz(q * .013); let b = nz(q * .11 + .3); let c = nz(q * .7); let e = abs(i.ds.x) - 2.45;
  let moss = vec3f(.066, .084, .032); let dry = vec3f(.142, .118, .068); let litter = vec3f(.052, .036, .022); let soil = vec3f(.070, .056, .040);
  var al = mix(moss, dry, smoothstep(.42, .62, a.r + (b.r - .5) * .6)); al = mix(al, litter, smoothstep(3., 9., e + b.r * 5.) * smoothstep(.35, .6, a.b + .15));
  let s1 = scan(3, q, 2.3, b.r); let s2 = scan(2, q, 3.1, c.r); let s3 = scan(1, q, 2.1, b.r); let wl = smoothstep(3., 9., e + b.r * 5.) * smoothstep(.35, .6, a.b + .15); al *= mix(s1.c, s2.c, max(wl, .35)) * (.55 + .6 * b.r); let kg = smoothstep(.25, .85, e + (b.r - .5) * 1.5 + (c.r - .5) * .5); let grit = vec3f(.185, .158, .120) * mix(s3.c, vec3f(dot(s3.c, vec3f(.33))), .4) * (.66 + .7 * b.r); al = mix(grit, al, kg); let sn = mix(s3.n, mix(s1.n, s2.n, .5), kg);
  let lit0 = (.42 + .58 * pow(sat(i.n.y), 2.)) * (1. - .55 * sat(length(sn))) * 1.12 * mix(.80, 1., smoothstep(12., 2., e)) * (.6 + .8 * c.r); let L = lit(i.wp, normalize(i.n + vec3f(sn.x, 0., -sn.y) * .5), 0.);
  return vec4f(fog(al * lit0 * 1.7 * L, dist, v / dist), dist);
}
struct RS { al: vec3f, rough: f32, n: vec3f, pud: f32 };
@fragment fn fsRoad(i: GO) -> @location(0) vec4f {
  let v = i.wp - G.cam.xyz; let dist = length(v); let V = -v / dist; let d = i.ds.x; let s = i.ds.y; let q = i.wp.xz; let ad = abs(d);
  let As = scan(0, q, 2.6, nz(q * .13).r); let Gs = scan(1, q, 2.1, nz(q * .19).r); let A = nz(q * .021); let B = nz(q * .16 + .37); let C = nz(q * 1.1); let D = nz(q * 3.7 + .2); let near = exp(-dist * .045);
  let edge = 2.62 + (B.r - .5) * 1.0 + (C.r - .5) * .32; if (ad > edge) { discard; }
  // old tarmac: aggregate, polished wheel lines, darker repairs, cracks
  let lane = nz(vec2f(d * .33, s * .011)); let drag = nz(vec2f(d * .9 + B.r * .06, s * .028)); var al = vec3f(.070, .074, .077) * (.66 + .62 * A.r) * (.84 + .32 * lane.r) * (1. - .30 * smoothstep(.56, .80, drag.b)) * mix(vec3f(dot(As.c, vec3f(.33))), As.c, .55) * (.90 + .20 * C.r); var rough = .52 + .2 * (C.r - .5);
  let track = exp(-pow((ad - .82) / .34, 2.)); al *= 1. - .20 * track; 
  var so = 1.; let cell = floor(s / 7.5); let h = h11(cell); let h2 = h11(cell + 91.); let pd = max(abs(d - (h2 - .5) * 3.) - mix(.45, 1.15, h11(cell + 17.)), abs(s - (cell + .5) * 7.5) - mix(.7, 3.2, h2)) + (C.r - .5) * .05;
  if (h > .64) { let m = smoothstep(.03, -.03, pd); so *= 1. - .42 * m; al = mix(al, al * .50, m); rough = mix(rough, .42, m); al = mix(al, vec3f(.018), smoothstep(.05, .0, abs(pd)) * .7); }
  let wob = (C.r - .5) * .05 + (B.r - .5) * .22; let worn = smoothstep(.46, .62, nl(vec2f(s * .0061 + .3, d * .05 + .7)).r);
  let c1 = nz(vec2f((d + wob) * .21, s * .052) + .6).b; let c2 = nz(vec2f(d * .10 + .2, (s + wob * 2.) * .16)).b; let fine = exp(-dist * .028);
  let cr = max(smoothstep(.835, .90, c1), smoothstep(.87, .93, c2) * .8) * mix(.07, 1., worn); al *= 1. - .72 * cr * (.45 + .55 * fine); so *= 1. - .75 * cr * (.35 + .65 * fine);
  let al2 = nz((q + wob) * .30); let brk = worn * smoothstep(.54, .66, B.r * .6 + lane.r * .5); let gap = smoothstep(.46, .66, al2.a); al *= 1. - brk * (.70 * gap + .12); rough = mix(rough, .75, brk * .7); so *= 1. - brk * (.30 + .45 * gap);
  let hole = smoothstep(.70, .76, B.r + .10 * (C.r - .5)) * worn; al = mix(al, vec3f(.030, .029, .027) * (.6 + .8 * C.r), hole * .85);
  let skid = smoothstep(.62, .80, nz(vec2f((ad - .80) * .55 + B.r * .02, s * .0047)).b) * exp(-pow((ad - .85) / .42, 2.)) * smoothstep(.0012, .006, abs(textureSampleLevel(noiseT, smp, vec2f(s * .0023, .5), 0.).r - .5)); al *= 1. - .34 * skid; so *= 1. - .38 * skid; 
  let wash = smoothstep(.60, .74, nl(vec2f(s * .0016, .21)).r) * smoothstep(-2.6, 2.2, d * sign(h11(floor(s / 160.)) - .5) + (B.r - .5) * 2.4);
  let gr = sat(smoothstep(1.75, 2.45, ad + (B.r - .5) * .9 + (C.r - .5) * .3) + wash * smoothstep(.36, .6, B.r + (C.r - .5) * .4) * .85);
  let stn = nz(q * .85 + .13); let stone = smoothstep(.30, .20, stn.a) * step(.42, stn.r) * smoothstep(80., 25., dist); let peb = smoothstep(.44, .12, D.a); al = mix(al, vec3f(.205, .176, .134) * mix(Gs.c, vec3f(dot(Gs.c, vec3f(.33))), .4) * (.66 + .6 * C.r) * (1. + 1.1 * stone - .35 * smoothstep(.42, .30, stn.a) * (1. - stone)), gr); rough = mix(rough, .82, gr * .9);
  let leaf = nl(q * .9 + .5); let lf = smoothstep(.10, .05, leaf.a) * step(.80, h21(floor(q * 14.))) * near; al = mix(al, vec3f(.17, .095, .03), lf * .8);
  let tq = q * 1.7; let tc = floor(tq); let th = h21(tc + 5.); if (th > .86) { let ta = th * 91.; let tp = fract(tq) - .5; let tl = vec2f(tp.x * cos(ta) + tp.y * sin(ta), -tp.x * sin(ta) + tp.y * cos(ta)); let tw = max(abs(tl.y + tl.x * tl.x * 1.5) - .016, abs(tl.x) - .10 - .5 * (th - .86)); al = mix(al, vec3f(.022, .017, .012), smoothstep(.012, -.004, tw) * smoothstep(40., 14., dist)); }
  // standing water: hollows and wheel lines fill first
  let lvl = A.r * .62 + B.r * .30 + track * .15 + .045 + hole * .10; let damp = smoothstep(.38, .60, lvl); var pud = smoothstep(.545, .585, lvl + (C.r - .5) * .055 - .05 * peb * gr) * (1. - gr * .65); rough = mix(mix(rough, .16, damp * .8), .03, pud); al *= mix(1.02, .62, damp) * mix(1., .72, pud);
  let gn = mix(As.n, Gs.n, gr) * .85; let g1 = gn.x; let g2 = -gn.y;
  // rain rings
  let sq = q * 9.; let sc = floor(sq); let sb = G.cam.w * 3.1 + h21(sc + 3.) * 9.; let sh = h21(sc + floor(sb) * 1.7); let sp = fract(sq) - .3 - .4 * vec2f(h21(sc + floor(sb)), sh); let splash = step(.80, sh) * smoothstep(.16, .03, length(sp)) * smoothstep(.45, .0, fract(sb)) * smoothstep(26., 5., dist); let rq = q * 5.; let rc = floor(rq); let rt = fract(G.cam.w * 1.9 + h21(rc) * 7.); let rr = length(fract(rq) - .5) - rt * .45; let ring = cos(rr * 60.) * exp(-abs(rr) * 26.) * (1. - rt) * max(pud, damp * .45) * exp(-dist * .10);
  let bump = (1. - pud * .93) * (.12 + .38 * near) * (1. - exp(-dist * .3) * .3);
  let N = normalize(i.n + vec3f(g1, 0., g2) * bump + vec3f(B.r - .5, 0., A.b - .5) * .022 + vec3f(ring, 0., ring) * .10);
  let nv = sat(dot(normalize(i.n + (N - i.n) * .5), V)); let F = (.02 + .98 * pow(1. - nv, 5.)) * mix(1.05, .80, rough);
  var refl = vec3f(0.); var w = 0.; let R0 = reflect(-V, N); let j = h21(i.pos.xy) - .5;
  // traced against the depth of the frame: trunks, bushes and banks land where they stand, everything else is the sky this spot can see
  let up7 = opn(i.wp, 1); var hit = 90.; { var R = R0; R.y = max(abs(R.y + (j * .8 + .04) * rough * .55), .012); R = normalize(R); var tt = .6 + .5 * (j + .5);
    for (var q = 0; q < 10; q++) { let P = i.wp + R * tt; let cp = G.vp * vec4f(P, 1.); if (cp.w < .3) { break; } let uv = cp.xy / cp.w * vec2f(.5, -.5) + .5; if (uv.x < 0. || uv.x > 1. || uv.y < 0.) { break; } let sd = textureSampleLevel(sceneT, smpC, uv, 1.).a; let pd = length(P - G.cam.xyz); if (sd < pd && sd > pd - tt * .6 - .7) { hit = tt * .88; break; } tt *= 1.62; } }
  let nt = select(5, 3, dist > 40.);
  for (var k = 0; k < nt; k++) { let t = (f32(k) + .5 + j) / f32(nt) - .38; var R = R0; R.y = max(abs(R.y + t * (.03 + rough * .75)), .012); R = normalize(R); let ww = 1. - .5 * abs(t);
    let cp = G.vp * vec4f(i.wp + R * hit, 1.); var uv = cp.xy / cp.w * vec2f(.5, -.5) + .5; let off = sat(max(-uv.y * 6., (abs(uv.x - .5) - .48) * 12.)); uv = clamp(uv, vec2f(.004), vec2f(.996)); var col = textureSampleLevel(sceneT, smpC, uv, .7 + rough * 4.).rgb;
    if (off > 0.) { col = mix(col, sky(R) * mix(.20, 1., smoothstep(.10, .55, up7 + R.y * .7 - .15)), off); }
    refl += ww * col; w += ww; }
  refl /= w; refl *= 1.30; let amb = lit(i.wp, normalize(i.n + (N - i.n) * 1.5), 0.) * 1.75; var c = al * amb + refl * F * (1. - .55 * gr) * mix(so, 1., pud * .85);
  c += splash * .16 * amb;
  if (G.p.z > 2.5) { let l = dot(refl * F, vec3f(.33)); c = mix(vec3f(.010, .06, .095) * (.6 + 1.2 * C.r), vec3f(.07, .28, .38), smoothstep(.08, .28, l)); c = mix(c, vec3f(.98, .84, .62), smoothstep(.36, .52, l)); return vec4f(c, dist); }
  return vec4f(fog(c, dist, -V), dist);
}
// ---------- the recorded car: a pale rim of light, soft at its own edge, hidden by whatever stands in front
struct HO { @invariant @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) a: f32 };
@vertex fn vsGhost(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) X: vec4f, @location(3) Y: vec4f, @location(4) Z: vec4f, @location(5) O: vec4f) -> HO { var o: HO; o.wp = X.xyz * p.x + Y.xyz * p.y + Z.xyz * p.z + O.xyz; o.n = X.xyz * n.x + Y.xyz * n.y + Z.xyz * n.z; o.a = O.w; o.pos = G.vp * vec4f(o.wp, 1.); return o; }
@fragment fn fsGhost(i: HO) -> @location(0) vec4f { let v = i.wp - G.cam.xyz; let d = length(v); if (textureLoad(sceneT, vec2i(i.pos.xy), 0).a < d - .25) { discard; } let nv = abs(dot(normalize(i.n), v / d)); let rim = pow(1. - nv, 1.6) * smoothstep(.0, .16, nv); let a = (.10 + .62 * rim) * i.a * smoothstep(2.5, 8., d) * mix(1., .55, sat(d / 160.)); return vec4f(vec3f(.62, .86, 1.) * mix(.55, 1., G.p.x), a); }
// ---------- falling rain
struct RO { @builtin(position) pos: vec4f, @location(0) a: f32, @location(1) e: vec2f, @location(2) d: f32, @location(3) @interpolate(flat) b: f32 };
@vertex fn vsRain(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RO {
  let f = f32(ii); let near1 = f - floor(f / 5.) * 5. < 1.; let B = select(vec3f(34., 13., 34.), vec3f(12., 7., 12.), near1); var p = vec3f(h11(f), h11(f + 971.), h11(f + 3331.)) * B; let fall = vec3f(.8, -8.2, .4); p += fall * G.cam.w * (.9 + .2 * h11(f + 7.)); p = (fract((p - G.cam.xyz) / B + .5) - .5) * B + G.cam.xyz;
  let st = (fall - G.vel.xyz) * .0165; let u = f32(vi & 1u); let e = f32(vi >> 1u); let c0 = G.vp * vec4f(p, 1.); let c1 = G.vp * vec4f(p + st, 1.); var o: RO; if (c0.w < 1.3 || c1.w < 1.3) { o.pos = vec4f(2., 2., 2., 1.); return o; }
  let dir = normalize((c1.xy / c1.w - c0.xy / c0.w) * G.res.xy + .001); let c = mix(c0, c1, u); let wd = max(.0019 / c.w * G.res.y, .85); o.pos = c + vec4f(vec2f(-dir.y, dir.x) * (e - .5) * 2. * wd / G.res.xy * c.w, 0., 0.); let px = length((c1.xy / c1.w - c0.xy / c0.w) * G.res.xy) * .5; o.a = (.28 + .20 * smoothstep(.35, .7, nl(p.xz * .02 + G.cam.w * .06).r)) * exp(-c.w * .050) * min(1., 26. / max(px, 4.)) * (.5 + h11(f + 55.)); o.e = vec2f(u, e * 2. - 1.); o.d = length(mix(p, p + st, u) - G.cam.xyz); o.b = beam(p).w; return o;
}
struct PO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) k: vec4f, @location(2) d: f32, @location(3) @interpolate(flat) L: vec3f };
@vertex fn vsSpray(@builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f) -> PO { // place size | speed kind | seed cover
  var o: PO; let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.; let c0 = G.vp * vec4f(a.xyz, 1.); if (c0.w < .5) { o.pos = vec4f(2., 2., 2., 1.); return o; } let c1 = G.vp * vec4f(a.xyz + (b.xyz - G.vel.xyz) * .016, 1.); let m = (c1.xy / max(c1.w, .1) - c0.xy / c0.w) * vec2f(G.res.x / G.res.y, 1.); let l = length(m); let dir = select(vec2f(0., 1.), m / max(l, 1e-5), l > 1e-4);
  let hy = length(G.up.xyz); let s = a.w / (c0.w * hy); let ln = s + min(l * .5, s * 3.); let p = dir * q.y * ln + vec2f(-dir.y, dir.x) * q.x * s; o.pos = vec4f(c0.xy + p * vec2f(G.res.y / G.res.x, 1.) * c0.w, c0.z, c0.w); o.q = q; o.k = vec4f(b.w, c.x, c.y, a.w); o.d = length(a.xyz - G.cam.xyz); o.L = lit(a.xyz, vec3f(0., 1., 0.), 1.); return o; }
@fragment fn fsSpray(i: PO) -> @location(0) vec4f { let sd = textureLoad(sceneT, vec2i(i.pos.xy), 0).a; let r = length(i.q); let kind = i.k.x; var c = vec3f(0.); var a = 0.; let soft1 = sat((sd - i.d) * 3. + .3); let n = nl(i.q * .11 + i.k.y * 7.);
  if (kind < .5) { let bead = smoothstep(.50, .66, nl(i.q * .33 + i.k.y * 13.).r + .12 * (1. - r)); a = i.k.z * smoothstep(1., .2, r) * (.35 * n.r + .9 * bead); c = vec3f(.62, .66, .68) * i.L; } else if (kind > 2.5) { a = i.k.z * smoothstep(1., .0, r) * n.r * 1.5; c = vec3f(.60, .64, .66) * i.L; }
  else if (kind < 1.5) { a = i.k.z * smoothstep(1., .75, r + .5 * (n.r - .5)); c = vec3f(.062, .046, .030) * i.L * 1.4; } else { a = i.k.z * smoothstep(1., .8, abs(i.q.x) * 1.4 + abs(i.q.y) * .7 + (n.g - .5) * .5); c = mix(vec3f(.05, .085, .02), vec3f(.20, .10, .025), step(.55, i.k.y)) * i.L * 2.; }
  return vec4f(c, sat(a) * soft1); }
@fragment fn fsRain(i: RO) -> @location(0) vec4f { let sd = textureLoad(sceneT, vec2i(i.pos.xy), 0).a; if (sd < i.d) { discard; } return vec4f(vec3f(.66, .71, .75) * mix(.45, 1.05, G.p.x) * dusk() + LAMP * i.b * .9, i.a * mix(.55 + .9 * sat(i.b), 1., G.lr.w) * sin(3.14159 * i.e.x) * (1. - i.e.y * i.e.y)); }
`;
export const BLIT = COMMON + /* wgsl */`
@group(1) @binding(0) var t: texture_2d<f32>;
@fragment fn fsDown(i: FS) -> @location(0) vec4f { let px = 1. / vec2f(textureDimensions(t)); return .25 * (textureSampleLevel(t, smpC, i.uv + px * vec2f(-.75, -.75), 0.) + textureSampleLevel(t, smpC, i.uv + px * vec2f(.75, -.75), 0.) + textureSampleLevel(t, smpC, i.uv + px * vec2f(-.75, .75), 0.) + textureSampleLevel(t, smpC, i.uv + px * vec2f(.75, .75), 0.)); }
@group(1) @binding(1) var aoT: texture_2d<f32>;
fn vp(uv: vec2f) -> vec3f { let d = min(textureSampleLevel(t, smpC, uv, 0.).a, 300.); let q = uv * 2. - 1.; return normalize(vec3f(q.x * length(G.right.xyz), -q.y * length(G.up.xyz), -1.)) * d; }
fn ray(uv: vec2f) -> vec3f { let q = uv * 2. - 1.; return normalize(vec3f(q.x * length(G.right.xyz), -q.y * length(G.up.xyz), -1.)); }
fn occl(uv: vec2f, fc: vec2f, rad: f32) -> vec4f { let px = 1. / vec2f(textureDimensions(t)); let p = vp(uv); if (length(p) > 200.) { return vec4f(0., 0., 0., 1.); } let r1 = vp(uv + vec2f(px.x, 0.)) - p; let r2 = p - vp(uv - vec2f(px.x, 0.)); let u1 = vp(uv + vec2f(0., px.y)) - p; let u2 = p - vp(uv - vec2f(0., px.y)); let n = normalize(cross(select(r2, r1, abs(r1.z) < abs(r2.z)), select(u1, u2, abs(u2.z) < abs(u1.z)) * -1.)); let sr = clamp(rad / (-p.z * 2. * length(G.up.xyz)), .003, .16); let asp = G.res.y / G.res.x; let j = h21(fc) * 6.283; var o = 0.; var g = vec3f(0.); for (var k = 0; k < 8; k++) { let r = sqrt((f32(k) + .5) / 8.); let a = f32(k) * 2.39996 + j; let su = uv + vec2f(cos(a) * asp, sin(a)) * r * sr; let sc = textureSampleLevel(t, smpC, su, 0.); let v = ray(su) * min(sc.a, 300.) - p; let l = length(v); let w = max(0., dot(v / max(l, 1e-4), n) - .09) * smoothstep(rad * 1.6, rad * .25, l); o += w; g += w * min(sc.rgb, vec3f(1.)); } return vec4f(g / 8. * 2.5, clamp(1. - o / 8. * 1.9, .0, 1.)); }
@fragment fn fsAoW(i: FS) -> @location(0) vec4f { let f = floor(i.pos.xy); let a = occl(i.uv, f, .45); let b = occl(i.uv, f + 37., 2.6); return vec4f(a.rgb + b.rgb, a.a * b.a); }
fn gather(uv: vec2f, fc: vec2f, rad: f32) -> vec4f { let p = vp(uv); if (length(p) > 8.) { return vec4f(0., 0., 0., 1.); } let px = 1. / vec2f(textureDimensions(t)); let r1 = vp(uv + vec2f(px.x, 0.)) - p; let r2 = p - vp(uv - vec2f(px.x, 0.)); let u1 = vp(uv + vec2f(0., px.y)) - p; let u2 = p - vp(uv - vec2f(0., px.y)); let n = normalize(cross(select(r2, r1, abs(r1.z) < abs(r2.z)), select(u1, u2, abs(u2.z) < abs(u1.z)) * -1.));
  let sr = clamp(rad / (-p.z * 2. * length(G.up.xyz)), .004, .34); let asp = G.res.y / G.res.x; let j = h21(fc + fract(G.cam.w * 3.7) * 97.); let j2 = h21(fc.yx + fract(G.cam.w * 5.3) * 53.); var o = 0.; var g = vec3f(0.);
  for (var k = 0; k < 5; k++) { let r = (f32(k) + j2) / 5.; let a = (f32(k) * 2.39996 + j * 6.283); let su = uv + vec2f(cos(a) * asp, sin(a)) * r * sr; if (any(su < vec2f(0.)) || any(su > vec2f(1.))) { continue; } let sc = textureSampleLevel(t, smpC, su, r * 2.); if (sc.a > 8.) { continue; } let v = ray(su) * sc.a - p; let l = max(length(v), 1e-4); let co = max(0., dot(v / l, n) - .10); let fall = smoothstep(rad * 1.5, rad * .2, l); o += co * fall; g += co * fall * min(sc.rgb, vec3f(1.2)); } return vec4f(g / 5. * 2.6, clamp(1. - o / 5. * 2.7, 0., 1.)); }
@fragment fn fsAoC(i: FS) -> @location(0) vec4f { let f = floor(i.pos.xy); let a = gather(i.uv, f, .04); let b = gather(i.uv, f + 19., .11); let c = aoAt(i.uv); return vec4f(a.rgb * .35 + b.rgb * .35 + c.rgb * 2.4, a.a * mix(1., b.a, .9) * mix(.62, 1., c.a)); }
fn aoAt(uv: vec2f) -> vec4f { let sz = vec2f(textureDimensions(aoT)); let z0 = textureSampleLevel(t, smpC, uv, 0.).a; let b = floor(uv * sz); var s = vec4f(0.); var w = 0.; for (var y = -1.; y < 2.; y += 1.) { for (var x = -1.; x < 2.; x += 1.) { let c = (b + .5 + vec2f(x, y) * 1.25) / sz; let d = (c - uv) * sz; let z = textureSampleLevel(t, smpC, c, 0.).a; let k = exp(-dot(d, d) * .42) * (exp(-abs(z - z0) / (z0 * .03 + .004)) + 1e-4); s += textureSampleLevel(aoT, smpC, c, 0.) * k; w += k; } } return s / w; }
@fragment fn fsMotion(i: FS) -> @location(0) vec4f {
  let c0 = textureSampleLevel(t, smpC, i.uv, 0.); let wp = G.cam.xyz + normalize(rayOf(i.uv)) * min(c0.a, 900.); let q = G.pvp * vec4f(wp, 1.); if (q.w < .05 || c0.a == 400.) { return c0; }
  var v = i.uv - (q.xy / q.w * vec2f(.5, -.5) + .5); let l = length(v); v *= min(1., .085 / max(l, 1e-5)); let j = h21(i.pos.xy) - .5; var s = vec3f(0.); var w = 0.;
  for (var k = 0; k < 12; k++) { let u = i.uv + v * ((f32(k) + .5 + j) / 12. - .5); let c = textureSampleLevel(t, smpC, u, 0.); var a = select(1., .25, c.a > c0.a * 2.5); let ok = c.r >= 0. && c.r < 6. && c.g >= 0. && c.g < 6. && c.b >= 0. && c.b < 6.; if (ok) { s += c.rgb * a; w += a; } }
  let ao = aoAt(i.uv); var o = s / max(w, .01) * mix(vec3f(1.), vec3f(ao.a) + ao.rgb * 1.5, exp(-c0.a * .011)); let rd = normalize(rayOf(i.uv)); let far = min(c0.a, 46.); var g = 0.; if (far > 2.) { for (var k = 0; k < 4; k++) { let x = (f32(k) + .5 + j * .9) / 4.; g += glow(G.cam.xyz + rd * (1.5 + x * x * far)) * x * 1.5; } } o += LAMP * g * far * .00085 * (.7 + .6 * nl(rd.xy * 2. + G.cam.w * .06).r); return vec4f(o, c0.a);
}`;
export const RESOLVE = BLIT + /* wgsl */`
// the world is drawn smaller and shifted by a fraction of a pixel each frame; the last frames, moved to where they now belong, fill in the rest
fn ycc(c: vec3f) -> vec3f { let k = c / (1. + dot(c, vec3f(.25, .5, .25))); return vec3f(dot(k, vec3f(.25, .5, .25)), k.r - k.b, -.5 * k.r + k.g - .5 * k.b); }
fn rgb(y: vec3f) -> vec3f { let t = y.x - .5 * y.z; let c = max(vec3f(t + .5 * y.y, y.x + .5 * y.z, t - .5 * y.y), vec3f(0.)); return c / max(1. - dot(c, vec3f(.25, .5, .25)), .02); }
fn old(uv: vec2f) -> vec3f { let sz = vec2f(textureDimensions(aoT)); let p = uv * sz; let c = floor(p - .5) + .5; let f = p - c; let w0 = f * (-.5 + f * (1. - .5 * f)); let w1 = 1. + f * f * (-2.5 + 1.5 * f); let w2 = f * (.5 + f * (2. - 1.5 * f)); let w3 = f * f * (-.5 + .5 * f); let m = w1 + w2; let a = (c - 1.) / sz; let b = (c + w2 / m) / sz; let d = (c + 2.) / sz;
  let s = textureSampleLevel(aoT, smpC, b, 0.) * m.x * m.y + textureSampleLevel(aoT, smpC, vec2f(b.x, a.y), 0.) * m.x * w0.y + textureSampleLevel(aoT, smpC, vec2f(a.x, b.y), 0.) * w0.x * m.y + textureSampleLevel(aoT, smpC, vec2f(d.x, b.y), 0.) * w3.x * m.y + textureSampleLevel(aoT, smpC, vec2f(b.x, d.y), 0.) * m.x * w3.y; let t = m.x * m.y + m.x * (w0.y + w3.y) + m.y * (w0.x + w3.x); return max(s.rgb / t, vec3f(0.)); }
@fragment fn fsResolve(i: FS) -> @location(0) vec4f {
  let sz = vec2f(textureDimensions(t)); let q = i.uv * sz + vec2f(G.right.w, G.up.w); let b = floor(q); var s = vec3f(0.); var w = 0.; var m1 = vec3f(0.); var m2 = vec3f(0.); var n = 0.; var near = 1e9; var here = 0.; var best = 0.;
  for (var y = -1.; y < 2.; y += 1.) { for (var x = -1.; x < 2.; x += 1.) { let e = b + vec2f(x, y); let c = textureLoad(t, vec2i(clamp(e, vec2f(0.), sz - 1.)), 0); let d = e + .5 - q; let ok = all(c.rgb >= vec3f(0.)) && all(c.rgb < vec3f(6.)); if (!ok) { continue; } let k = exp(-3.2 * dot(d, d)); let v = ycc(c.rgb); s += v * k; w += k; m1 += v; m2 += v * v; n += 1.; near = min(near, c.a); if (k > best) { best = k; here = c.a; } } }
  if (n < 1.) { return vec4f(0., 0., 0., 400.); } let now = s / w; let h = G.hvp * vec4f(G.cam.xyz + normalize(rayOf(i.uv)) * min(near, 900.), 1.); let u = h.xy / h.w * vec2f(.5, -.5) + .5;
  if (G.fwd.w > .5 || here == 400. || h.w < .05 || any(u < vec2f(0.)) || any(u > vec2f(1.))) { return vec4f(rgb(now), here); }
  m1 /= n; let sg = sqrt(max(m2 / n - m1 * m1, vec3f(0.))) * 1.15 + .002; let o = ycc(old(u)); let r = (o - m1) / sg; let g = max(max(abs(r.x), abs(r.y)), abs(r.z)); let hc = select(o, m1 + (o - m1) / g, g > 1.);
  return vec4f(rgb(mix(hc, now, .05 + .13 * best)), here); }`;
export const DROPS = /* wgsl */`
struct O { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) m: vec3f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) b: vec4f) -> O { // x y rx ry | cos sin seed strength
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.; let l = q * a.zw * 1.25; let p = a.xy + vec2f(l.x * b.x - l.y * b.y, l.x * b.y + l.y * b.x); var o: O; o.pos = vec4f(p.x / .64, (p.y + .03) / .71 * 2. - 1., 0., 1.); o.q = q * 1.25; o.m = vec3f(b.xy, b.z); return o; }
@fragment fn fs(i: O) -> @location(0) vec4f {
  let a = atan2(i.q.y, i.q.x); let r = length(i.q) * (1. + .13 * sin(a * 2. + i.m.z * 40.) + .09 * sin(a * 3. + i.m.z * 91.)); if (r > 1.) { discard; } let h = sqrt(1. - r * r); if (i.m.z > 5.) { return vec4f(.5, .5, 1., smoothstep(1., .55, r + .25 * sin(a * 5. + i.m.z * 77.))); } let n = i.q * (.35 + .65 * r); let w = vec2f(n.x * i.m.x - n.y * i.m.y, n.x * i.m.y + n.y * i.m.x);
  return vec4f(w * .5 + .5, 0., smoothstep(1., .82, r)); }`;
export const COCKPIT = COMMON + /* wgsl */`
struct Cab { vp: mat4x4f, cam: vec4f, toWorld: mat4x4f, parts: array<mat4x4f, 17>, caps: array<vec4f, 8>, head: vec4f, light: vec4f, wip: vec4f, gauge: vec4f, wip2: array<vec4f, 16>, pvp: mat4x4f, blade: vec4f, dmg: vec4f, dm2: vec4f, bones: array<mat4x4f, 30> }; // dmg: cracked glass, where it was hit, folded bonnet, which side | dm2: mist on the inside, steam
@group(1) @binding(0) var<uniform> C: Cab;   // light: front left right mode | wip: angle, dir, _, _
@group(1) @binding(1) var world: texture_2d<f32>;
@group(1) @binding(2) var drops: texture_2d<f32>;
@group(1) @binding(3) var ui: texture_2d<f32>;
@group(1) @binding(4) var visT: texture_3d<f32>;
@group(1) @binding(5) var prb: texture_2d<f32>;   // live view of the surroundings, all round
@group(1) @binding(6) var hist: texture_2d<f32>;  // the cabin itself, one frame ago (alpha = distance)
@group(1) @binding(7) var giC: texture_2d<f32>;   // light bouncing between cabin surfaces, alpha = how closed in
@group(1) @binding(9) var shT: texture_2d<f32>;   // traced: share of each window (front, left, right) in plain sight, alpha = distance
fn seen(uv: vec2f, d: f32) -> vec3f { let sz = vec2f(textureDimensions(shT)); let q = uv * sz - .5; let b = floor(q); let f = q - b; var s = vec3f(0.); var w = 0.; for (var k = 0; k < 4; k++) { let o = vec2f(f32(k & 1), f32(k >> 1)); let e = textureLoad(shT, vec2i(clamp(b + o, vec2f(0.), sz - 1.)), 0); let g = mix(1. - f, f, o); let h = (g.x * g.y + .02) * (exp(-abs(e.a - d) * 60.) + 1e-4); s += e.rgb * h; w += h; } return s / w; }
fn giAt(uv: vec2f, d: f32) -> vec4f { let sz = vec2f(textureDimensions(giC)); let b = floor(uv * sz); var s = vec4f(0.); var w = 0.; for (var y = -1.; y < 2.; y += 1.) { for (var x = -1.; x < 2.; x += 1.) { let c = (b + .5 + vec2f(x, y) * 1.9) / sz; let e = (c - uv) * sz; let z = textureSampleLevel(hist, smpC, c, 0.).a; let k = exp(-dot(e, e) * .13) * (exp(-abs(z - d) * 70.) + 1e-4); s += textureSampleLevel(giC, smpC, c, 0.) * k; w += k; } } return s / w; }
@group(1) @binding(8) var lampT: texture_2d<f32>; // colour of each patch of window: six ahead, two left, two right, one overhead
fn lamp(k: i32) -> vec3f { return textureLoad(lampT, vec2i(k, 0), 0).rgb; }
fn probe(d: vec3f, l: f32) -> vec3f { let w = (C.toWorld * vec4f(d, 0.)).xyz; let q = prbUV(w); let k = max(length(q.xy) - .98, 0.); let c = textureSampleLevel(prb, smpC, q.xy * vec2f(.5, -.5) + .5, l).rgb; if (k <= 0.) { return c; } let b = sky(normalize(vec3f(w.x, abs(w.y), w.z))) * mix(.10, 1., G.p.x) * smoothstep(-.15, .5, w.y); return mix(c, b, sat(k * 6.)); }
fn prev(p: vec3f) -> vec3f { let q = C.pvp * vec4f(p, 1.); return vec3f(q.xy / max(q.w, .001) * vec2f(.5, -.5) + .5, q.w); }
fn visAt(p: vec3f, n: vec3f) -> vec3f { let q = p + n * .042; return textureSampleLevel(visT, smpC, (q - vec3f(-.7, -.35, -1.)) / vec3f(1.4, 1.4, 2.), 0.).rgb; }
struct VO { @invariant @builtin(position) pos: vec4f, @location(0) @interpolate(perspective, centroid) p: vec3f, @location(1) @interpolate(perspective, centroid) n: vec3f, @location(2) @interpolate(flat) mat: f32, @location(3) @interpolate(flat) part: f32, @location(4) @interpolate(perspective, centroid) aux: vec3f, @location(5) a: f32, @location(6) @interpolate(perspective, centroid) nb: vec3f };
// a normal turned towards the eye. At the very rim of a round shape it is only brought back to the edge: turning it over there made single pixels mirror the sky
fn face(n: vec3f, V: vec3f) -> vec3f { let d = dot(n, V); if (d > .03) { return n; } if (d < -.45) { return -n; } return normalize(n + V * (.03 - d)); }
fn arcTo(a: vec3f, b: vec3f, v: vec3f) -> vec3f { let w = cross(a, b); return v + cross(w, v) + cross(w, cross(w, v)) / max(1. + dot(a, b), .08); }
@vertex fn vs(@location(0) p0: vec3f, @location(1) n0: vec3f, @location(2) m: vec2f, @location(3) aux: vec4f) -> VO { var o: VO; let M = C.parts[u32(m.y)]; var p = p0; var n = n0; if (m.x == 6. && aux.w >= 3.) { let e = aux.w - 2.; let bo = u32(e); let w = fract(e); let h = select(15u, 0u, m.y == 14.); let pa = select(bo - 1u, 0u, (bo - 1u) % 3u == 0u); let A = C.bones[h + bo]; let B = C.bones[h + pa]; p = mix((A * vec4f(p0, 1.)).xyz, (B * vec4f(p0, 1.)).xyz, w); n = normalize(mix((A * vec4f(n0, 0.)).xyz, (B * vec4f(n0, 0.)).xyz, w)); } if (m.x == 32. && C.dmg.z > .02) { let k = sat(C.dmg.z); let s = clamp(1. + C.dmg.w * p.x * 1.6, .35, 1.6); let e = (p.z + 1.20 - .12 * k) / .17; p.y += k * s * (.105 * exp(-abs(e) * 1.5) * (1. + .30 * sin(p.x * 11. + 2.)) + .010 * sin(p.x * 23. + p.z * 31.) - .07 * smoothstep(-1.45, -1.85, p.z)); p.z += k * .10 * smoothstep(-.9, -1.6, p.z); } let q = M * vec4f(p, 1.); o.p = q.xyz; o.n = (M * vec4f(n, 0.)).xyz; if (m.y > 9.5) { let l = vec3f(length(M[0].xyz), length(M[1].xyz), length(M[2].xyz)); let k = n / l; o.n = (M * vec4f(k / l, 0.)).xyz; } o.pos = C.vp * q; o.mat = m.x; o.part = m.y; o.aux = aux.xyz; o.a = 1.; o.nb = n0; return o; }
@vertex fn vsWiper(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) m: vec2f, @location(3) aux: vec4f, @builtin(instance_index) k: u32) -> VO { // smeared over the shutter
  var o: VO; let c = C.wip2[k].x; let s = C.wip2[k].y; let q = C.parts[3] * vec4f(p.x * c - p.y * s, p.x * s + p.y * c, p.z, 1.); o.p = q.xyz - C.parts[3][2].xyz * (.0165 + .0956 * (q.x * q.x - .003)); o.n = (C.parts[3] * vec4f(n.x * c - n.y * s, n.x * s + n.y * c, n.z, 0.)).xyz; o.pos = C.vp * vec4f(o.p, 1.); o.mat = m.x; o.part = 3.; o.nb = n; o.aux = aux.xyz; o.a = C.wip.z; return o; }
fn capOcc(p: vec3f, l: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 { // soft shadow of a capsule from a wide window
  let ba = b - a; let oa = p - a; let bd = dot(ba, l); let bb = dot(ba, ba); let od = dot(oa, l); let ob = dot(oa, ba); let den = max(bb - bd * bd, 1e-4); let t2 = clamp((ob - bd * od) / den, 0., 1.); let t = max(0.02, t2 * bd - od); let d = length(oa + l * t - ba * clamp((ob + bd * t) / bb, 0., 1.)) - r; return smoothstep(-.35, .5, d / (t * .75 + .03)); }
fn near(p: vec3f, n: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 { let ba = b - a; let v = a + ba * sat(dot(p - a, ba) / dot(ba, ba)) - p; let d = length(v); return 1. - sat(dot(n, v / d) * .7 + .3) * sat(r * r / (d * d)) * .85; }
fn shadow(p: vec3f, l: vec3f, self1: f32) -> f32 { var s = 1.; for (var k = 0; k < 4; k++) { if (self1 == 2. && (k == 0 || k == 1)) { continue; } if (self1 == 3. && k > 1) { continue; } s *= capOcc(p, l, C.caps[k * 2].xyz, C.caps[k * 2 + 1].xyz, C.caps[k * 2].w); } return s; }
fn win(p: vec3f, n: vec3f, c: vec3f, nw: vec3f, area: f32, wrap: f32) -> f32 { let v = c - p; let d2 = dot(v, v); let l = v / sqrt(d2); return sat((dot(n, l) + wrap) / (1. + wrap)) * sat(dot(-l, nw) * 1.3 + .1) * area / (d2 + area * .5); }
const HIDE = .32;
fn box2(q: vec2f, c: vec2f, h: vec2f, s: f32) -> f32 { let d = h - abs(q - c); return smoothstep(-s, s, d.x) * smoothstep(-s, s, d.y); }
fn winMask(p: vec3f, r: vec3f, s: f32) -> f32 { // how much of this ray, blurred by s, leaves through the screen or a side window
  var m = 0.; { let tz = (-.64 - p.z) / min(r.z, -.02); let a = p + r * tz; m = box2(a.xy, vec2f(0., .69), vec2f(.59, .28), s) * smoothstep(-.02, -.10, r.z); }
  let sx = sign(r.x); let tx = (sx * .67 - p.x) / (sx * max(abs(r.x), .02)); let b = p + r * tx; m = max(m, box2(b.zy, vec2f(.12, .69), vec2f(.60 - (b.y - .4) * .3, .28), s) * smoothstep(.02, .10, abs(r.x))); return m; }
// mirror ray: first against the cabin as it stood a frame ago, then out through the windows into the live surroundings
fn trace(p: vec3f, r: vec3f, lod: f32, j: f32) -> vec4f { var t = .018 + .02 * j; for (var k = 0; k < 9; k++) { let q = p + r * t; let s = prev(q); if (s.z < .03 || any(s.xy < vec2f(0.)) || any(s.xy > vec2f(1.))) { break; } let h = textureSampleLevel(hist, smpC, s.xy, 1.); let d = length(q - C.cam.xyz); if (h.a < d - .003 && h.a > d - t * .55 - .02) { let e = min(min(s.x, 1. - s.x), min(s.y, 1. - s.y)); return vec4f(textureSampleLevel(hist, smpC, s.xy, lod).rgb, smoothstep(0., .05, e)); } t *= 1.62; } return vec4f(0.); }
fn env(p: vec3f, r: vec3f, ro: f32, j: f32) -> vec3f { let m = winMask(p, r, .03 + ro * .2); var c = vec3f(.006, .0065, .007); if (m > 0.) { c = mix(c, probe(r, ro * 7.) * 1.1, m); } let h = trace(p, r, ro * 6., j); return mix(c, h.rgb, h.a); }
fn tri(p: vec3f, n: vec3f, k: f32) -> vec4f { let a = abs(n); if (a.x > a.y && a.x > a.z) { return nz(p.zy * k); } if (a.y > a.z) { return nz(p.xz * k); } return nz(p.xy * k); }
fn triB(p: vec3f, n: vec3f, k: f32, st: f32) -> vec3f { let h = tri(p, n, k).r + tri(p, n, k * 2.7).g * .35; let dx = dpdx(p); let dy = dpdy(p); let r1 = cross(dy, n); let r2 = cross(n, dx); let det = dot(dx, r1); let g = sign(det) * (dpdx(h) * r1 + dpdy(h) * r2); return normalize(abs(det) * n - st * g); }
fn clothN(p: vec3f, n: vec3f, k: i32, size: f32, st: f32) -> vec4f { // woven detail: bent normal + relative brightness
  let a = abs(n); var u = p.xy; var T = vec3f(1., 0., 0.); var B = vec3f(0., 1., 0.); if (a.x > a.y && a.x > a.z) { u = p.zy; T = vec3f(0., 0., 1.); } else if (a.y > a.z) { u = p.xz; B = vec3f(0., 0., 1.); } let t = textureSampleBias(clothT, smp, u / size, k, -.5); let g = (t.rg * 2. - 1.) * st; return vec4f(normalize(n + T * g.x + B * g.y), t.b * 2.); }
fn foldH(p: vec3f, k: f32) -> f32 { let w = nl(p.xy * k * .11 + p.z * .7).r - .5; let a = nl(vec2f(p.x * .9 + p.y * .45 + w * .10, p.z * .35 + p.y * .8) * k * .30).b; let b = nl(vec2f(p.z * .8 - p.y * .5 + w * .08, p.x * .7) * k * .42 + .37).b; return pow(a, 2.4) + .7 * pow(b, 2.8) + .7 * w; }
fn fold(p: vec3f, n: vec3f, k: f32, st: f32) -> vec3f { let h = foldH(p, k); let dx = dpdx(p); let dy = dpdy(p); let r1 = cross(dy, n); let r2 = cross(n, dx); let det = dot(dx, r1); return normalize(abs(det) * n - st * sign(det) * (dpdx(h) * r1 + dpdy(h) * r2)); }
fn uiAt(x: f32, y: f32, w: f32, h: f32, uv: vec2f) -> vec4f { return textureSampleBias(ui, smpC, (vec2f(x, y) + vec2f(w, h) * uv) / 2048., -.6); }
const LF = 7.2; const LS = .80; const LG = 1.35;
fn is(m: f32, k: f32) -> bool { return abs(m - k) < .1; }
// outside, in the rain: painted panels, satin black where they would dazzle, water standing on them in beads and running back with the wind
fn nose(i: VO, n0: vec3f, V: vec3f) -> vec4f { var n = n0; let x = i.aux.x; let t = i.aux.y; let a = abs(x); let id = i.aux.z; let fw = max(fwidth(i.p.x), fwidth(i.p.z)) + 1e-5; var al = vec3f(.30, .305, .30); var ro = .07; var f0 = .045;
  let blk = smoothstep(fw, -fw, a - .315); let red = smoothstep(fw, -fw, abs(a - .345) - .021); al = mix(al, vec3f(.30, .018, .016), red); al = mix(al, vec3f(.017, .018, .019), blk); ro = mix(ro, .32, blk);
  let g = nz(i.p.xz * vec2f(2.1, 1.3)); let g2 = nz(i.p.xz * 7. + .4); al *= .86 + .24 * g.r; al = mix(al, vec3f(.060, .050, .038), smoothstep(.52, .80, g.r * .6 + g2.r * .4 + .22 * smoothstep(.55, .75, a)) * .45);
  let seam = min(min(abs(a - .588) + step(t, -.02), abs(t - .965) + step(.588, a)), 1.); al *= 1. - .92 * smoothstep(.0022 + fw * .6, .0008, seam) * step(id, .5);
  if (id > 1.5) { al = vec3f(.42, .42, .41); ro = .16; f0 = .55; } else if (id > .5) { al = vec3f(.014, .0145, .015); ro = .36; }
  if (C.dmg.z > .02 && id < .5) { let gn = normalize(cross(dpdx(i.p), dpdy(i.p))); n = normalize(mix(n, select(gn, -gn, dot(gn, V) < 0.), sat(C.dmg.z * 2.5))); al = mix(al, vec3f(.24, .245, .25), smoothstep(.62, .72, g2.r) * sat(C.dmg.z * 1.6)); }
  // beads: random size and place in each cell, gone when smaller than a pixel. Rivulets creep towards the screen
  var wet = 0.; for (var k = 0; k < 2; k++) { let sc = select(74., 128., k == 1); let q = i.p.xz * sc; let c = floor(q); let h = h21(c + f32(k) * 41.); let o = fract(q) - .5 - (vec2f(h21(c + 3.), h21(c + 9.)) - .5) * .5; let r = .10 + .26 * h * h; let l = length(o); let m = smoothstep(r, r * .72, l) * step(.36, h21(c + 17.)) * smoothstep(1.1, .45, fw * sc) * step(.4, n.y); n = normalize(n + vec3f(o.x, 0., o.y) / r * m * .62); wet = max(wet, m); }
  let run = nl(vec2f(i.p.x * 17., i.p.z * 1.6 - G.cam.w * .22)); let rv = smoothstep(.60, .74, run.r) * step(.4, n.y); n = normalize(n + vec3f(run.g - .5, 0., run.r - .6) * rv * .5); ro = mix(ro, .04, max(rv, wet));
  let R = reflect(-V, n); let nv = sat(dot(n, V)); let F = f0 + (1. - f0) * pow(1. - nv, 5.) * (1. - ro * .8); let ao = mix(.35, 1., smoothstep(-.02, .10, t)); let E = probe(n, 5.6) * 1.05; let up = max(R.y, .02); let sp = probe(normalize(vec3f(R.x, up, R.z)), ro * 7. + .4) * 1.05;
  let c = (al * E * (1. - F) * select(1., .25, id > 1.5) + sp * select(vec3f(F), al * 1.5, id > 1.5)) * ao; return vec4f(c, length(C.cam.xyz - i.p)); }
@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let mode = C.light.w; let V = normalize(C.cam.xyz - i.p); var n = face(normalize(i.n), V); let m = i.mat; if (is(m, 32.)) { if (mode == 1.) { discard; } return nose(i, n, V); }
  var al = vec3f(.02); var ro = .6; var f0 = .04; var em = vec3f(0.); var self1 = 0.; let ax = i.aux;
  if (is(m, 0.)) { let q = tri(i.p, n, 2.2); al = vec3f(.049, .0515, .055) * (.75 + .5 * q.r); n = triB(i.p, n, 7.5, .0008); ro = .50 + .2 * q.r; let w = clothN(i.p, n, 3, .30, .30); n = w.xyz; al *= mix(1., w.w, .30); if (i.p.z < -.55) { al *= mix(.16, 1.22, smoothstep(.02, .80, i.n.y)); } al += vec3f(.05) * smoothstep(.80, .92, tri(i.p, n, 1.1).b) * smoothstep(.62, .75, q.r); }
  else if (is(m, 1.)) { al = vec3f(.015, .016, .017); ro = .52; f0 = .035; n = triB(i.p, n, 9., .0006); }
  else if (is(m, 2.)) { let a = ax.x; let st = smoothstep(.070, .064, abs(a - 1.5708)); al = mix(vec3f(.024, .024, .026) * (.6 + .9 * nz(vec2f(a * 1.6, ax.y * .3)).g), vec3f(.40, .25, .03), st); ro = mix(.52, .70, nz(vec2f(a * 2.1, ax.y * .4)).b); f0 = .05; n = triB(ax, n, 9., .0006); { let w = clothN(i.p, n, 2, .16, .8); n = w.xyz; al *= w.w * w.w; } let wear = smoothstep(.45, .8, nz(vec2f(a * .8, ax.y * .15)).r); al *= 1. + wear * .9; let seam = smoothstep(.05, .02, abs(sin(ax.y * .5 - .6))); al *= 1. - .5 * seam; }
  else if (is(m, 4.)) { al = vec3f(.032, .034, .036); ro = .36; f0 = .07; if (i.part == 1.) { let lu = (ax.xy - vec2f(-.021, -.148)) / vec2f(.042, .016); if (all(lu > vec2f(0.)) && all(lu < vec2f(1.))) { al += uiAt(0., 640., 256., 64., vec2f(lu.x, 1. - lu.y)).r * .32; } n = triB(ax, n, 30., .0002); } }
  else if (is(m, 5.)) { al = vec3f(.050, .033, .015); al *= .7 + .6 * nz(vec2f(ax.y * 2., ax.x * 9.)).g; ro = .34; f0 = .35; }
  else if (is(m, 6.)) { // washed grey nomex glove: weave, seams, grime
    let onRim = i.part == 1. || i.part == 14.; let np = n; var nr = normalize(i.nb); if (dot(normalize(i.n), np) < 0.) { nr = -nr; } let nr0 = nr; if (onRim) { n = nr; } let q = tri(ax, n, 9.); let gp = select(i.p, ax, onRim); al = select(vec3f(.0370, .0364, .0345), vec3f(.066, .0642, .0596), onRim) * (.74 + .52 * tri(gp, n, 4.).r) * (.86 + .28 * tri(gp, n, 30.).g); ro = .92; n = fold(gp, n, 6.5, .0030); al *= .60 + .58 * smoothstep(.12, .80, foldH(gp, 4.6)); al *= mix(vec3f(.70, .69, .67), vec3f(1.08), smoothstep(.34, .62, tri(gp, n, 2.2).r)); { let w = clothN(gp, n, 0, .17, .9); n = w.xyz; al *= w.w; } if (onRim) { n = face(normalize(np + arcTo(nr0, np, n - nr0)), V); self1 = select(3., 2., i.part == 14.); let sx = ax.x + .004 - (ax.y + .03) * .16; al *= 1. + 1.1 * smoothstep(.0014, .0005, abs(sx)) * smoothstep(.022, .034, ax.z) * smoothstep(.0, -.012, ax.y); let gr = smoothstep(-.004, -.034, ax.x) * .7; al = mix(al, al * vec3f(.42, .40, .38), gr); al *= mix(1., .5, smoothstep(.012, .0, abs(abs(ax.y - .002) - .046)) * .5); }
    else { let sm = smoothstep(.034, .016, abs(abs(ax.y) - 1.9)); al *= 1. + 1.1 * sm; al *= mix(1., .55, smoothstep(.012, .0, abs(ax.x - .452))); self1 = 2. + ax.z; } }
  else if (is(m, 7.)) { let q = nz(vec2f(ax.x * 5., ax.y * .3)); al = vec3f(.0155, .0155, .0158) * (.7 + .7 * q.r); ro = .88; let fp = vec3f(ax.x * .55, sin(ax.y) * .05, cos(ax.y) * .05 + ax.x * .2); n = fold(fp, n, 7., .0040); let fh = foldH(fp, 7.); al *= .62 + .75 * smoothstep(.05, .75, fh); al = mix(al, vec3f(.045, .044, .042), smoothstep(.55, .95, fh + .3 * (q.g - .5)) * .30); al *= 1. - .35 * smoothstep(.0045, .0015, abs(fract(ax.x * 5.5 + .12 * sin(ax.y + 1.)) - .5) / 5.5) * step(.70, ax.x); al *= 1. + 2.2 * smoothstep(.0035, .0018, abs(ax.x - .845 - .02 * sin(ax.y))); { let w = clothN(vec3f(ax.x, sin(ax.y) * .05, cos(ax.y) * .05), n, 1, .15, .8); n = w.xyz; al *= w.w; } self1 = 2. + ax.z; if (ax.z < .5) { let lu = vec2f((ax.x - .40) / .23, (ax.y - 3.75) / .75); if (all(lu > vec2f(0.)) && all(lu < vec2f(1.))) { al = mix(al, vec3f(.07, .22, .21), uiAt(0., 520., 512., 96., vec2f(1. - lu.x, lu.y)).r * .85); } } al = mix(al, vec3f(.12), smoothstep(.022, .010, abs(ax.y - 5.3)) * .5); }
  else if (is(m, 8.)) { al = vec3f(.120, .016, .017) * (.65 + .5 * tri(i.p, n, 26.).g) * (.72 + .5 * tri(i.p, n, 4.).r); ro = .8; n = fold(i.p, n, 9., .0022); if (ax.z > .5) { let w = abs(ax.x); al *= 1. - .6 * smoothstep(.0022, .0, abs(w - .031)); al = mix(al * vec3f(.80, 1.25, 1.25), vec3f(.13, .07, .065), smoothstep(.0007, .0003, abs(w - .0285)) * step(.4, fract(ax.y * 210.)) * .5); al = mix(al, vec3f(.007, .0072, .008), smoothstep(.0355, .0372, w)); } }
  else if (is(m, 9.)) { // painted shell: black crown with silver bands, red cheek, white bolt
    let p = ax; let x = abs(p.x); al = vec3f(.011, .012, .014); let b1 = p.y - .078 + p.z * .30; al = mix(al, vec3f(.12, .123, .127), smoothstep(.002, -.002, abs(b1) - .013) * smoothstep(-.10, -.06, p.z)); let b2 = p.y - .118 + p.z * .16; al = mix(al, vec3f(.045, .046, .048), smoothstep(.002, -.002, abs(b2) - .007));
    let ck = smoothstep(.002, -.002, p.y + .052 - (p.z - .012) * .95 + .012); al = mix(al, vec3f(.019, .022, .024), smoothstep(-.03, -.05, p.y) * smoothstep(-.02, -.05, p.z)); al = mix(al, vec3f(.085, .007, .008), ck * smoothstep(-.112, -.106, p.z - p.y * .3)); let zg = abs(p.y + .086 - p.z * .14); let wd = .017 * smoothstep(-.085, .045, p.z); al = mix(al, vec3f(.006), smoothstep(.0012, -.0012, zg - wd - .0035) * step(-.085, p.z)); al = mix(al, vec3f(.17, .168, .155), smoothstep(.0012, -.0012, zg - wd) * step(-.083, p.z)); al = mix(al, vec3f(.085, .007, .008), smoothstep(.0012, -.0012, zg - .010 * smoothstep(-.015, .075, p.z)) * step(-.015, p.z)); al = mix(al, vec3f(.012), smoothstep(-.122, -.127, p.y)); for (var k = 0.; k < 2.; k += 1.) { let sl = max(abs(p.z + .128 - k * .017 + (p.y + .09) * .25) - .0030, abs(p.y + .090) - .0105); al = mix(al, vec3f(.002), smoothstep(.0012, -.0008, sl)); } let kl = p.y + .052 - (p.z - .012) * .95 + .012; al = mix(al, vec3f(.115, .112, .105), smoothstep(.0022, .0010, abs(kl)) * smoothstep(0., .002, abs(p.y + .086 - p.z * .14) - .017 * smoothstep(-.085, .045, p.z) - .0035) * smoothstep(-.112, -.106, p.z - p.y * .3)); let sp2 = p.zy; let g1 = nz(sp2 * 6.); let g2 = nz(sp2 * 21. + .3); let hair = smoothstep(.84, .93, nz(vec2f(sp2.x * 1.7 + sp2.y * 1.1, (sp2.y - sp2.x * .45) * 34.)).b) + smoothstep(.86, .94, nz(vec2f(sp2.x * 1.2 - sp2.y * 1.9 + .4, (sp2.x + sp2.y * .7) * 30.)).b); let film = smoothstep(.04, -.12, p.y) * (.35 + .9 * smoothstep(.35, .7, g1.r)); let chip = smoothstep(.14, .07, g2.a) * step(.72, g1.g) * smoothstep(-.02, -.09, p.z); al = mix(al, al * .72 + vec3f(.019, .018, .016), film * .55); al = mix(al, vec3f(.13, .13, .125), chip * .8); al += .020 * hair * smoothstep(.3, .6, g1.g); n = triB(ax, n, 5., .00007); ro = .06 + .10 * g1.r + .22 * film * .6 + .05 * hair; f0 = .075; self1 = 1.; }
  else if (is(m, 10.)) { al = vec3f(.004, .005, .006); ro = .035; }
  else if (is(m, 11.)) { let t = uiAt(0., 0., 512., 340., vec2f(ax.x, 1. - ax.y)).rgb; em = lin(t) * 1.05; al = vec3f(.004); ro = .16; }
  else if (is(m, 12.) || is(m, 33.)) { // grey powder coat: rubbed bright at the edges, stained and scratched by gloves
    let gw = tri(i.p, n, 3.1); let sc = tri(i.p, n, 17.); al = vec3f(.125, .129, .133) * (.62 + .55 * gw.r) * (.80 + .4 * sc.r); ro = .40 + .22 * gw.g; f0 = .06; n = triB(i.p, n, 24., .0005); al *= 1. - .45 * smoothstep(.50, .72, tri(i.p, n, 1.3).r + .15 * sc.r);
    if (m > 32.) { let e = min(min(ax.x, 1. - ax.x) * .166, min(ax.y, 1. - ax.y) * .236); let chip = smoothstep(.0040, .0008, e + (gw.r - .5) * .005 + (sc.r - .5) * .005); al = mix(al, vec3f(.26, .265, .27), chip * .7); let q = ax.xy * vec2f(1., 1.42); let s1 = nz(vec2f(q.x * .55 + q.y * .32, (q.y * .92 - q.x * .5) * 7.)).b; let s2 = nz(vec2f(q.x * .3 - q.y * .8 + .4, (q.x + q.y * .35) * 9.)).b; al += .075 * (smoothstep(.80, .90, s1) + smoothstep(.83, .92, s2)) * smoothstep(.35, .7, gw.g); let hs = length((ax.xy - vec2f(.38, .81)) * vec2f(.166, .236)); al *= 1. - .30 * smoothstep(.034, .016, hs);
      let t = uiAt(512., 0., 512., 728., vec2f(ax.x, 1. - ax.y)); al = mix(al, vec3f(.012), sat(t.b - t.r)); al = mix(al, vec3f(.40, .40, .38), t.r * .85 * (.65 + .5 * sc.r)); } else { al *= .85; al = mix(al, vec3f(.20), smoothstep(.70, .85, gw.r + .3 * (sc.r - .5)) * .22); } }
  else if (is(m, 13.)) { al = vec3f(.26, .016, .016); ro = .34; }
  else if (is(m, 14.)) { em = vec3f(.18, 1.35, .10); }
  else if (is(m, 15.)) { al = vec3f(.21, .216, .22) * (.8 + .3 * tri(i.p, n, 2.).r); ro = .4; }
  else if (is(m, 16.)) { al = vec3f(.15, .15, .148); ro = .32; f0 = .32; }
  else if (is(m, 35.)) { al = vec3f(.19, .192, .19) * (.75 + .5 * tri(i.p, n, 9.).r); ro = .42; }
  else if (is(m, 36.)) { al = vec3f(.055, .057, .060) * (.6 + .8 * tri(ax, n, 14.).r); ro = .28; f0 = .26; self1 = 1.; }
  else if (is(m, 37.)) { al = vec3f(.046, .050, .058) * (.7 + .6 * tri(i.p, n, 7.).r); ro = .62; let w = clothN(i.p, n, 3, .16, .7); n = w.xyz; al *= w.w; }
  else if (is(m, 17.)) { al = vec3f(.20, .19, .165); al = mix(al, vec3f(.03), uiAt(0., 400., 256., 90., vec2f(ax.x, 1. - ax.y)).r); }
  else if (is(m, 18.)) { al = vec3f(.016, .017, .019); ro = .4; f0 = .06; em = vec3f(.05, .055, .06) * sat(n.y) * C.light.x; }
  else if (is(m, 19.)) { al = vec3f(.011, .012, .013); ro = .5; }
  else if (is(m, 20.)) { al = vec3f(.055, .085, .10); ro = .42; f0 = .06; }
  else if (is(m, 21.)) { al = vec3f(.88, .24, .02); ro = .35; } else if (is(m, 22.)) { al = vec3f(.05, .52, .44); ro = .35; }
  else if (is(m, 23.)) { al = vec3f(.016, .018, .021); ro = .75; if (ax.z > .306) { let tr = step(.55, fract(ax.x * 11. + abs(ax.y) * 7.)); al *= .5 + tr; } else { al *= 1. + .5 * step(.9, fract(ax.z * 60.)); } }
  else if (is(m, 24.)) { al = vec3f(.30, .33, .35); ro = .34; f0 = .3; }
  else if (is(m, 25.)) { al = vec3f(.013, .014, .015); ro = .7; } else if (is(m, 26.)) { al = vec3f(.0050, .0053, .006); ro = .85; if (i.part == 0. && C.dmg.z > .02 && i.p.z < -.84) { n = normalize(cross(dpdx(i.p), dpdy(i.p))); if (dot(n, V) < 0.) { n = -n; } let w = tri(i.p, n, 5.); al = mix(vec3f(.060, .064, .070), vec3f(.26, .265, .27), smoothstep(.60, .72, w.r) * sat(C.dmg.z * 2.)); ro = .34; } }
  else if (is(m, 38.)) { // the stage clock: a rugged screen, a little dusty
    let du = dpdx(ax.xy) * .25; let dv = dpdy(ax.xy) * .25; var t = vec3f(0.); for (var k = 0; k < 4; k++) { let u = ax.xy + du * f32((k & 1) * 2 - 1) + dv * f32((k >> 1) * 2 - 1); t += lin(uiAt(1024., 0., 640., 352., clamp(vec2f(u.x, 1. - u.y), vec2f(.002), vec2f(.998))).rgb); } em = t * .25 * .82 * mix(.75, 1.05, G.p.x); al = vec3f(.006) + .010 * smoothstep(.6, .8, tri(i.p, n, 9.).r); ro = .17; }
  else if (is(m, 27.)) { al = vec3f(.045, .048, .050); ro = .5; if (ax.z > .5) { let k = ax.z - 1.; let c = vec2f(k % 4., floor(k / 4.)); al *= 1.45 * (.7 + .6 * tri(i.p, n, 11.).r); al += .05 * smoothstep(.80, 1., max(abs(ax.x), abs(ax.y))) * step(.2, n.z); let uv = clamp(ax.xy * .5 + .5, vec2f(.02), vec2f(.98)); al = mix(al, vec3f(.40), uiAt(c.x * 128., 736. + c.y * 128., 128., 128., vec2f(uv.x, 1. - uv.y)).r * step(.3, n.z)); } }
  else if (is(m, 28.)) { al = vec3f(.03, .045, .12); ro = .3; } else if (is(m, 29.)) { al = vec3f(.035, .05, .058); }
  else if (is(m, 30.)) { al = vec3f(.0155, .0155, .0162) * (.7 + .6 * tri(i.p, n, 12.).r); ro = .9; n = fold(i.p, n, 7., .0050); al *= .62 + .75 * smoothstep(.05, .75, foldH(i.p, 7.)); let w = clothN(i.p, n, 1, .15, .8); n = w.xyz; al *= w.w; }
  else if (is(m, 31.)) { let fm = smoothstep(.034, .018, length(vec2f(ax.x, (ax.y + .030) * .85))) * step(ax.z, -.05); al = mix(vec3f(.007, .0072, .008), vec3f(.150, .078, .060), fm); ro = mix(.95, .6, fm); self1 = 1.; n = fold(ax, n, 7., .002); } 

  if (mode == 1.) { // breakdown: matte studio clay
    if (is(m, 37.) || is(m, 19.) || is(m, 15.) || is(m, 32.) || is(m, 18.) || (is(m, 26.) && i.part == 0.) || (is(m, 0.) && abs(i.p.x) > .657)) { discard; }
    ro = max(ro, .38); f0 = min(f0, .08); em *= select(.0, 1., is(m, 11.) || is(m, 38.));
    if (is(m, 6.) || is(m, 9.)) { al = vec3f(.62, .63, .61); } if (is(m, 7.) || is(m, 30.) || is(m, 33.)) { al = vec3f(.105, .165, .20); } if (is(m, 0.) || is(m, 12.) || is(m, 27.)) { al = vec3f(.045, .068, .080); } if (is(m, 8.)) { al = vec3f(.90, .19, .04); } if (is(m, 25.)) { al = vec3f(.024, .036, .044); } if (is(m, 1.)) { al = vec3f(.055, .085, .10); } if (is(m, 2.) && al.r < .1) { al = vec3f(.018, .024, .030); } if (is(m, 10.)) { al = vec3f(.02, .05, .08); ro = .16; }
    let k = normalize(vec3f(-.5, .9, .35)); let r = normalize(vec3f(.8, .35, .7)); let kl = sat(dot(n, k) * .75 + .25); let rm = pow(1. - sat(dot(n, V)), 3.); let ao = near(i.p, n, C.caps[0].xyz, C.caps[1].xyz, .05) * near(i.p, n, C.caps[2].xyz, C.caps[3].xyz, .05) * mix(.45, 1., smoothstep(-.46, .15, i.p.y));
    var c = al * (kl * kl * 1.5 + sat(dot(n, r)) * .38 * vec3f(.7, .9, 1.) + .13 * (n.y * .5 + .7)) * ao + rm * vec3f(.05, .085, .10) * ao + em; let H = normalize(k + V); c += pow(sat(dot(n, H)), mix(90., 8., ro)) * mix(.5, .03, ro) * ao; return vec4f(c, 1.); }

  // cabin lighting: the windows are area lights, and each patch of them shines with what is really passing behind it
  let lf = normalize(vec3f(0., .72, -.66) - i.p); let gn = normalize(i.n) * select(-1., 1., dot(i.n, V) > 0.); var vz = visAt(i.p, gn); vz.x = max(vz.x, .85 * smoothstep(.3, .9, gn.y) * smoothstep(-.50, -.66, i.p.z));
  let lw = normalize(vec3f(clamp(i.p.x, -.5, .5) * .7, .75, -.66) - i.p); let pq = prev(i.p); let vis = seen(pq.xy, length(C.cam.xyz - i.p)); vz = mix(vz, vis, .8); let sh = vis.x; let j = .5;
  let soft = select(.04, .34, is(m, 6.) || is(m, 7.) || is(m, 8.) || is(m, 30.)); /* cloth passes light round its curves */ var F = vec3f(0.); for (var y = 0; y < 2; y++) { for (var x = 0; x < 3; x++) { let c = vec3f((f32(x) - 1.) * .38, .54 + .28 * f32(y), -.72 + .165 * f32(y)); let v = c - i.p; let d2 = dot(v, v) + .02; let l = v / sqrt(d2); F += lamp(y * 3 + x) * (sat((dot(n, l) + soft) / (1. + soft)) * sat(.2 + dot(-l, vec3f(0., -.45, .89))) * .115 / (d2 + .05)); } } F *= sh;
  var S = vec3f(0.); for (var s = -1.; s < 2.; s += 2.) { let vs = select(vis.z, vis.y, s < 0.); if (vs < .01) { continue; } for (var z = 0.; z < 2.; z += 1.) { let c = vec3f(s * .68, .72, -.25 + z * .55); let v = c - i.p; let d2 = dot(v, v) + .02; let l = v / sqrt(d2); S += lamp(select(8, 6, s < 0.) + i32(z)) * (sat((dot(n, l) + .12) / 1.12) * sat(.1 + dot(-l, vec3f(-s, 0., 0.))) * .15 / (d2 + .06) * vs); } }
  var occ = near(i.p, n, C.caps[0].xyz, C.caps[1].xyz, .05) * near(i.p, n, C.caps[2].xyz, C.caps[3].xyz, .05); if (self1 >= 2.) { occ = 1.; } if (self1 != 1.) { occ *= near(i.p, n, C.head.xyz - vec3f(0., .05, 0.), C.head.xyz, .13); }
  // what the other surfaces of the cabin send on, from the frame before: it builds up bounce after bounce
  let gi = giAt(pq.xy, length(C.cam.xyz - i.p)); let ao = pow(gi.a, 1.45);
  var E = (F * LF + S * LS) * mix(.22, 1., ao) * 1.12; E += (vec3f(.004, .0044, .005) * dusk() * (.5 + C.light.x) + .28 * C.gauge.yzw * (.45 * vz.y + .45 * vz.z + .4 * vz.x) * (.7 - .3 * n.y)) * ao; E += gi.rgb * LG;
  if (i.part < .5 && !is(m, 19.)) { E += lamp(10) * .24 * ao * mix(.4, 1., vis.x) * smoothstep(-.61, -.74, i.p.z) * smoothstep(.15, .9, n.y); }
  let nv = sat(dot(n, V)); let Fr = f0 + (1. - f0) * pow(1. - nv, 5.) * select(pow(1. - ro, 1.6), 1. - ro, ro < .3); let R = reflect(-V, n); let mt = f0 > .25;
  // every surface mirrors: sharp on lacquer and glass, wide and soft on leather, plastic and cloth
  var sp = vec3f(0.); if (ro < .86) { let R2 = R; if (ro < .3) { sp = env(i.p + gn * .004, R2, ro, j); } else { let wm = winMask(i.p, R, .05 + ro * .55); sp = mix(gi.rgb * .6, probe(R, ro * 7.) * 1.1, wm); } let up = sat(vz.x * .75 + vz.y * .35 + vz.z * .25); sp *= mix(mix(.08, 1., up), 1., smoothstep(.35, .1, ro)) * mix(.35, 1., ao); }
  // cloth: loose fibres catch light at a glancing angle
  if (is(m, 6.) || is(m, 7.) || is(m, 30.) || is(m, 8.)) { E *= 1. + .9 * pow(1. - nv, 3.); }
  var c = al * E + sp * select(vec3f(Fr), al * 3.2 + Fr * .3, mt) + em;
  if (is(m, 19.)) { // frit: dotted ceramic edge catching sky
    let d = fract(i.aux.xy * vec2f(3., 1.)) - .5; c += vec3f(.012, .013, .014) * C.light.x * smoothstep(.36, .28, length(d)) * step(i.aux.z, .5) * i.aux.y * smoothstep(.40, .60, i.p.y); }
  return vec4f(c, select(length(C.cam.xyz - i.p), i.a, i.part == 3.));
}
@fragment fn fsBg(i: FS) -> @location(0) vec4f {
  if (C.light.w == 1.) { let q = i.uv - vec2f(.5, .46); let dir = normalize(vec3f(C.toWorld[0].xyz * (i.uv.x * 2. - 1.) - C.toWorld[1].xyz * (i.uv.y * 2. - 1.) + C.toWorld[2].xyz)); var c = mix(vec3f(.013, .025, .034), vec3f(.0025, .005, .0075), smoothstep(.0, .75, length(q)));
    let t = (C.wip.w - C.cam.y) / min(dir.y, -1e-4); if (dir.y < 0.) { let p = C.cam.xyz + dir * t; let r = length(p.xz); var ao = 1.; for (var k = 0; k < 4; k++) { let w = C.parts[4 + k][3].xz; let e = (p.xz - w) / vec2f(.16, .30); ao *= 1. - .85 * exp(-dot(e, e)); } ao *= 1. - .55 * exp(-dot(p.xz / vec2f(.8, 1.7), p.xz / vec2f(.8, 1.7)) * 1.2); let sc = p.xz + vec2f(0., -C.gauge.x); let g = nz(sc * .35); let ln = smoothstep(.02, .0, abs(fract(sc.y * .5) - .5) ) * .25 + smoothstep(.02, .0, abs(fract(sc.x * .5) - .5)) * .25; c = mix(c, (vec3f(.017, .029, .036) * (.8 + .4 * g.r) + vec3f(.05, .09, .10) * ln * exp(-r * .35)) * ao, exp(-r * .16)); } return vec4f(c, 1.); }
  let w = textureSampleLevel(world, smpC, i.uv, 0.); return vec4f(select(w.rgb, vec3f(.004, .0044, .005), w.a == 400.), 400.); } // any gap in the shell below the windows is dark floor
// stamped before the world is drawn: whatever the dash, doors and driver will cover needs no forest behind it. Beads on the glass still bend
// a blurred trace of it into view, so it is filled from the live surroundings instead of being left empty.
@fragment fn fsHide(i: FS) -> @location(0) vec4f { let w = rayOf(i.uv); let r = (vec4f(w, 0.) * C.toWorld).xyz; let tz = select(9., (-.64 - C.cam.z) / r.z, r.z < -.001); let tx = select(9., (sign(r.x) * .67 - C.cam.x) / r.x, abs(r.x) > .001);
  if (C.cam.y + r.y * min(tz, tx) > HIDE) { discard; } return vec4f(probe(normalize(r), 0.), 400.); }
// clear polycarbonate: only its mirror image, a faint smoke tint and a bright cut edge are drawn over what lies behind
@fragment fn fsVisor(i: VO) -> @location(0) vec4f {
  let ax = i.aux; let V = normalize(C.cam.xyz - i.p); let u = vec3f(ax.x, ax.y - .010, ax.z - .004) / vec3f(.1335, .147, .163); if (length(u) < .978) { discard; }
  let ea = ax.y + .052 + ax.z * .10; let eb = .066 - ax.y; let h1 = max(.05 - abs(ea - eb), 0.) / .05; let ec = min(ea, eb) - h1 * h1 * .0125; let ed = .012 - abs(ax.y) * .55 - ax.z; let h2 = max(.05 - abs(ec - ed), 0.) / .05; let edge = min(ec, ed) - h2 * h2 * .0125; if (edge < .003) { discard; }
  let e = u / vec3f(.1335, .147, .163); var n = normalize((C.parts[2] * vec4f(e.x, e.y * .8776 - e.z * .4794, e.y * .4794 + e.z * .8776, 0.)).xyz); let back = dot(n, V) < 0.; if (back) { n = -n; }
  let nv = sat(dot(n, V)); let F = .34 + .66 * pow(1. - nv, 3.); let gn = normalize(i.n); let r = env(i.p, reflect(-V, n), .03, .5) * mix(1., .55, f32(back)) * mix(.5, 1., visAt(i.p, n).x);
  let smear = nz(vec2f(ax.x * 5. + ax.z * 3., ax.y * 7.)); let rim = smoothstep(.0062, .0034, edge); let add1 = r * F * (1.15 + .4 * smear.r) + vec3f(.05, .055, .06) * C.light.x * (rim * .45 + .05 * smoothstep(.55, .8, smear.g)); let a = clamp(.24 + .22 * (1. - nv) + max(add1.r, add1.b) * .55 + rim * .25, .0, .96);
  return vec4f(add1 / a + vec3f(.004, .005, .006), a); }
// blade and arm: smeared many times over the shutter, so kept simple
@fragment fn fsWiper(i: VO) -> @location(0) vec4f { let V = normalize(C.cam.xyz - i.p); let n = face(normalize(i.n), V); let up = sat(n.y * .6 + .4); let c = vec3f(.016, .017, .019) * lamp(10) * (.4 + 1.6 * up) + lamp(4) * (.02 + .30 * pow(1. - sat(dot(n, V)), 4.)) * up + vec3f(.05, .055, .06) * sat(n.y) * C.light.x; return vec4f(c, i.a); }
@fragment fn fsNone() -> @location(0) vec4f { return vec4f(0.); }
// laminated glass that has been hit: spokes run out of the blow, broken rings tie them together, and every shard sits at its own angle
fn crack(p: vec2f, amt: f32, seed: f32) -> vec4f {
  let r = length(p); if (amt < .02 || r > .95) { return vec4f(0.); } let N = 9. + floor(amt * 12.); let wob = (nl(vec2f(r * 1.7 + seed, atan2(p.y, p.x) * .35)).r - .5) * .55 * smoothstep(0., .25, r); let a = (atan2(p.y, p.x) / 6.28318 + 1.) * N + wob; let id = floor(a + .5) % N; let h = h21(vec2f(id, seed)); let sec = floor(a) % N; let hs = h21(vec2f(sec, seed + 7.));
  let off = (h - .5) * .85; let dr = abs(fract(a + .5) - .5 - off) / N * 6.28318 * r; let reach = (.10 + .75 * h * h) * amt + .03; let px = max(length(vec2f(dpdx(r), dpdy(r))), 3e-4); var line = smoothstep(px * 1.5, px * .3, dr) * smoothstep(reach, reach * .7, r) * (.35 + .65 * h21(vec2f(id, seed + 3.)));
  let lr = r * (1. + .10 * abs(fract(a) - .5)) ; for (var k = 0.; k < 4.; k += 1.) { let rr = (.022 + .034 * k + .02 * hs * k) * (.5 + amt); let hk = h21(vec2f(sec + k * 17., seed)); let on = step(hk, .72 - k * .2 - .25 * (1. - amt)); line = max(line, smoothstep(px * 1.2, px * .2, abs(lr - rr * (.75 + .9 * hk) - .012 * (fract(a) - .5) * (hk - .3))) * on * .5); }
  let core = smoothstep(.020 * amt + .004, .004, r) * (.35 + .65 * nz(p * 60.).r); let tilt = vec2f(hs - .5, h21(vec2f(sec, seed + 11.)) - .5) * smoothstep(.34 * amt + .02, .02, r); return vec4f(tilt, max(line, core), sat(core)); }
fn lay(b: vec4f, c: vec3f, a: f32) -> vec4f { let o = a + b.a * (1. - a); return vec4f((c * a + b.rgb * b.a * (1. - a)) / max(o, 1e-4), o); }
// the glass: water as a lens over the blurred world, wiper film, faint dash reflection
@fragment fn fsGlass(i: VO) -> @location(0) vec4f {
  let suv = i.pos.xy / G.res.xy; let u = i.aux.xy;
  if (i.mat > 40.5) { let q = nz(i.p.zy * vec2f(1.6, 2.6)); let g = i.p.zy * vec2f(60., 80.); let id = floor(g); let h = h21(id); let d = length(fract(g) - .5 - (vec2f(h21(id + 3.), h21(id + 71.)) - .5) * .56) - .03 - .17 * h * h * h; let m = smoothstep(.05, -.05, d) * step(.45, h21(id + 29.)); let c = textureSampleLevel(world, smpC, clamp(suv + (fract(g) - .5) * .05, vec2f(0.), vec2f(1.)), 1.).rgb; return vec4f(c * 1.2 + .02, m * .5 + .05 * q.r); }
  let duv = vec2f(u.x / 1.28 + .5, 1. - (u.y + .03) / .71); var t = textureSampleLevel(drops, smpC, duv, 0.); var n = (t.rg * 2. - 1.) * vec2f(1., -1.);
  let v = u - vec2f(.055, .0); let rad = length(v); let ang = atan2(v.y, v.x); let age = select(C.wip.x - ang, ang - C.wip.x, C.wip.y < 0.); let in1 = smoothstep(.15, .17, rad) * smoothstep(.575, .565, rad);
  var film = 0.; var arc = 0.; if (in1 > 0.) {
  // the lip of water the rubber is pushing: ragged, always moving outward, thicker the more it has collected
  let run = G.cam.w * .35; let wv = nl(vec2f(rad * 3.1 - run, .27)).r * .65 + nl(vec2f(rad * 9. - run * 2.2, .61 + run * .3)).r * .5; let wd = (.0040 + .026 * C.blade.x * smoothstep(.34, .80, wv)) * mix(.6, 1.2, sat((rad - .15) * 2.6)); let ahead = -age * rad - .0075; let lx = ahead / wd; let lip = in1 * smoothstep(-.1, .1, lx) * smoothstep(1.05, .85, lx) * smoothstep(0., .12, C.blade.x);
  if (lip > 0.) { let gx = (lx * 2. - 1.); let tn = vec2f(-v.y, v.x) / rad * C.wip.y; let dn = tn * gx * (.35 + .65 * abs(gx)) + v / rad * (wv - .55) * .8; n = mix(n, dn * vec2f(1., -1.), lip); t.a = max(t.a, lip * .95); }
  // film left behind the blade: beaded arcs that thin out and drain
  arc = nl(vec2f(rad * 9., .3)).r + .15 * nl(vec2f(rad * 2., ang * .3)).g; let bead = smoothstep(.35, .7, nl(vec2f(rad * 14., ang * 2.2 + floor(G.cam.w * .6) * .37)).g); film = in1 * step(0., age) * exp(-age * 1.9) * (.14 + .80 * smoothstep(.5, .82, arc) * mix(1., bead, sat(age * 2.5))); }
  if (C.light.w == 2.) { var c = vec3f(.004, .010, .015); c += vec3f(.10, .42, .46) * t.a * (.25 + 1.1 * pow(sat(length(n)), 2.)) + vec3f(.6, .95, .95) * pow(sat(dot(n, vec2f(-.5, -.75))), 6.) * t.a; c += vec3f(.035, .065, .08) * film; return vec4f(c, 1.); }
  let haze = .020 + .035 * nl(u * .9).r + film * .20 + (1. - in1 * step(0., age) * exp(-age * .9)) * .022; let rf = textureSampleLevel(world, smpC, clamp(suv + n * vec2f(.040, .062) * t.a + v / rad * film * .010 * sin(rad * 620. + 5. * arc), vec2f(.002), vec2f(.998)), 1.6).rgb; let up = textureSampleLevel(world, smpC, vec2f(clamp(suv.x, .25, .9), .10), 4.).rgb;
  // water beads read as bright rims under grey sky and dark against it
  let e = length(n); let lens = textureSampleLevel(world, smpC, clamp(vec2f(suv.x + n.x * .22, .44 - n.y * .46), vec2f(.004), vec2f(.996)), 3.2).rgb; var drop = mix(rf, lens, .72) * (1.12 - .75 * smoothstep(.55, 1., e)); drop += up * .85 * 1.5 * pow(sat(dot(n, vec2f(-.25, .85))), 2.) + vec3f(.75, .80, .85) * dusk() * mix(.4, 1., G.p.x) * smoothstep(.24, .08, length(n - vec2f(-.20, -.42))) * 1.2; 
  let a = t.a * .92; let hz = (HAZE * dusk()) * mix(.7, 1.15, G.p.x); let refl = vec3f(.008, .009, .010) * smoothstep(.0, .5, u.y) * smoothstep(.115, .085, abs(u.x + .12 - u.y * .1)) * smoothstep(.055, .035, abs(u.y - .47)) * .7; 
  let oa = 1. - (1. - a) * (1. - haze); var o = vec4f((drop * a + hz * haze * (1. - a) + refl) / oa, oa);
  { let md = max(smoothstep(.35, .75, t.b) * .93, in1 * step(0., age) * C.dm2.z * smoothstep(.45, .75, arc + .15 * nl(u * 40.).r) * .75); if (md > .004) { let back = textureSampleLevel(world, smpC, vec2f(suv.x, .35), 5.).rgb; o = lay(o, vec3f(.105, .078, .050) * (.55 + .7 * nl(u * 31.).g) * (up * .55 + back * .75 + .004), md); } }
  if (C.dm2.y > .01) { let s = C.dm2.y; let t0 = G.cam.w; let q = vec2f(u.x * 1.9 + sin(u.y * 7. + t0) * .05, u.y * 1.25); let f = nl(q * .55 + vec2f(t0 * .05, -t0 * .42)).r * .6 + nl(q * 1.5 + vec2f(-t0 * .08, -t0 * .75)).r * .45; let dn = smoothstep(.62 - .30 * s, 1.0, f + .30 * (1. - u.y * 1.7)) * s * smoothstep(1.05, .2, u.y + abs(u.x + .1) * .5); o = lay(o, (HAZE * dusk()) * mix(.95, 1.75, G.p.x), sat(dn * .92)); }
  if (C.dmg.x > .01) { let x = C.dmg.x; let k1 = crack(u - vec2f(C.dmg.y * .40, .17 + .05 * abs(C.dmg.y)), min(1., x * 1.5), 3.); let k2 = crack(u - vec2f(-C.dmg.y * .22 + .10, .40), sat(x * 2. - .9), 29.); let k = k1 + k2; let sh = length(k.xy); if (sh > .02) { o = lay(o, mix(textureSampleLevel(world, smpC, clamp(suv + k.xy * .035, vec2f(.002), vec2f(.998)), .6).rgb * (1. + k.x * .5), hz, haze + .02), smoothstep(.02, .1, sh) * .9); }
    let ln = sat(k.z); o = lay(o, up * mix(.55, 1.9, sat(.5 + k.y + .4 * u.y)) + .015, ln * .85); }
  if (C.dm2.x > .004) { let e = 1. - uiAt(0., 1024., 1846., 1024., clamp(duv, vec2f(.001), vec2f(.999))).r; let run = nl(vec2f(u.x * 6.3, u.y * .35)).r; let drip = smoothstep(.70, .80, run) * smoothstep(.55, .15, u.y) * .35; let w = sat(C.dm2.x * 1.5 - .5 * smoothstep(.2, .0, abs(u.y - .30)) * (1. - C.dm2.x)); let soft1 = textureSampleLevel(world, smpC, suv, 4.5).rgb; let grain = .93 + .14 * nl(u * 7.).r; let un = .80 + .20 * nl(u * 1.3 + .2).g; o = lay(o, (soft1 * .55 + (HAZE * dusk()) * mix(.24, .40, G.p.x)) * grain, w * e * (.93 * un - drip)); o = lay(o, textureSampleLevel(world, smpC, suv, 1.).rgb * .16 + (HAZE * dusk()) * .012, (1. - e) * w * .90); let rim = sat(e * (1. - e) * 4.); o = lay(o, (HAZE * dusk()) * .9, rim * w * .25); }
  return o;
}`;
export const SHADE = COMMON + /* wgsl */`
struct Cab { vp: mat4x4f, cam: vec4f, toWorld: mat4x4f, parts: array<mat4x4f, 17>, caps: array<vec4f, 8> };
@group(1) @binding(0) var<uniform> C: Cab;
@group(1) @binding(1) var t: texture_2d<f32>;      // the cabin just drawn, alpha = distance
@group(1) @binding(2) var sA: texture_3d<f32>;
@group(1) @binding(3) var sW: texture_3d<f32>;
@group(1) @binding(4) var sH: texture_3d<f32>;
@group(1) @binding(5) var lampT: texture_2d<f32>;
fn at(uv: vec2f) -> vec3f { let d = min(textureSampleLevel(t, smpC, uv, 0.).a, 50.); let w = normalize(rayOf(uv)); return C.cam.xyz + (vec4f(w, 0.) * C.toWorld).xyz * d; }
fn box(s: texture_3d<f32>, p: vec3f, lo: vec3f, sz: vec3f) -> f32 { let q = (p - lo) / sz; let c = clamp(q, vec3f(0.), vec3f(1.)); return textureSampleLevel(s, smpC, c, 0.).r * .2 + length((q - c) * sz); }
fn inv(M: mat4x4f, p: vec3f) -> vec3f { return (vec4f(p - M[3].xyz, 0.) * M).xyz; }
fn dist(p: vec3f) -> f32 { var d = box(sA, p, LOA, SZA); let w = inv(C.parts[1], p); if (length(w) < .34) { d = min(d, box(sW, w, LOW, SZW)); } let h = inv(C.parts[2], p); if (length(h) < .32) { d = min(d, box(sH, h, LOH, SZH)); }
  for (var k = 0; k < 4; k++) { let a = C.caps[k * 2]; let ba = C.caps[k * 2 + 1].xyz - a.xyz; let v = p - a.xyz; d = min(d, length(v - ba * sat(dot(v, ba) / dot(ba, ba))) - a.w * .82); } return d; }
// 1 = this point of the window is in plain sight. The first centimetres are checked on the picture itself, the rest in the distance fields.
fn open(p: vec3f, n: vec3f, c: vec3f, j: f32) -> f32 { let v = c - p; let L = length(v); let l = v / L; let e = length(p - C.cam.xyz);
  for (var k = 0; k < 5; k++) { let s = .055 * (f32(k) + .3 + .7 * j) / 5.; let q = p + n * .0012 * (1. + e) + l * s; let h = C.vp * vec4f(q, 1.); let u = h.xy / h.w * vec2f(.5, -.5) + .5; let z = textureSampleLevel(t, smpC, u, 0.).a; let d = length(q - C.cam.xyz); if (z < d - .0016 && z > d - .035) { return 0.; } }
  var s = .012 + .012 * j; let o = p + n * .022; for (var k = 0; k < 12; k++) { let d = dist(o + l * s); if (d < .0075) { return 0.; } s += max(d * .95, .015); if (s > L * .93) { break; } } return 1.; }
fn wgt(p: vec3f, n: vec3f, c: vec3f, nw: vec3f, col: f32) -> f32 { let v = c - p; let d2 = dot(v, v) + .02; let l = v / sqrt(d2); return sat((dot(n, l) + .12) / 1.12) * sat(.15 + dot(-l, nw)) / d2 * (col + .02) + 1e-5; }
fn lum(k: i32) -> f32 { return dot(textureLoad(lampT, vec2i(k, 0), 0).rgb, vec3f(.3, .6, .1)); }
struct O2 { @location(0) v: vec4f, @location(1) g: vec4f };
// one bounce: leave the surface in a random direction and bring back the light of whatever is met inside the cabin
fn bounce(p: vec3f, n: vec3f, a: f32, b: f32, j: f32) -> vec4f { let z = 1. - 2. * a; let r = sqrt(max(0., 1. - z * z)); let l = normalize(n * 1.001 + vec3f(r * cos(b * 6.28318), r * sin(b * 6.28318), z)); let o = p + n * .018; var s = .006 + .012 * j;
  for (var k = 0; k < 12; k++) { let q = o + l * s; let d = dist(q); if (d < .009) { let h = C.vp * vec4f(q, 1.); let u = h.xy / h.w * vec2f(.5, -.5) + .5; let e = length(q - C.cam.xyz); let ao = sat(s / .40); if (h.w > .05 && all(u > vec2f(0.)) && all(u < vec2f(1.))) { let c = textureSampleLevel(t, smpC, u, 2.5); if (abs(c.a - e) < .05) { return vec4f(min(c.rgb, vec3f(.6)), ao); } }
      // out of the picture: cloth, seat and door lit by the same windows
      return vec4f((textureLoad(lampT, vec2i(4, 0), 0).rgb * .5 + textureLoad(lampT, vec2i(6, 0), 0).rgb * .3 + textureLoad(lampT, vec2i(1, 0), 0).rgb * .5) * vec3f(.052, .049, .046) * smoothstep(-.25, .65, q.y), ao); }
    s += max(d * .95, .014); if (s > 1.3) { break; } } return vec4f(0., 0., 0., 1.); }
@fragment fn fsShade(i: FS) -> O2 {
  let fr = u32(G.cam.w * 60. + .5); if (((u32(i.pos.x) + u32(i.pos.y) + fr) & 1u) == 0u) { discard; } let z = textureSampleLevel(t, smpC, i.uv, 0.).a; if (z > 8.) { return O2(vec4f(1., 1., 1., 9.), vec4f(0., 0., 0., 1.)); } let px = 1.2 / vec2f(textureDimensions(t)); let p = at(i.uv);
  let r1 = at(i.uv + vec2f(px.x, 0.)) - p; let r2 = p - at(i.uv - vec2f(px.x, 0.)); let u1 = at(i.uv - vec2f(0., px.y)) - p; let u2 = p - at(i.uv + vec2f(0., px.y)); let n = normalize(cross(select(r2, r1, dot(r1, r1) < dot(r2, r2)), select(u2, u1, dot(u1, u1) < dot(u2, u2))));
  let f = i.pos.xy + fract(G.cam.w * vec2f(7.31, 3.17)) * 211.; var c: array<vec3f, 3>; var tot = vec3f(0.); let a = vec2f(h21(f), h21(f.yx + 17.3));
  for (var k = 0; k < 4; k++) { // of a few points on each window, keep one in proportion to the light it would send here
    let q = fract(a + f32(k) * vec2f(.7548777, .5698403)); let r = fract(vec3f(h21(f + 3.1 * f32(k)), h21(f.yx + 5.7 * f32(k)), h21(f + 9.3 * f32(k) + 40.)));
    let cf = vec3f((q.x - .5) * 1.12, .455 + .45 * q.y, -.772 + .265 * q.y); let wf = wgt(p, n, cf, vec3f(0., -.45, .89), lum(i32(min(q.x * 3., 2.)) + 3 * i32(q.y > .5))); tot.x += wf; if (r.x * tot.x < wf) { c[0] = cf; }
    for (var s = 0; s < 2; s++) { let sg = f32(s) * 2. - 1.; let cs = vec3f(sg * .655, .46 + .46 * q.y, -.46 + 1.0 * q.x); let ws = wgt(p, n, cs, vec3f(-sg, 0., 0.), 1.); if (s == 0) { tot.y += ws; if (r.y * tot.y < ws) { c[1] = cs; } } else { tot.z += ws; if (r.z * tot.z < ws) { c[2] = cs; } } } }
  let j = h21(f + 71.); return O2(vec4f(open(p, n, c[0], j), open(p, n, c[1], j), open(p, n, c[2], j), z), bounce(p, n, h21(f + 131.), h21(f.yx + 173.), j)); }
@group(1) @binding(6) var raw: texture_2d<f32>;
@fragment fn fsSoft(i: FS) -> @location(0) vec4f { let c = vec2i(i.pos.xy); let m = vec2i(textureDimensions(raw)) - 1; let z = textureLoad(raw, c, 0).a; var s = vec3f(0.); var w = 0.; for (var y = -2; y < 3; y++) { for (var x = -2; x < 3; x++) { let q = textureLoad(raw, clamp(c + vec2i(x, y), vec2i(0), m), 0); let k = exp(-f32(x * x + y * y) * .22) * exp(-abs(q.a - z) * 45.) + 1e-5; s += q.rgb * k; w += k; } } return vec4f(s / w, z); }`;
export const LAMPS = COMMON + /* wgsl */`
struct Cab { vp: mat4x4f, cam: vec4f, toWorld: mat4x4f };
@group(1) @binding(0) var<uniform> C: Cab;
@group(1) @binding(1) var prb: texture_2d<f32>;
@fragment fn fsLamps(i: FS) -> @location(0) vec4f { let k = i32(i.pos.x); let e = vec3f(0., .55, -.15); var c: vec3f; if (k < 6) { c = vec3f((f32(k % 3) - 1.) * .38, .54 + .28 * f32(k / 3), -.72 + .165 * f32(k / 3)); } else if (k < 10) { c = vec3f(select(.68, -.68, k < 8), .72, -.25 + .55 * f32(k % 2)); } else { c = e + vec3f(0., .8, -.6); }
  let w = normalize((C.toWorld * vec4f(normalize(c - e), 0.)).xyz); var s = vec3f(0.); for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let d = normalize(w + G.right.xyz * f32(x) * .16 + vec3f(0., f32(y) * .13, 0.)); let q = prbUV(d); s += textureSampleLevel(prb, smpC, clamp(q.xy * vec2f(.5, -.5) + .5, vec2f(.02), vec2f(.98)), 4.).rgb; } } return vec4f(s / 9., 1.); }`;
export const POST = COMMON + /* wgsl */`
@group(1) @binding(0) var t: texture_2d<f32>;
@group(1) @binding(1) var aoT: texture_2d<f32>;
fn aoAt(uv: vec2f) -> vec4f { let p = 1. / vec2f(textureDimensions(aoT)); var s = vec4f(0.); for (var y = -1.; y < 2.; y += 1.) { for (var x = -1.; x < 2.; x += 1.) { s += textureSampleLevel(aoT, smpC, uv + vec2f(x, y) * p * 1.4, 0.); } } return s / 9.; }
// from the drawn size to the screen's own pixels: a cubic filter, then the contrast between neighbours given back, never past what is really there
fn sq(c: vec3f) -> vec3f { return c / (1. + dot(c, vec3f(.25, .5, .25))); }
fn lm(c: vec3f) -> f32 { return sqrt(max(dot(c, vec3f(.25, .5, .25)), 0.)); }
fn tx(uv: vec2f) -> vec3f { return sq(max(textureSampleLevel(t, smpC, uv, 0.).rgb, vec3f(0.))); }
fn crisp(uv: vec2f) -> vec3f { let sz = vec2f(textureDimensions(t)); let p = uv * sz; let c = floor(p - .5) + .5; let f = p - c; let w0 = f * (-.5 + f * (1. - .5 * f)); let w1 = 1. + f * f * (-2.5 + 1.5 * f); let w2 = f * (.5 + f * (2. - 1.5 * f)); let w3 = f * f * (-.5 + .5 * f); let m = w1 + w2; let a = (c - 1.) / sz; let b = (c + w2 / m) / sz; let d = (c + 2.) / sz;
  let mid = (tx(b) * m.x * m.y + tx(vec2f(b.x, a.y)) * m.x * w0.y + tx(vec2f(a.x, b.y)) * w0.x * m.y + tx(vec2f(d.x, b.y)) * w3.x * m.y + tx(vec2f(b.x, d.y)) * m.x * w3.y) / (m.x * m.y + m.x * (w0.y + w3.y) + m.y * (w0.x + w3.x));
  let e = 1. / sz; let n = tx(uv - vec2f(0., e.y)); let s = tx(uv + vec2f(0., e.y)); let l = tx(uv - vec2f(e.x, 0.)); let r = tx(uv + vec2f(e.x, 0.)); let lo = min(mid, min(min(n, s), min(l, r))); let hi = max(mid, max(max(n, s), max(l, r))); var o = clamp(mid + (mid - (n + s + l + r) * .25) * .40, lo, hi);
  // stair steps along strong edges (dark cabin against bright road): find which way the edge runs and blend along it, as the eye would see it
  let nw = lm(tx(uv - e)); let se = lm(tx(uv + e)); let ne = lm(tx(uv + vec2f(e.x, -e.y))); let sw = lm(tx(uv + vec2f(-e.x, e.y))); let lc = lm(mid); let a0 = min(min(lc, min(nw, se)), min(ne, sw)); let a1 = max(max(lc, max(nw, se)), max(ne, sw)); let edge = smoothstep(.10, .24, a1 - a0);
  if (edge > 0.) { var g = vec2f(sw + se - nw - ne, nw + sw - ne - se); g = clamp(g / (min(abs(g.x), abs(g.y)) + max((nw + ne + sw + se) * .031, .008)), vec2f(-6.), vec2f(6.)) * e; let A = .5 * (tx(uv - g * .1667) + tx(uv + g * .1667)); let B = A * .5 + .25 * (tx(uv - g * .5) + tx(uv + g * .5)); let bl = lm(B); o = mix(o, select(B, A, bl < a0 || bl > a1), edge); }
  return o / max(1. - dot(o, vec3f(.25, .5, .25)), .02); }
fn tone(x: vec3f) -> vec3f { let a = x * (2.35 * x + .035); return a / (x * (2.20 * x + .62) + .13); }
@fragment fn fsPost(i: FS) -> @location(0) vec4f {
  let q = i.uv - .5; let ca = q * dot(q, q) * .0028; var c = crisp(i.uv); { let m = textureSampleLevel(t, smpC, i.uv, 0.).rgb; c = max(c + vec3f(textureSampleLevel(t, smpC, i.uv - ca, 0.).r - m.r, 0., textureSampleLevel(t, smpC, i.uv + ca, 0.).b - m.b), vec3f(0.)); } 
  let b = textureSampleLevel(t, smpC, i.uv, 3.).rgb * .35 + textureSampleLevel(t, smpC, i.uv, 5.).rgb * .65; c = mix(c, b, .075); c *= G.p.w;
  c *= 1. - dot(q, q) * vec3f(.62); let l = dot(c, vec3f(.25, .65, .10)); c = mix(vec3f(l), c, .92); c = tone(c); c = mix(c, c * vec3f(.93, 1.01, 1.05), .8 * (1. - l)); 
  let g = h21(i.pos.xy + fract(G.cam.w * 7.13) * 311.) - .5; c = pow(max(c, vec3f(0.)), vec3f(1. / 2.2)); return vec4f(c + g * .011, 1.);
}`;
