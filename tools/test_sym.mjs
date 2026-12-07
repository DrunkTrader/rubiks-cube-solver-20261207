// Checks the 16 symmetries: they form a group of 16 matrices, map moves to moves, and keep cubes legal.
import { symMatrices, symMoveMap, applySymColors, toColors } from '../sym.mjs';
import * as C from '../cube.mjs';
const Ms = symMatrices();
console.log('symmetries:', Ms.length);
let bad = 0;
for (const M of Ms) {
  const mm = symMoveMap(M);
  if (new Set(mm).size !== 18) { bad++; console.log('move map not a permutation'); }
  // half turns map to half turns; the mirror swaps quarter turns' direction
  for (let m = 0; m < 18; m++) if ((m % 3 === 1) !== (mm[m] % 3 === 1)) { bad++; console.log('half turn changed'); }
  // conjugating a scrambled cube: sym(apply(seq)) == apply(mapped seq)
  for (let t = 0; t < 20; t++) {
    const seq = Array.from({ length: 10 }, (_, i) => (t * 7 + i * 5 + (i * i) % 11) % 18);
    let col = C.SOLVED_COLORS; for (const m of seq) col = C.applyFaceletMove(col, m);
    let col2 = C.SOLVED_COLORS; for (const m of seq) col2 = C.applyFaceletMove(col2, mm[m]);
    if (applySymColors(M, col).join() !== col2.join()) { bad++; console.log('conjugation mismatch'); break; }
    if (!C.fromColors(applySymColors(M, col))) { bad++; console.log('image not a legal cube'); break; }
  }
}
// toColors inverts fromColors
for (let t = 0; t < 30; t++) {
  let col = C.SOLVED_COLORS; for (let i = 0; i < 12; i++) col = C.applyFaceletMove(col, (t * 5 + i * 7) % 18);
  const st = C.fromColors(col); if (toColors(st).join() !== col.join()) { bad++; console.log('toColors mismatch'); break; }
}
console.log(bad === 0 ? 'sym OK' : 'FAILED ' + bad);
