// Cross-checks cube.mjs against the kit's own cube model (the notation the checker uses).
// Needs the contest kit: KIT=<path to the unpacked kit> node tools/test_cube.mjs
const KIT = process.env.KIT ?? process.env.HOME + '/makefun-work/rubiks-cube-solver-01-run-20261206-kit';
const { Cube: KCube } = await import(KIT + '/program/generator/subject/cube.mjs');
import * as C from '../cube.mjs';
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
let bad = 0;
// 1. every single move and random sequences: facelet strings must match the kit's
for (let t = 0; t < 300; t++) {
  const len = t < 18 ? 1 : 1 + Math.floor(rnd() * 25);
  const seq = t < 18 ? [t] : Array.from({ length: len }, () => Math.floor(rnd() * 18));
  const kit = new KCube().apply(seq).toFacelets();
  let col = C.SOLVED_COLORS;
  for (const m of seq) col = C.applyFaceletMove(col, m);
  const mine = col.map((f) => C.FACES[f]).join('');
  if (kit !== mine) { bad++; if (bad < 4) console.log('facelet mismatch', seq, kit, mine); }
  // 2. cubie state from facelets equals the cubie state from applying the moves
  const st = C.fromColors(col);
  let st2 = C.fromColors(C.SOLVED_COLORS);
  for (const m of seq) st2 = C.applyMove(st2, m);
  if (!st || JSON.stringify(st) !== JSON.stringify(st2)) { bad++; if (bad < 4) console.log('cubie mismatch', seq); }
  // 3. inverse: state * inverse(state) is solved; undoing the sequence reversed+inverted solves it
  let s3 = st; for (const m of [...seq].reverse().map(C.invertMove)) s3 = C.applyMove(s3, m);
  if (!C.isSolved(s3)) { bad++; console.log('undo failed', seq); }
  const inv = C.inverse(st);
  let inv2 = C.fromColors(C.SOLVED_COLORS); for (const m of [...seq].reverse().map(C.invertMove)) inv2 = C.applyMove(inv2, m);
  if (JSON.stringify(inv) !== JSON.stringify(inv2)) { bad++; console.log('inverse mismatch', seq); }
  // 4. rotation: if X solves the rotated cube (here X = its own undo sequence mapped), mapping back solves the original
  for (const times of [1, 2]) {
    const rc = C.rotateColors(col, times);
    const rs = C.fromColors(rc);
    if (!rs) { bad++; console.log('rotated cube illegal'); continue; }
    // the rotated cube was made by the rotated sequence: map each move through the rotation (forward map)
    const back = C.moveBackMap(times);
    const fwd = new Array(18); for (let m = 0; m < 18; m++) fwd[back[m]] = m;
    let sol = rs;
    for (const m of [...seq].reverse().map(C.invertMove).map((m) => fwd[m])) sol = C.applyMove(sol, m);
    if (!C.isSolved(sol)) { bad++; console.log('rotation solve failed', times, seq); }
  }
}
console.log(bad === 0 ? 'cube.mjs OK: matches the kit on 300 sequences (facelets, cubies, inverse, rotations)' : 'FAILED ' + bad);
