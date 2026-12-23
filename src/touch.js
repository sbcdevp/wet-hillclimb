// DRIVING WITH TWO THUMBS - left half: put a thumb down anywhere and slide it, like the rim of a wheel. Right half: gas at the edge, brake beside it, and one thumb can roll from one to the other.
// Places are in CSS pixels. Nothing is drawn here: hud.js reads this state and draws it in the game's own letters.
export const isPhone = q => q.has('touch') || (matchMedia('(hover: none) and (pointer: coarse)').matches && navigator.maxTouchPoints > 0);
export function makeTouch(press, wake) {
  const S = { steer: 0, gas: 0, brake: 0, x0: 0, y0: 0, x: 0, held: false, used: false, hits: [], reach: 74, split: .78, safe: [0, 0, 0, 0] }, on = new Map(), probe = document.querySelector('#safe');
  const side = x => x < innerWidth * .5 ? 'wheel' : x < innerWidth * S.split ? 'brake' : 'gas';
  const sum = () => { let g = 0, b = 0, w = null; for (const p of on.values()) { if (p.what === 'gas') g = 1; else if (p.what === 'brake') b = 1; else if (p.what === 'wheel') w = p; } S.gas = b ? 0 : g; S.brake = b; S.held = !!w; if (w) { S.x0 = w.x0; S.y0 = w.y0; S.x = w.x; const v = Math.max(-1, Math.min(1, (w.x - w.x0) / S.reach)); S.steer = Math.sign(v) * Math.abs(v) ** 1.35; } else S.steer = 0; };
  const down = e => { e.preventDefault(); S.used = true; for (const t of e.changedTouches) { const h = S.hits.find(h => t.clientX >= h.x && t.clientX <= h.x + h.w && t.clientY >= h.y && t.clientY <= h.y + h.h); on.set(t.identifier, h ? { what: 'key', h } : { what: S.menu ? 'none' : side(t.clientX), x0: t.clientX, y0: t.clientY, x: t.clientX }); } sum(); };
  const move = e => { e.preventDefault(); for (const t of e.changedTouches) { const p = on.get(t.identifier); if (!p || p.what === 'key' || p.what === 'none') continue; p.x = t.clientX; if (p.what === 'wheel') { const over = Math.abs(p.x - p.x0) - S.reach; if (over > 0) p.x0 += Math.sign(p.x - p.x0) * over; /* the centre follows, so turning back answers at once */ } else p.what = side(Math.max(t.clientX, innerWidth * .5)); } sum(); };
  // a tap counts when the finger leaves: only then may a browser start sound and full screen
  const up = e => { e.preventDefault(); wake(); for (const t of e.changedTouches) { const p = on.get(t.identifier); on.delete(t.identifier); if (p && p.what === 'key' && e.type === 'touchend') press(p.h.code); } sum(); };
  const o = { passive: false }; addEventListener('touchstart', down, o); addEventListener('touchmove', move, o); addEventListener('touchend', up, o); addEventListener('touchcancel', up, o); addEventListener('blur', () => { on.clear(); sum(); }); for (const k of ['gesturestart', 'contextmenu', 'dblclick']) addEventListener(k, e => e.preventDefault(), o);
  const fit = () => { const c = getComputedStyle(probe); S.safe = ['Top', 'Right', 'Bottom', 'Left'].map(k => parseFloat(c['padding' + k]) || 0); S.reach = Math.min(92, Math.max(62, Math.max(innerWidth, innerHeight) * .09)); }; fit(); addEventListener('resize', fit);
  return S;
}
// full screen and sideways where the browser allows it (Android); an iPhone keeps its bars unless the game is on the home screen
export const settle = async () => { try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch {} try { await navigator.wakeLock?.request('screen'); } catch {} };
