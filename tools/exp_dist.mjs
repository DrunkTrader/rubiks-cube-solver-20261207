// Sample the exact phase-1 distance (twist, flip, slice -> H) of random coset states by IDA with the projection tables.
import * as S from '../solver.mjs';
const T = S.buildTables();
let a = 12345; const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ALLOW = []; for (let l = 0; l <= 6; l++) { let mk = 0; for (let m = 0; m < 18; m++) { const f = Math.floor(m / 3); if ((l === 6 || (f !== l && f !== l - 3))) mk |= 1 << m; } ALLOW.push(mk); }
function exists(tw, fl, sl, rem, last) {
  const h = Math.max(T.pTwistSlice[sl * 2187 + tw], T.pFlipSlice[sl * 2048 + fl], T.pTwistFlip[fl * 2187 + tw]);
  if (h > rem) return false; if (rem === 0) return true;
  let mask = ALLOW[last];
  while (mask) { const low = mask & -mask, m = 31 - Math.clz32(low); mask ^= low;
    if (exists(T.twistMove[tw * 18 + m], T.flipMove[fl * 18 + m], T.sliceMove[sl * 18 + m], rem - 1, (m / 3) | 0)) return true; }
  return false;
}
const N = Number(process.argv[2] ?? 300), hist = {}; let hh = {};
for (let i = 0; i < N; i++) {
  const tw = Math.floor(rnd() * 2187), fl = Math.floor(rnd() * 2048), sl = Math.floor(rnd() * 495);
  const h = Math.max(T.pTwistSlice[sl * 2187 + tw], T.pFlipSlice[sl * 2048 + fl], T.pTwistFlip[fl * 2187 + tw]);
  let d = h; while (!exists(tw, fl, sl, d, 6)) d++;
  hist[d] = (hist[d] ?? 0) + 1; const key = h + '->' + d; hh[key] = (hh[key] ?? 0) + 1;
}
const tot = Object.values(hist).reduce((x, y) => x + y, 0); let cum = 0;
for (const d of Object.keys(hist).map(Number).sort((x, y) => x - y)) { cum += hist[d]; console.log('exact dist', d, 'frac', (hist[d] / tot).toFixed(3), 'cum', (cum / tot).toFixed(3), 'count of 2.217e9 ~', Math.round(2.217e9 * cum / tot / 1e6) + 'M cumulative'); }
console.log('projection-max -> exact:', JSON.stringify(hh));
