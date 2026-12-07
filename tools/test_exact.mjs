// Compares the exact table with distances found by a plain search (projection-pruned IDA) on random triples.
import * as S from '../solver.mjs';
const t0 = performance.now(); const T = S.buildTables(); console.log('tables ms', Math.round(performance.now() - t0));
const X = T.exact;
console.log('classes', X.nClasses, 'states per depth (symmetry-reduced):', X.counts.join(' '));
let a = 777; const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ALLOW = []; for (let l = 0; l <= 6; l++) { let mk = 0; for (let m = 0; m < 18; m++) { const f = Math.floor(m / 3); if ((l === 6 || (f !== l && f !== l - 3))) mk |= 1 << m; } ALLOW.push(mk); }
function exists(tw, fl, sl, rem, last) {
  const h = Math.max(T.pTwistSlice[sl * 2187 + tw], T.pFlipSlice[sl * 2048 + fl], T.pTwistFlip[fl * 2187 + tw]);
  if (h > rem) return false; if (rem === 0) return true;
  let mask = ALLOW[last];
  while (mask) { const low = mask & -mask, m = 31 - Math.clz32(low); mask ^= low;
    if (exists(T.twistMove[tw * 18 + m], T.flipMove[fl * 18 + m], T.sliceMove[sl * 18 + m], rem - 1, (m / 3) | 0)) return true; }
  return false;
}
const lookup = (tw, fl, sl) => { const v = X.classSym[fl * 495 + sl]; const i = (v >> 4) * 2187 + X.symTwist[(v & 15) * 2187 + tw]; return (X.nib[i >> 1] >> ((i & 1) << 2)) & 15; };
let ok = 0, bad = 0, near = 0;
for (let i = 0; i < 400; i++) {
  // half the samples are made close to the goal by walking a few random moves from it, so exact values <= 8 occur
  let tw = 0, fl = 0, sl = 0;
  if (i % 2 === 0) { const n = 3 + Math.floor(rnd() * 6); for (let k = 0; k < n; k++) { const m = Math.floor(rnd() * 18); tw = T.twistMove[tw * 18 + m]; fl = T.flipMove[fl * 18 + m]; sl = T.sliceMove[sl * 18 + m]; } }
  else { tw = Math.floor(rnd() * 2187); fl = Math.floor(rnd() * 2048); sl = Math.floor(rnd() * 495); }
  const h = Math.max(T.pTwistSlice[sl * 2187 + tw], T.pFlipSlice[sl * 2048 + fl], T.pTwistFlip[fl * 2187 + tw]);
  let d = h; while (d <= 8 && !exists(tw, fl, sl, d, 6)) d++;
  const want = d <= 8 ? d : 15; const got = lookup(tw, fl, sl);
  if (want === got) { ok++; if (want <= 8) near++; } else { bad++; if (bad < 6) console.log('MISMATCH', tw, fl, sl, 'search', want, 'table', got); }
}
console.log(bad === 0 ? `exact table OK: ${ok} samples agree (${near} with distance <= 8)` : `FAILED ${bad} mismatches`);
