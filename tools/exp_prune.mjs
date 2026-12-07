// Experiment: node counts per phase-1 level with 2 vs 3 pruning projections (no phase 2; counts leaves).
import { readFileSync } from 'node:fs';
import { parseFacelets } from '../cube.mjs';
import * as S from '../solver.mjs';
const K = process.env.HOME + '/makefun-work/rubiks-cube-solver-01-run-20261206-kit';
const T = S.buildTables();
const t0 = performance.now();
// third projection: twist x flip (index flip * 2187 + twist), BFS with the same move tables
const N = 2187 * 2048, dist = new Uint8Array(N).fill(255), q = new Int32Array(N);
let h = 0, tl = 0; dist[0] = 0; q[tl++] = 0;
while (h < tl) { const cur = q[h++]; const a = cur % 2187, b = (cur - a) / 2187, d = dist[cur] + 1;
  for (let m = 0; m < 18; m++) { const i = T.flipMove[b * 18 + m] * 2187 + T.twistMove[a * 18 + m]; if (dist[i] === 255) { dist[i] = d; q[tl++] = i; } } }
console.log('twist x flip table ms', Math.round(performance.now() - t0), 'max', Math.max(...dist.slice(0, 50000)));
const col = parseFacelets(readFileSync(K + '/practice/input/' + (process.argv[2] ?? 'i002') + '/cube.txt', 'utf8'));
const vs = S.makeVariants(col); const v = vs[0];
const ALLOW = []; for (let l = 0; l <= 6; l++) { const a = []; for (let m = 0; m < 18; m++) { const f = Math.floor(m / 3); if ((l === 6 || (f !== l && f !== l - 3))) a.push(m); } ALLOW.push(a); }
function count(d1, use3) {
  let nodes = 0;
  const rec = (tw, fl, sl, rem, last) => {
    nodes++;
    for (const m of ALLOW[last]) {
      const ns = T.sliceMove[sl * 18 + m], nt = T.twistMove[tw * 18 + m], nf = T.flipMove[fl * 18 + m];
      if (rem === 1) continue;
      if (T.pTwistSlice[ns * 2187 + nt] >= rem) continue;
      if (T.pFlipSlice[ns * 2048 + nf] >= rem) continue;
      if (use3 && dist[nf * 2187 + nt] >= rem) continue;
      rec(nt, nf, ns, rem - 1, (m / 3) | 0);
    }
  };
  rec(v.twist, v.flip, v.slice, d1, 6);
  return nodes;
}
for (const d1 of [9, 10, 11]) console.log('d1', d1, 'nodes 2 tables', count(d1, false), '3 tables', count(d1, true));
