// The 16 symmetries of the cube that keep the up-down axis: the four turns about it, the left-right mirror, and the
// half turn about the front-back axis. A phase-1 coordinate triple (twist, flip, slice) has the same distance to the
// goal after any of them, so a distance table needs one entry per orbit.
//
// Each symmetry is a signed 3x3 matrix. It moves facelets by geometry and renames the colours by where each face
// goes; the result is again a legal cube (a mirror image with two colours swapped is). The coordinate action of a
// symmetry is read off by applying it to cubies built from one coordinate at a time.

import { fromColors, SOLVED_COLORS, POS, NORM, INDEX_OF, FACES_AXIS, CORNER_FACELET, EDGE_FACELET, applyFaceletMove } from './cube.mjs';

const mul = (a, b) => a.map((_, i) => [0, 1, 2].map((j) => a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j]));
const apply = (M, v) => [0, 1, 2].map((i) => M[i][0] * v[0] + M[i][1] * v[1] + M[i][2] * v[2]).map((x) => (x === 0 ? 0 : x));
const ROT_Y = [[0, 0, 1], [0, 1, 0], [-1, 0, 0]];   // 90 degrees about the up axis
const MIRROR_X = [[-1, 0, 0], [0, 1, 0], [0, 0, 1]];
const ROT_Z2 = [[-1, 0, 0], [0, -1, 0], [0, 0, 1]];  // half turn about the front-back axis
const IDENT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** The 16 matrices, identity first. */
export function symMatrices() {
  const key = (M) => JSON.stringify(M);
  const seen = new Map([[key(IDENT), IDENT]]);
  let frontier = [IDENT];
  while (frontier.length) {
    const next = [];
    for (const M of frontier) for (const G of [ROT_Y, MIRROR_X, ROT_Z2]) {
      const P = mul(G, M);
      if (!seen.has(key(P))) { seen.set(key(P), P); next.push(P); }
    }
    frontier = next;
  }
  return [...seen.values()];
}

export function faceletMap(M) {
  const dest = new Array(54);
  for (let i = 0; i < 54; i++) dest[i] = INDEX_OF(apply(M, POS[i]), apply(M, NORM[i]));
  const faceMap = FACES_AXIS.map((a) => FACES_AXIS.findIndex((b) => apply(M, a).every((x, k) => x === b[k])));
  return { dest, faceMap };
}

export function applySymColors(M, col) {
  const { dest, faceMap } = faceletMap(M);
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[dest[i]] = faceMap[col[i]];
  return out;
}

/** The move m' with M(move m) = move m', for the 18 moves. */
export function symMoveMap(M) {
  const map = [];
  for (let m = 0; m < 18; m++) {
    const target = applySymColors(M, applyFaceletMove(SOLVED_COLORS, m)).join();
    let found = -1;
    for (let k = 0; k < 18; k++) if (applyFaceletMove(SOLVED_COLORS, k).join() === target) { found = k; break; }
    if (found < 0) throw new Error('symmetry does not map moves to moves');
    map.push(found);
  }
  return map;
}

// cubie state -> colours (the inverse of fromColors)
export function toColors(st) {
  const col = SOLVED_COLORS.slice();
  for (let s = 0; s < 8; s++) {
    const c = st.cp[s], o = st.co[s];
    for (let k = 0; k < 3; k++) col[CORNER_FACELET[s][(k + o) % 3]] = Math.floor(CORNER_FACELET[c][k] / 9);
  }
  for (let s = 0; s < 12; s++) {
    const c = st.ep[s], o = st.eo[s];
    for (let k = 0; k < 2; k++) col[EDGE_FACELET[s][(k + o) % 2]] = Math.floor(EDGE_FACELET[c][k] / 9);
  }
  return col;
}
