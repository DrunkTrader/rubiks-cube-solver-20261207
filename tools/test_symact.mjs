// Checks each symmetry's coordinate action against the image of full random cubes.
import * as C from '../cube.mjs';
import { symMatrices, applySymColors } from '../sym.mjs';
import { twistOf, flipOf, sliceOf } from '../solver.mjs';
import * as E from '../exact.mjs';
const mod = await import('../exact.mjs');
const Ms = symMatrices();
let bad = { tw: 0, fl: 0, sl: 0 };
for (let g = 0; g < 16; g++) {
  const act = mod.__symAction(Ms[g]);
  for (let t = 0; t < 40; t++) {
    let col = C.SOLVED_COLORS; for (let i = 0; i < 25; i++) col = C.applyFaceletMove(col, (t * 13 + i * 7 + g + i * i) % 18);
    const st = C.fromColors(col), im = C.fromColors(applySymColors(Ms[g], col));
    const tw = twistOf(st.co), fl = flipOf(st.eo), sl = sliceOf(st.ep);
    if (act.twist[tw] !== twistOf(im.co)) bad.tw++;
    if ((act.A[fl] ^ act.B[sl]) !== flipOf(im.eo)) bad.fl++;
    if (act.S[sl] !== sliceOf(im.ep)) bad.sl++;
  }
}
console.log('mismatches', JSON.stringify(bad));
