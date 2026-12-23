// GETTING READY - the heavy sums before the first picture, done by helpers in the background so that the loading screen never stands still.
// What never changes from one start to the next (letters, cabin shadows, light in the forest) is worked out by build.mjs and only unpacked here.
import { makeTrack } from './track.js';
import { groundMeshes, noiseTex, pools } from './world.js';
import { buildCockpit, buildGlass, buildRig } from './cockpit.js';
const pixels = im => { const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height); };
const flat = m => ({ v: new Float32Array(m.v), i: new Uint32Array(m.i) });
// every smaller copy of a picture; leaves keep their cover as they shrink
export const shrink = (size, data, alphaTest) => { const L = Math.floor(Math.log2(size)) - 1, all = []; let d = data, s = size;
  for (let l = 0; l < L; l++) { let out = d; if (alphaTest && l) { out = new Uint8Array(d); const k = 1 + Math.max(0, l - 1) * .20; for (let i = 3; i < out.length; i += 4) out[i] = Math.min(255, out[i] * k); } all.push(out);
    const h = s >> 1, e = new Uint8Array(h * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const a = (y * 2 * s + x * 2) * 4, b = a + 4, c = a + s * 4, f = c + 4, o = (y * h + x) * 4; if (alphaTest) { const A = d[a + 3] + 1, B = d[b + 3] + 1, C = d[c + 3] + 1, D = d[f + 3] + 1, w = 1 / (A + B + C + D); for (let k = 0; k < 3; k++) e[o + k] = (d[a + k] * A + d[b + k] * B + d[c + k] * C + d[f + k] * D) * w; e[o + 3] = (A + B + C + D - 4) / 4; } else for (let k = 0; k < 4; k++) e[o + k] = (d[a + k] + d[b + k] + d[c + k] + d[f + k]) / 4; } d = e; s = h; } return { size, all }; };
const JOBS = {
  // the cabin, sorted for drawing: solid parts, the wiper, what only shows in the clay view
  car(P) { const m = buildCockpit(), a = [], b = [], z = []; for (let i = 0; i < m.i.length; i += 3) (m.v[m.i[i] * 12 + 7] === 3 ? b : m.v[m.i[i] * 12 + 6] === 10 ? z : a).push(m.i[i], m.i[i + 1], m.i[i + 2]); const i = new Uint32Array(a.length + b.length + z.length); i.set(a); i.set(b, a.length); i.set(z, a.length + b.length); return { cab: { v: new Float32Array(m.v), i }, n0: a.length, n1: b.length, nV: z.length, glass: flat(buildGlass()), rig: flat(buildRig(P)) }; },
  ground() { const T = makeTrack(); T.pool = pools(); return groundMeshes(T); },
  noise() { const n = noiseTex(); return shrink(n.size, n.data); },
  atlas(bmp) { const im = pixels(bmp), d = im.data, W = im.width, S = W / 4; for (let n = 0; n < 16; n++) { if (n > 7 && n !== 10 && n < 14) continue; const x0 = (n % 4) * S, y0 = (n >> 2) * S; let r = 0, g = 0, b = 0, w = 0; for (let y = 0; y < S; y += 3) for (let x = 0; x < S; x += 3) { const i = ((y0 + y) * W + x0 + x) * 4; if (d[i + 3] > 100) { r += d[i]; g += d[i + 1]; b += d[i + 2]; w++; } } r /= w; g /= w; b /= w; for (let y = 0; y < S; y++) for (let x = 0, i = ((y0 + y) * W + x0) * 4; x < S; x++, i += 4) if (d[i + 3] < 40) { d[i] = r; d[i + 1] = g; d[i + 2] = b; } } return shrink(W, d, true); },
  grey({ im: bmp, N, ch }) { const im = pixels(bmp), o = new Uint8Array(N * N * 4).fill(255); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let k = 0; k < ch; k++) o[(y * N + x) * 4 + k] = im.data[(y * N * ch + k * N + x) * 4]; return o; },
};
const parcels = (o, out = new Set()) => { if (ArrayBuffer.isView(o)) out.add(o.buffer); else if (o && typeof o === 'object') for (const k in o) parcels(o[k], out); return out; };
export const serve = () => { onmessage = e => { const [id, kind, arg] = e.data; try { const r = JOBS[kind](arg); postMessage([id, r], [...parcels(r)]); } catch (x) { postMessage([id, null, String(x && x.message || x)]); } }; };
// up to three helpers; where a browser will not start one, the work is done here instead, only less smoothly
export const makeCrew = src => { const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1)), line = [], team = []; let id = 0, url = null;
  const here = async j => { await new Promise(r => setTimeout(r, 20)); try { j.ok(JOBS[j.kind](j.arg)); } catch (e) { j.no(e); } };
  const next = w => { const j = w.job = line.shift() || null; if (j) w.w.postMessage([j.id, j.kind, j.arg]); }, lost = w => { team.splice(team.indexOf(w), 1); if (w.job) here(w.job); w.job = null; if (!team.length) for (const j of line.splice(0)) here(j); };
  try { url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); for (let k = 0; k < n; k++) { const w = { w: new Worker(url), job: null }; w.w.onmessage = e => { const j = w.job, [, r, bad] = e.data; next(w); if (bad) here(j); else j.ok(r); }; w.w.onerror = e => { e.preventDefault(); lost(w); }; team.push(w); } } catch (e) { console.warn('no background helpers', e.message); }
  const run = (kind, arg) => new Promise((ok, no) => { const j = { id: id++, kind, arg, ok, no }; if (!team.length) return here(j); line.push(j); const w = team.find(x => !x.job); if (w) next(w); });
  return { run, size: team.length, close() { team.forEach(w => w.w.terminate()); team.length = 0; if (url) URL.revokeObjectURL(url); } }; };
// unpacks what the build worked out
// a file that gets lost on the way is asked for again, twice, before giving up
export const fetchAgain = async (url, read) => { for (let k = 1; ; k++) try { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return await read(r); } catch (e) { if (k > 2) throw new Error('A part of the game did not arrive. Please reload the page.'); await new Promise(r => setTimeout(r, 500 * k)); } };
export const openUp = async B => Object.fromEntries(await Promise.all(Object.entries(B).map(async ([k, { data, ...m }]) => [k, { ...m, data: new Uint8Array(await new Response((await fetchAgain(data.endsWith('.bin') ? data : 'data:application/octet-stream;base64,' + data, r => r.blob())).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) }])));
// one long sum cut into slices of a few milliseconds, with a picture drawn between them
export const inSlices = async (g, tell) => { for (;;) { const a = performance.now(); let r; do r = g.next(); while (!r.done && performance.now() - a < 9); if (r.done) return r.value; tell(r.value); await breath(); } };
export const breath = () => new Promise(r => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 60); });
