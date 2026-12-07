// Cube model for the solver: facelet geometry, cubie state, whole-cube rotations and the inverse.
// Everything here is derived from the facelet layout stated in the contest rules (faces U R F D L B, nine facelets
// each, read row by row as seen from outside with U up), so the 18 moves are generated, not typed in.

export const FACES = 'URFDLB';
const AXIS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]]; // outward normal of U R F D L B

// Position (x right, y up, z towards the viewer at F) of each of the 54 facelets and the face it looks out of.
export const POS = [];
export const NORM = [];
(function layout() {
  // For face f, facelet k (0..8) = row r, column c. The grid maps (r, c) to a cube position as seen from outside.
  const grid = {
    U: (r, c) => [c - 1, 1, r - 1],        // top row is the back
    R: (r, c) => [1, 1 - r, 1 - c],        // left column is the front
    F: (r, c) => [c - 1, 1 - r, 1],
    D: (r, c) => [c - 1, -1, 1 - r],       // top row is the front
    L: (r, c) => [-1, 1 - r, c - 1],       // left column is the back
    B: (r, c) => [1 - c, 1 - r, -1],       // left column is the +x side
  };
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 9; k++) {
      POS[9 * f + k] = grid[FACES[f]](Math.floor(k / 3), k % 3);
      NORM[9 * f + k] = AXIS[f];
    }
  }
})();

const key = (p, n) => p.join(',') + '|' + n.join(',');
const INDEX = new Map();
for (let i = 0; i < 54; i++) INDEX.set(key(POS[i], NORM[i]), i);
export const FACES_AXIS = AXIS;
export const INDEX_OF = (p, n) => { const j = INDEX.get(key(p, n)); if (j === undefined) throw new Error('no such facelet'); return j; };

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm0 = (v) => v.map((x) => (x === 0 ? 0 : x)); // no negative zero

/** Rotate v by -90 degrees about the unit axis a (clockwise seen from the tip of a). */
function rotCw(a, v) {
  const d = dot(a, v);
  const c = cross(a, v);
  return norm0([a[0] * d - c[0], a[1] * d - c[1], a[2] * d - c[2]]);
}

// FACELET_MOVE[m][i]: the facelet that the sticker at i goes to, for the 18 moves (face*3 + 0 cw, 1 half, 2 ccw).
export const FACELET_MOVE = [];
for (let f = 0; f < 6; f++) {
  const a = AXIS[f];
  const cw = [];
  for (let i = 0; i < 54; i++) {
    if (dot(POS[i], a) !== 1) { cw.push(i); continue; }
    const j = INDEX.get(key(rotCw(a, POS[i]), rotCw(a, NORM[i])));
    if (j === undefined) throw new Error('bad rotation');
    cw.push(j);
  }
  const twice = cw.map((j) => cw[j]);
  const thrice = twice.map((j) => cw[j]);
  FACELET_MOVE.push(cw, twice, thrice);
}

export function applyFaceletMove(s, m) {
  const out = new Array(54);
  const p = FACELET_MOVE[m];
  for (let i = 0; i < 54; i++) out[p[i]] = s[i];
  return out;
}

// ---- cubies ------------------------------------------------------------------------------------------------------
const fi = (face, n) => 9 * FACES.indexOf(face) + n - 1;
// Slots: corners URF UFL ULB UBR DFR DLF DBL DRB; edges UR UF UL UB DR DF DL DB FR FL BL BR.
export const CORNER_FACELET = [
  [fi('U', 9), fi('R', 1), fi('F', 3)], [fi('U', 7), fi('F', 1), fi('L', 3)],
  [fi('U', 1), fi('L', 1), fi('B', 3)], [fi('U', 3), fi('B', 1), fi('R', 3)],
  [fi('D', 3), fi('F', 9), fi('R', 7)], [fi('D', 1), fi('L', 9), fi('F', 7)],
  [fi('D', 7), fi('B', 9), fi('L', 7)], [fi('D', 9), fi('R', 9), fi('B', 7)],
];
export const EDGE_FACELET = [
  [fi('U', 6), fi('R', 2)], [fi('U', 8), fi('F', 2)], [fi('U', 4), fi('L', 2)], [fi('U', 2), fi('B', 2)],
  [fi('D', 6), fi('R', 8)], [fi('D', 2), fi('F', 8)], [fi('D', 4), fi('L', 8)], [fi('D', 8), fi('B', 8)],
  [fi('F', 6), fi('R', 4)], [fi('F', 4), fi('L', 6)], [fi('B', 6), fi('L', 4)], [fi('B', 4), fi('R', 6)],
];
const faceOf = (i) => Math.floor(i / 9);
const CORNER_COLORS = CORNER_FACELET.map((t) => t.map(faceOf));
const EDGE_COLORS = EDGE_FACELET.map((t) => t.map(faceOf));
const setKey = (a) => [...a].sort((x, y) => x - y).join('');
const CORNER_BY_SET = new Map(CORNER_COLORS.map((c, i) => [setKey(c), i]));
const EDGE_BY_SET = new Map(EDGE_COLORS.map((c, i) => [setKey(c), i]));

/** Facelet colours (array of 54 face indices 0..5) -> cubie state, or null when the string is not a legal cube. */
export function fromColors(col) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let s = 0; s < 8; s++) {
    const c = CORNER_FACELET[s].map((i) => col[i]);
    const id = CORNER_BY_SET.get(setKey(c));
    if (id === undefined) return null;
    const primary = CORNER_COLORS[id][0]; // U or D
    const o = c.indexOf(primary);
    if (o < 0) return null;
    // the other two colours must follow in the cubie's own cyclic order
    if (c[(o + 1) % 3] !== CORNER_COLORS[id][1] || c[(o + 2) % 3] !== CORNER_COLORS[id][2]) return null;
    cp[s] = id; co[s] = o;
  }
  for (let s = 0; s < 12; s++) {
    const c = EDGE_FACELET[s].map((i) => col[i]);
    const id = EDGE_BY_SET.get(setKey(c));
    if (id === undefined) return null;
    ep[s] = id;
    if (c[0] === EDGE_COLORS[id][0] && c[1] === EDGE_COLORS[id][1]) eo[s] = 0;
    else if (c[0] === EDGE_COLORS[id][1] && c[1] === EDGE_COLORS[id][0]) eo[s] = 1;
    else return null;
  }
  const st = { cp, co, ep, eo };
  return isLegal(st) ? st : null;
}

function parity(p) {
  let v = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) v ^= 1;
  return v;
}

export function isLegal(st) {
  if (new Set(st.cp).size !== 8 || new Set(st.ep).size !== 12) return false;
  if (st.co.reduce((a, b) => a + b, 0) % 3 !== 0) return false;
  if (st.eo.reduce((a, b) => a + b, 0) % 2 !== 0) return false;
  return parity(st.cp) === parity(st.ep);
}

export const SOLVED_COLORS = Array.from({ length: 54 }, (_, i) => faceOf(i));

/** Facelet string (letters) -> colour array, or null. */
export function parseFacelets(text) {
  const s = text.trim();
  if (s.length !== 54) return null;
  const col = [];
  for (const ch of s) {
    const f = FACES.indexOf(ch);
    if (f < 0) return null;
    col.push(f);
  }
  return col;
}

// The 18 moves as cubie permutations, read off the facelet moves applied to the solved cube.
export const MOVE = [];
for (let m = 0; m < 18; m++) {
  const st = fromColors(applyFaceletMove(SOLVED_COLORS, m));
  if (!st) throw new Error('move ' + m + ' is not a legal cube');
  MOVE.push(st); // cp[slot] = the cubie that lands in the slot, co/eo likewise (solved cubie i sits in slot i)
}

/** state * m: apply move m (0..17) to a cubie state. */
export function applyMove(st, m) {
  const M = MOVE[m];
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[i] = st.cp[M.cp[i]]; co[i] = (st.co[M.cp[i]] + M.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[i] = st.ep[M.ep[i]]; eo[i] = st.eo[M.ep[i]] ^ M.eo[i]; }
  return { cp, co, ep, eo };
}

export function inverse(st) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) cp[st.cp[i]] = i;
  for (let i = 0; i < 8; i++) co[i] = (3 - st.co[cp[i]]) % 3;
  for (let i = 0; i < 12; i++) ep[st.ep[i]] = i;
  for (let i = 0; i < 12; i++) eo[i] = st.eo[ep[i]];
  return { cp, co, ep, eo };
}

export function isSolved(st) {
  return st.cp.every((v, i) => v === i) && st.co.every((v) => v === 0) && st.ep.every((v, i) => v === i) && st.eo.every((v) => v === 0);
}

// ---- whole-cube rotations (the three axes of the two-phase target group) ----------------------------------------------
// Rotating the whole cube by the 120-degree turn about the (1,1,1) diagonal sends each face to another face and
// takes the up-down axis to another axis. Conjugating a cube by it re-labels its facelets.
const ROT = (v) => [v[2], v[0], v[1]]; // a proper rotation: x <- z, y <- x, z <- y
const faceIndexOfNormal = (n) => AXIS.findIndex((a) => a[0] === n[0] && a[1] === n[1] && a[2] === n[2]);
export const FACE_ROT = AXIS.map((a) => faceIndexOfNormal(ROT(a)));

/** Colours of the cube turned by `times` rotations: each sticker moves to its rotated place and its letter is renamed. */
export function rotateColors(col, times) {
  let cur = col;
  for (let t = 0; t < times; t++) {
    const out = new Array(54);
    for (let i = 0; i < 54; i++) {
      const j = INDEX.get(key(norm0(ROT(POS[i])), norm0(ROT(NORM[i]))));
      out[j] = FACE_ROT[cur[i]];
    }
    cur = out;
  }
  return cur;
}

/** Face relabelling by `times` rotations, as a move map (move m of the rotated frame -> move of the original frame). */
export function moveBackMap(times) {
  // rotated-frame face g corresponds to original face f with FACE_ROT^times[f] = g
  const back = new Array(6);
  for (let f = 0; f < 6; f++) {
    let g = f;
    for (let t = 0; t < times; t++) g = FACE_ROT[g];
    back[g] = f;
  }
  const map = new Array(18);
  for (let m = 0; m < 18; m++) map[m] = back[Math.floor(m / 3)] * 3 + (m % 3);
  return map;
}

export const moveName = (m) => FACES[Math.floor(m / 3)] + ["", '2', "'"][m % 3];
export const invertMove = (m) => Math.floor(m / 3) * 3 + [2, 1, 0][m % 3];
