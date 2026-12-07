// Exact phase-1 distances for every coordinate triple (twist, flip, slice) that is within EXACT_DEPTH moves of the goal
// H, stored once per symmetry orbit. Everything farther away reads as "more than EXACT_DEPTH".
//
// The 16 up-down-axis symmetries act on each coordinate separately. A (flip, slice) pair is reduced to a class, the
// smallest pair of its orbit, plus the symmetry that takes it there; the twist is turned by that same symmetry. The
// table has one 4-bit entry per (class, twist).

import { CORNER_FACELET, EDGE_FACELET } from './cube.mjs';
import { symMatrices, faceletMap } from './sym.mjs';

export const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495;
export const EXACT_DEPTH = 8;
export const UNKNOWN = 15;

/**
 * The action of one symmetry on the coordinates, from the sticker geometry. A symmetry moves corner slot s to cs[s]
 * (twist keeps its value, or is negated for a mirror) and edge slot s to es[s]. Edges keep their flip, except that
 * when the symmetry turns the middle-layer edges the other way round (beta = 1), an edge in a slot of the other kind
 * than its own flips. So flip' depends on the flip bits and on the slice, and slice' on the slice alone:
 *     flip' = A[flip] ^ B[slice],  slice' = S[slice].
 */
function symAction(M, helpers) {
  const { twistToCo, twistOf, flipToEo, flipOf, slicePositions, sliceOf } = helpers;
  const { dest } = faceletMap(M);
  const es = [], swap = [], cs = [];
  let mirror = false;
  for (let s = 0; s < 12; s++) {
    const [p0, p1] = EDGE_FACELET[s], q0 = dest[p0], q1 = dest[p1];
    const t = EDGE_FACELET.findIndex((f) => (f[0] === q0 && f[1] === q1) || (f[0] === q1 && f[1] === q0));
    es.push(t); swap.push(EDGE_FACELET[t][0] === q0 ? 0 : 1);
  }
  for (let s = 0; s < 8; s++) {
    const q = CORNER_FACELET[s].map((p) => dest[p]);
    const t = CORNER_FACELET.findIndex((F) => q.every((x) => F.includes(x)));
    if (CORNER_FACELET[t].indexOf(q[0]) !== 0) throw new Error('a corner sticker 0 left index 0');
    cs.push(t);
    if (s === 0) mirror = (CORNER_FACELET[t].indexOf(q[1]) - 0 + 3) % 3 !== 1;
  }
  if (new Set(swap.slice(0, 8)).size !== 1 || swap[0] !== 0 || new Set(swap.slice(8)).size !== 1) throw new Error('unexpected edge shifts');
  const beta = swap[8];

  const twist = new Uint16Array(N_TWIST);
  for (let t = 0; t < N_TWIST; t++) {
    const co = twistToCo(t), out = new Array(8);
    for (let s = 0; s < 8; s++) out[cs[s]] = mirror ? (3 - co[s]) % 3 : co[s];
    twist[t] = twistOf(out);
  }
  const A = new Uint16Array(N_FLIP);
  for (let f = 0; f < N_FLIP; f++) {
    const eo = flipToEo(f), out = new Array(12);
    for (let s = 0; s < 12; s++) out[es[s]] = eo[s];
    A[f] = flipOf(out);
  }
  const B = new Uint16Array(N_SLICE), S = new Uint16Array(N_SLICE);
  for (let c = 0; c < N_SLICE; c++) {
    const ep = slicePositions[c], mis = new Array(12), ep2 = new Array(12);
    for (let s = 0; s < 12; s++) { mis[es[s]] = beta && ((s >= 8) !== (ep[s] >= 8)) ? 1 : 0; ep2[es[s]] = ep[s]; }
    B[c] = flipOf(mis); S[c] = sliceOf(ep2);
  }
  return { twist, A, B, S };
}

let HELPERS = null;
/** The 16 symmetries' coordinate actions packed as 16 x (twist[2187], A[2048], B[495], S[495]) u16. */
export function packedSymActions(helpers) {
  const stride = N_TWIST + N_FLIP + 2 * N_SLICE, out = new Uint16Array(16 * stride);
  symMatrices().forEach((M, g) => {
    const a = symAction(M, helpers), o = g * stride;
    out.set(a.twist, o); out.set(a.A, o + N_TWIST); out.set(a.B, o + N_TWIST + N_FLIP); out.set(a.S, o + N_TWIST + N_FLIP + N_SLICE);
  });
  return out;
}
export const __symAction = (M) => symAction(M, HELPERS);

export function buildExact(helpers, moves) {
  HELPERS = helpers;
  const { twistMove, flipMove, sliceMove } = moves;
  const actions = symMatrices().map((M) => symAction(M, helpers));
  if (actions.length !== 16) throw new Error('expected 16 symmetries');
  const symTwist = new Uint16Array(16 * N_TWIST);
  actions.forEach((a, g) => symTwist.set(a.twist, g * N_TWIST));

  // classes of (flip, slice) pairs, index p = flip * 495 + slice
  const NP = N_FLIP * N_SLICE;
  const classSym = new Int32Array(NP); // class << 4 | symmetry taking the pair to its class representative
  const best = new Int32Array(NP), bestSym = new Uint8Array(NP);
  for (let f = 0; f < N_FLIP; f++) for (let s = 0; s < N_SLICE; s++) {
    let b = f * N_SLICE + s, bg = 0;
    for (let g = 1; g < 16; g++) { const q = (actions[g].A[f] ^ actions[g].B[s]) * N_SLICE + actions[g].S[s]; if (q < b) { b = q; bg = g; } }
    best[f * N_SLICE + s] = b; bestSym[f * N_SLICE + s] = bg;
  }
  const classOfRep = new Int32Array(NP).fill(-1);
  const repFlip = [], repSlice = [];
  for (let p = 0; p < NP; p++) if (best[p] === p) { classOfRep[p] = repFlip.length; repFlip.push(Math.floor(p / N_SLICE)); repSlice.push(p % N_SLICE); }
  for (let p = 0; p < NP; p++) classSym[p] = (classOfRep[best[p]] << 4) | bestSym[p];
  const nClasses = repFlip.length;
  const RF = Uint16Array.from(repFlip), RS = Uint16Array.from(repSlice);
  // symmetries (other than the identity) that fix a class representative: they relate different twists of one orbit
  const stabs = new Array(nClasses);
  for (let c = 0; c < nClasses; c++) {
    const list = [], f = RF[c], sl = RS[c], p = f * N_SLICE + sl;
    for (let g = 1; g < 16; g++) if (((actions[g].A[f] ^ actions[g].B[sl]) * N_SLICE + actions[g].S[sl]) === p) list.push(g);
    stabs[c] = list;
  }

  // breadth-first search from the goal over (class, twist), exact up to EXACT_DEPTH
  const nib = new Uint8Array((nClasses * N_TWIST + 1) >> 1).fill(0xff);
  const get = (i) => (nib[i >> 1] >> ((i & 1) << 2)) & 15;
  const put = (i, d) => { const sh = (i & 1) << 2; nib[i >> 1] = (nib[i >> 1] & ~(15 << sh)) | (d << sh); };
  const start = (classSym[0] >> 4) * N_TWIST + symTwist[(classSym[0] & 15) * N_TWIST + 0]; // the goal: flip 0, slice 0, twist 0
  // mark an entry and every entry related to it by a symmetry fixing its class representative
  const mark = (j, d) => {
    put(j, d);
    const c = (j / N_TWIST) | 0, list = stabs[c];
    if (list.length) { const tw = j - c * N_TWIST; for (const g of list) { const k = c * N_TWIST + symTwist[g * N_TWIST + tw]; if (get(k) === UNKNOWN) put(k, d); } }
  };
  mark(start, 0);
  let frontier = [start];
  const counts = [1];
  for (let d = 0; d < EXACT_DEPTH; d++) {
    const next = [];
    const expand = d + 1 < EXACT_DEPTH; // depth EXACT_DEPTH states are marked but never expanded
    for (let i = 0; i < frontier.length; i++) {
      const idx = frontier[i];
      const c = (idx / N_TWIST) | 0, tw = idx - c * N_TWIST;
      const fb = RF[c] * 18, sb = RS[c] * 18, tb = tw * 18;
      for (let m = 0; m < 18; m++) {
        const v = classSym[flipMove[fb + m] * N_SLICE + sliceMove[sb + m]];
        const j = (v >> 4) * N_TWIST + symTwist[(v & 15) * N_TWIST + twistMove[tb + m]];
        if (((nib[j >> 1] >> ((j & 1) << 2)) & 15) === UNKNOWN) { mark(j, d + 1); if (expand) next.push(j); else counts[d + 1] = (counts[d + 1] ?? 0) + 1; }
      }
    }
    if (expand) counts[d + 1] = next.length;
    frontier = next;
  }
  return { nib, classSym, symTwist, nClasses, counts, get };
}
