// Histogram of phase-1 nodes by remaining depth, for one variant of one cube, using the 3-table masked search.
import { readFileSync } from 'node:fs';
import { parseFacelets } from '../cube.mjs';
import * as S from '../solver.mjs';
const K = process.env.HOME + '/makefun-work/rubiks-cube-solver-01-run-20261206-kit';
const T = S.buildTables();
const col = parseFacelets(readFileSync(K + '/practice/input/' + (process.argv[2] ?? 'i002') + '/cube.txt', 'utf8'));
const v = S.makeVariants(col)[0];
const d1 = Number(process.argv[3] ?? 12);
const hist = new Float64Array(20);
const ALLOW = []; for (let l = 0; l <= 6; l++) { let mk = 0; for (let m = 0; m < 18; m++) { const f = Math.floor(m / 3); if ((l === 6 || (f !== l && f !== l - 3))) mk |= 1 << m; } ALLOW.push(mk); }
function rec(tw, fl, sl, rem, last, ht, hf, hx) {
  hist[rem]++;
  let mask = ALLOW[last];
  const iTS = sl * 2187 + tw, iFS = sl * 2048 + fl, iTF = fl * 2187 + tw;
  if (ht === rem) mask &= T.mTS.lt[iTS]; else if (ht === rem - 1) mask &= T.mTS.le[iTS];
  if (hf === rem) mask &= T.mFS.lt[iFS]; else if (hf === rem - 1) mask &= T.mFS.le[iFS];
  if (hx === rem) mask &= T.mTF.lt[iTF]; else if (hx === rem - 1) mask &= T.mTF.le[iTF];
  if (rem === 1) return;
  while (mask) { const low = mask & -mask, m = 31 - Math.clz32(low); mask ^= low;
    const nt = T.twistMove[tw * 18 + m], nf = T.flipMove[fl * 18 + m], ns = T.sliceMove[sl * 18 + m];
    rec(nt, nf, ns, rem - 1, (m / 3) | 0, T.pTwistSlice[ns * 2187 + nt], T.pFlipSlice[ns * 2048 + nf], T.pTwistFlip[nf * 2187 + nt]); }
}
rec(v.twist, v.flip, v.slice, d1, 6, T.pTwistSlice[v.slice * 2187 + v.twist], T.pFlipSlice[v.slice * 2048 + v.flip], T.pTwistFlip[v.flip * 2187 + v.twist]);
console.log('d1', d1, 'nodes by remaining depth (rem: count):', Array.from(hist).map((c, r) => c ? r + ':' + c : '').filter(Boolean).join('  '));
