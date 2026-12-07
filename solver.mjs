// Two-phase search over cubie coordinates, written for this contest. Budgets count work (nodes), never the clock.
//
// Phase 1 brings the cube into H = <U, D, R2, L2, F2, B2> (corner twist 0, edge flip 0, the four middle-layer edges
// in the middle layer). Phase 2 solves it using only the 10 moves of H. A cube is searched in six variants: the three
// ways to make an axis the up-down axis, each for the cube and for its inverse.

import { MOVE, applyMove, inverse, rotateColors, moveBackMap, fromColors, invertMove } from './cube.mjs';
import { buildExact, EXACT_DEPTH } from './exact.mjs';

// ---- coordinates -----------------------------------------------------------------------------------------------------
const BINOM = Array.from({ length: 13 }, (_, n) => {
  const row = new Array(13).fill(0);
  row[0] = 1;
  for (let k = 1; k <= n; k++) row[k] = BINOM_PREV(n, k);
  return row;
});
function BINOM_PREV(n, k) { // iterative Pascal, filled on first use
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_PERM8 = 40320, N_PERM4 = 24;

export function twistOf(co) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + co[i]; return t; }
export function flipOf(eo) { let f = 0; for (let i = 0; i < 11; i++) f = f * 2 + eo[i]; return f; }
export function sliceOf(ep) {
  let a = 0, x = 0;
  for (let j = 11; j >= 0; j--) if (ep[j] >= 8) { a += BINOM[11 - j][x + 1]; x++; }
  return a;
}
function twistToCo(t) {
  const co = new Array(8); let sum = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; sum += co[i]; t = (t - co[i]) / 3; }
  co[7] = (3 - (sum % 3)) % 3;
  return co;
}
function flipToEo(f) {
  const eo = new Array(12); let sum = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = f & 1; sum += eo[i]; f >>= 1; }
  eo[11] = sum & 1;
  return eo;
}

function rank(p, n) { // Lehmer code of a permutation of 0..n-1
  let r = 0;
  for (let i = 0; i < n - 1; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    r = r * (n - i) + c;
  }
  return r;
}
function unrank(r, n) {
  const digits = new Array(n); digits[n - 1] = 0;
  for (let i = n - 2; i >= 0; i--) { const base = n - i; digits[i] = r % base; r = (r - digits[i]) / base; }
  const avail = Array.from({ length: n }, (_, i) => i);
  return digits.map((d) => avail.splice(d, 1)[0]);
}

// ---- tables ----------------------------------------------------------------------------------------------------------
const H_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16]; // U U2 U' R2 F2 D D2 D' L2 B2 as move numbers face*3+turn
const IS_H = new Uint8Array(18); for (const m of H_MOVES) IS_H[m] = 1;

let T = null;

/** The coordinate helpers the symmetry code needs, without building any table. */
export function coordHelpers() {
  const slicePositions = new Array(N_SLICE);
  for (let mask = 0; mask < 4096; mask++) {
    let bits = 0; for (let b = 0; b < 12; b++) bits += (mask >> b) & 1;
    if (bits !== 4) continue;
    const ep = new Array(12); let hi = 8, lo = 0;
    for (let j = 0; j < 12; j++) ep[j] = (mask >> j) & 1 ? hi++ : lo++;
    slicePositions[sliceOf(ep)] = ep;
  }
  return { twistToCo, twistOf, flipToEo, flipOf, slicePositions, sliceOf };
}

export { rank };

export function buildTables() {
  if (T) return T;
  const twistMove = new Uint16Array(N_TWIST * 18), flipMove = new Uint16Array(N_FLIP * 18), sliceMove = new Uint16Array(N_SLICE * 18);
  for (let t = 0; t < N_TWIST; t++) {
    const co = twistToCo(t);
    for (let m = 0; m < 18; m++) {
      const M = MOVE[m], out = new Array(8);
      for (let i = 0; i < 8; i++) out[i] = (co[M.cp[i]] + M.co[i]) % 3;
      twistMove[t * 18 + m] = twistOf(out);
    }
  }
  for (let f = 0; f < N_FLIP; f++) {
    const eo = flipToEo(f);
    for (let m = 0; m < 18; m++) {
      const M = MOVE[m], out = new Array(12);
      for (let i = 0; i < 12; i++) out[i] = eo[M.ep[i]] ^ M.eo[i];
      flipMove[f * 18 + m] = flipOf(out);
    }
  }
  const sliceCoords = new Map();
  const slicePositions = new Array(N_SLICE);
  for (let mask = 0; mask < 4096; mask++) {
    let bits = 0; for (let b = 0; b < 12; b++) bits += (mask >> b) & 1;
    if (bits !== 4) continue;
    const ep = new Array(12); let hi = 8, lo = 0;
    for (let j = 0; j < 12; j++) ep[j] = (mask >> j) & 1 ? hi++ : lo++;
    const c = sliceOf(ep);
    sliceCoords.set(mask, c); slicePositions[c] = ep;
  }
  for (let c = 0; c < N_SLICE; c++) {
    for (let m = 0; m < 18; m++) {
      const M = MOVE[m], ep = slicePositions[c], out = new Array(12);
      for (let i = 0; i < 12; i++) out[i] = ep[M.ep[i]];
      sliceMove[c * 18 + m] = sliceOf(out);
    }
  }
  // Phase 2 coordinate moves on the 10 H moves.
  const cpMove = new Uint16Array(N_PERM8 * 10), epMove = new Uint16Array(N_PERM8 * 10), spMove = new Uint8Array(N_PERM4 * 10);
  for (let r = 0; r < N_PERM8; r++) {
    const p = unrank(r, 8);
    for (let j = 0; j < 10; j++) {
      const M = MOVE[H_MOVES[j]];
      cpMove[r * 10 + j] = rank(p.map((_, i) => p[M.cp[i]]), 8);
      const q = new Array(8);
      for (let i = 0; i < 8; i++) q[i] = p[M.ep[i]];
      epMove[r * 10 + j] = rank(q, 8);
    }
  }
  // corner permutation under all 18 moves, carried through phase 1 so that a leaf needs no replay of its corners
  const cp18Move = new Uint16Array(N_PERM8 * 18);
  for (let r = 0; r < N_PERM8; r++) {
    const p = unrank(r, 8);
    for (let m = 0; m < 18; m++) { const M = MOVE[m]; cp18Move[r * 18 + m] = rank(p.map((_, i) => p[M.cp[i]]), 8); }
  }
  for (let r = 0; r < N_PERM4; r++) {
    const p = unrank(r, 4);
    for (let j = 0; j < 10; j++) {
      const M = MOVE[H_MOVES[j]];
      const q = new Array(4);
      for (let i = 0; i < 4; i++) q[i] = p[M.ep[8 + i] - 8];
      spMove[r * 10 + j] = rank(q, 4);
    }
  }
  // Pruning tables (exact distances in the projected spaces, by breadth-first search).
  const pTwistSlice = bfs(N_TWIST, N_SLICE, twistMove, sliceMove, 18, 0, 0);
  const pFlipSlice = bfs(N_FLIP, N_SLICE, flipMove, sliceMove, 18, 0, 0);
  const pCpSp = bfs(N_PERM8, N_PERM4, cpMove, spMove, 10, 0, 0);
  const pEpSp = bfs(N_PERM8, N_PERM4, epMove, spMove, 10, 0, 0);
  const pTwistFlip = bfs(N_TWIST, N_FLIP, twistMove, flipMove, 18, 0, 0); // index flip * 2187 + twist
  // For each state of a phase-1 projection, two Int32 words: [LT | distance << 18, LE], where LT is the set of moves
  // that lower the distance and LE the set that do not raise it. Both words sit in one cache line.
  const masks = (dist, sizeA, sizeB, moveA, moveB) => {
    const packed = new Int32Array(2 * sizeA * sizeB);
    for (let b = 0; b < sizeB; b++) for (let a = 0; a < sizeA; a++) {
      const i = b * sizeA + a, d = dist[i];
      let l = 0, e = 0;
      for (let m = 0; m < 18; m++) {
        const nd = dist[moveB[b * 18 + m] * sizeA + moveA[a * 18 + m]];
        if (nd < d) l |= 1 << m;
        if (nd <= d) e |= 1 << m;
      }
      packed[2 * i] = l | (d << 18); packed[2 * i + 1] = e;
    }
    return packed;
  };
  const mTS = masks(pTwistSlice, N_TWIST, N_SLICE, twistMove, sliceMove);
  const mFS = masks(pFlipSlice, N_FLIP, N_SLICE, flipMove, sliceMove);
  const mTF = masks(pTwistFlip, N_TWIST, N_FLIP, twistMove, flipMove);
  // corner-only H distance (smallest over the slice permutation), a cheap first test at a phase-1 leaf
  const pCpOnly = new Uint8Array(N_PERM8).fill(255);
  for (let s = 0; s < N_PERM4; s++) for (let c = 0; c < N_PERM8; c++) { const d = pCpSp[s * N_PERM8 + c]; if (d < pCpOnly[c]) pCpOnly[c] = d; }
  const exact = buildExact({ twistToCo, twistOf, flipToEo, flipOf, slicePositions, sliceOf }, { twistMove, flipMove, sliceMove });
  T = { exact, cp18Move, twistMove, flipMove, sliceMove, cpMove, epMove, spMove, pTwistSlice, pFlipSlice, pTwistFlip, pCpSp, pEpSp, mTS, mFS, mTF, pCpOnly };
  return T;
}

// Distance table over pairs (a, b): index b * sizeA + a, moves tables laid out [coordinate * nMoves + move].
function bfs(sizeA, sizeB, moveA, moveB, nMoves, startA, startB) {
  const size = sizeA * sizeB;
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  const start = startB * sizeA + startA;
  dist[start] = 0; queue[tail++] = start;
  while (head < tail) {
    const cur = queue[head++];
    const a = cur % sizeA, b = (cur - a) / sizeA;
    const d = dist[cur] + 1;
    for (let m = 0; m < nMoves; m++) {
      const idx = moveB[b * nMoves + m] * sizeA + moveA[a * nMoves + m];
      if (dist[idx] === 255) { dist[idx] = d; queue[tail++] = idx; }
    }
  }
  return dist;
}

// ---- search ----------------------------------------------------------------------------------------------------------
const FACE_OF_H = H_MOVES.map((m) => Math.floor(m / 3));

// ALLOW1[last] lists the moves allowed after a move on face `last` (6 = no previous move): never the same face, and
// of two opposite faces only the order U then D, R then L, F then B.
const ALLOW1 = [], ALLOW2 = [];
for (let last = 0; last <= 6; last++) {
  const l1 = [], l2 = [];
  for (let m = 0; m < 18; m++) { const f = Math.floor(m / 3); if ((last === 6 || (f !== last && f !== last - 3))) l1.push(m); }
  for (let j = 0; j < 10; j++) { const f = FACE_OF_H[j]; if ((last === 6 || (f !== last && f !== last - 3))) l2.push(j); }
  ALLOW1.push(Uint8Array.from(l1)); ALLOW2.push(Uint8Array.from(l2));
}

const ALLOW1MASK = ALLOW1.map((l) => l.reduce((x, m) => x | (1 << m), 0));
let NOT_H_MASK_V = 0; for (let m = 0; m < 18; m++) if (!IS_H[m]) NOT_H_MASK_V |= 1 << m;
const NOT_H_MASK = NOT_H_MASK_V;

/**
 * A search context: closures over the tables. ctl holds the mutable numbers (work done, work limit, total bound).
 * level(v, d1, cb) enumerates every phase-1 path of exactly d1 moves of variant v and finishes each with phase 2.
 */
export function makeSearch() {
  const t = buildTables();
  const { twistMove, flipMove, sliceMove, cpMove, epMove, spMove, pCpSp, pEpSp } = t;
  const MCP = MOVE.map((M) => Uint8Array.from(M.cp)), MEP = MOVE.map((M) => Uint8Array.from(M.ep));
  const ctl = { work: 0, limit: 0, bound: 24 };
  const path = new Uint8Array(40), sol2 = new Uint8Array(40);
  const cpA = new Uint8Array(8), cpB = new Uint8Array(8), epA = new Uint8Array(12), epB = new Uint8Array(12);
  let work = 0, limit = 0, bound = 24, found = false, curV = null, curD1 = 0, cb = null;
  const sync = () => { ctl.work = work; };

  function dfs2(c, e, s, rem, last, d) {
    if (rem === 0) { if (c === 0 && e === 0 && s === 0) found = true; return; }
    work++;
    const list = ALLOW2[last];
    for (let i = 0; i < list.length; i++) {
      const j = list[i];
      const nc = cpMove[c * 10 + j], ns = spMove[s * 10 + j];
      if (pCpSp[ns * N_PERM8 + nc] >= rem) continue;
      const ne = epMove[e * 10 + j];
      if (pEpSp[ns * N_PERM8 + ne] >= rem) continue;
      sol2[d] = H_MOVES[j];
      dfs2(nc, ne, ns, rem - 1, FACE_OF_H[j], d + 1);
      if (found) return;
    }
  }

  const { pCpOnly } = t;
  function leaf(lastFace, c) {
    const v = curV, d1 = curD1;
    const k = bound - d1;
    if (k < 0) return;
    let ep = epA, eq = epB;
    ep.set(v.ep);
    for (let i = 0; i < d1; i++) {
      const mep = MEP[path[i]];
      for (let j = 0; j < 12; j++) eq[j] = ep[mep[j]];
      const x = ep; ep = eq; eq = x;
    }
    const e = rank(ep.subarray(0, 8), 8);
    const s = rank([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8], 4);
    const hh = Math.max(pCpSp[s * N_PERM8 + c], pEpSp[s * N_PERM8 + e]);
    if (hh > k) return;
    for (let depth = hh; depth <= k; depth++) {
      found = false;
      dfs2(c, e, s, depth, lastFace, 0);
      if (found) {
        const moves = Array.from(path.subarray(0, d1)).concat(Array.from(sol2.subarray(0, depth)));
        cb(moves, d1 + depth);
        return;
      }
      if (work > limit) return;
    }
  }

  const { mTS, mFS, mTF } = t;
  const CP18 = t.cp18Move, PTS = t.pTwistSlice, PFS = t.pFlipSlice;
  const XCS = t.exact.classSym, XST = t.exact.symTwist, XNIB = t.exact.nib, EXACT_D = EXACT_DEPTH;

  function dfs1(tw, fl, sl, cpc, rem, last, d) {
    if (work > limit) return;
    work++;
    const iTS = 2 * (sl * N_TWIST + tw), iFS = 2 * (sl * N_FLIP + fl), iTF = 2 * (fl * N_TWIST + tw);
    let mask = ALLOW1MASK[last];
    let w = mTS[iTS], h = w >>> 18;
    if (h === rem) mask &= w & 0x3ffff; else if (h === rem - 1) mask &= mTS[iTS + 1];
    w = mFS[iFS]; h = w >>> 18;
    if (h === rem) mask &= w & 0x3ffff; else if (h === rem - 1) mask &= mFS[iFS + 1];
    w = mTF[iTF]; h = w >>> 18;
    if (h === rem) mask &= w & 0x3ffff; else if (h === rem - 1) mask &= mTF[iTF + 1];
    const tb = tw * 18, fb = fl * 18, sb = sl * 18;
    if (rem === 1) {
      mask &= NOT_H_MASK;
      while (mask !== 0) {
        const low = mask & -mask, m = 31 - Math.clz32(low);
        mask ^= low;
        if (twistMove[tb + m] === 0 && flipMove[fb + m] === 0 && sliceMove[sb + m] === 0) {
          const c = CP18[cpc * 18 + m];
          if (pCpOnly[c] <= bound - curD1) { path[d] = m; leaf((m / 3) | 0, c); }
        }
      }
      return;
    }
    const r1 = rem - 1;
    while (mask !== 0) {
      const low = mask & -mask, m = 31 - Math.clz32(low);
      mask ^= low;
      const nt = twistMove[tb + m], nf = flipMove[fb + m], ns = sliceMove[sb + m];
      // exact distance of the child (UNKNOWN = more than EXACT_DEPTH)
      if (r1 <= EXACT_D) { // the exact table can only prune within its range
        const v = XCS[nf * N_SLICE + ns], j = (v >> 4) * N_TWIST + XST[((v & 15) * N_TWIST) + nt];
        if (((XNIB[j >> 1] >> ((j & 1) << 2)) & 15) > r1) continue;
      }
      path[d] = m;
      dfs1(nt, nf, ns, CP18[cpc * 18 + m], r1, (m / 3) | 0, d + 1);
    }
  }

  return {
    ctl,
    setLimit(n) { limit = n; },
    setBound(n) { bound = n; },
    getBound() { return bound; },
    getWork() { return work; },
    level(v, d1, callback) {
      curV = v; curD1 = d1; cb = callback;
      const ht = mTS[2 * (v.slice * N_TWIST + v.twist)] >>> 18, hf = mFS[2 * (v.slice * N_FLIP + v.flip)] >>> 18, hx = mTF[2 * (v.flip * N_TWIST + v.twist)] >>> 18;
      if (Math.max(ht, hf, hx) > d1) return;
      { const vv = XCS[v.flip * N_SLICE + v.slice], j = (vv >> 4) * N_TWIST + XST[(vv & 15) * N_TWIST + v.twist]; const ex = (XNIB[j >> 1] >> ((j & 1) << 2)) & 15; if (ex === 15 ? d1 <= EXACT_D : ex > d1) return; }
      dfs1(v.twist, v.flip, v.slice, v.cpc, d1, 6, 0);
    },
  };
}

// ---- variants --------------------------------------------------------------------------------------------------------
/**
 * The six variants of a cube given as facelet colours: [rotations 0..2] x [cube, inverse]. A variant carries what the
 * search needs and how to turn its answer back into moves on the original cube.
 */
export function makeVariants(colors) {
  const out = [];
  for (let times = 0; times < 3; times++) {
    const rotated = fromColors(rotateColors(colors, times));
    const back = moveBackMap(times);
    for (const inv of [false, true]) {
      const st = inv ? inverse(rotated) : rotated;
      out.push({
        times, inv,
        twist: twistOf(st.co), flip: flipOf(st.eo), slice: sliceOf(st.ep),
        cp: Uint8Array.from(st.cp), ep: Uint8Array.from(st.ep), cpc: rank(st.cp, 8),
        // moves found for this variant's state -> moves on the original cube
        toOriginal(moves) {
          const mapped = moves.map((m) => back[m]);
          return inv ? mapped.reverse().map(invertMove) : mapped;
        },
      });
    }
  }
  // the same cube in the two other frames (rotated once and twice more), for pruning by all three axes
  for (const v of out) {
    v.ax = [1, 2].map((k) => {
      const o = out.find((w) => w.times === (v.times + k) % 3 && w.inv === v.inv);
      return [o.twist, o.flip, o.slice];
    });
  }
  return out;
}

export function lowerBound(v) {
  const t = buildTables();
  return Math.max(t.pTwistSlice[v.slice * N_TWIST + v.twist], t.pFlipSlice[v.slice * N_FLIP + v.flip], t.pTwistFlip[v.flip * N_TWIST + v.twist]);
}

/** Search all variants level by level (phase-1 length 0, 1, 2, ...) until the work budget is spent. Returns moves or null. */
export function solveCube(colors, budget, opts = {}) {
  const S = makeSearch();
  const variants = makeVariants(colors);
  const lbs = variants.map(lowerBound);
  let best = null;
  S.setLimit(budget);
  S.setBound(opts.startBound ?? 24);
  const stats = { levels: [] };
  for (let d1 = 1; d1 <= 18 && S.getWork() < budget; d1++) {
    if (d1 > S.getBound()) break;
    const before = S.getWork();
    for (let i = 0; i < variants.length && S.getWork() < budget; i++) {
      const v = variants[i];
      if (d1 < lbs[i]) continue;
      S.level(v, d1, (moves, total) => {
        if (total <= S.getBound()) { best = v.toOriginal(moves); S.setBound(total - 1); if (stats.firstAt === undefined) stats.firstAt = S.getWork(); }
      });
    }
    stats.levels.push([d1, S.getWork() - before]);
  }
  if (best === null) { // never leave a cube unanswered: widen the bound and ignore the budget until some solution turns up
    S.setLimit(Infinity); S.setBound(40);
    for (let d1 = 1; d1 <= 20 && best === null; d1++) {
      for (let i = 0; i < variants.length && best === null; i++) {
        if (d1 < lbs[i]) continue;
        S.level(variants[i], d1, (moves, total) => { if (best === null) best = variants[i].toOriginal(moves); S.setBound(total); });
      }
    }
  }
  stats.work = S.getWork();
  return { moves: best, stats };
}
