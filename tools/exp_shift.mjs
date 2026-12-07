import { symMatrices, faceletMap } from '../sym.mjs';
import { EDGE_FACELET, CORNER_FACELET } from '../cube.mjs';
const Ms = symMatrices();
let nonconstEdge = 0, nonconstCorner = 0;
Ms.forEach((M, g) => {
  const { dest } = faceletMap(M);
  const eSlot = [], eSwap = [];
  for (let s = 0; s < 12; s++) {
    const [p0, p1] = EDGE_FACELET[s]; const q0 = dest[p0], q1 = dest[p1];
    const s2 = EDGE_FACELET.findIndex((f) => (f[0] === q0 && f[1] === q1) || (f[0] === q1 && f[1] === q0));
    eSlot.push(s2); eSwap.push(EDGE_FACELET[s2][0] === q0 ? 0 : 1);
  }
  const ud = new Set(eSwap.slice(0, 8)), sl = new Set(eSwap.slice(8, 12));
  if (ud.size > 1 || sl.size > 1) nonconstEdge++;
  const cSwap = [], cShift = [], cSlot = [];
  for (let s = 0; s < 8; s++) {
    const f = CORNER_FACELET[s]; const q = f.map((p) => dest[p]);
    const s2 = CORNER_FACELET.findIndex((F) => q.every((x) => F.includes(x)));
    cSlot.push(s2);
    // index of sticker 0 and of sticker 1 in the target slot
    const i0 = CORNER_FACELET[s2].indexOf(q[0]), i1 = CORNER_FACELET[s2].indexOf(q[1]);
    cSwap.push((i1 - i0 + 3) % 3 === 1 ? 'rot' : 'mirror'); cShift.push(i0);
  }
  console.log('sym', g, 'edge flips by slot', eSwap.join(''), ' corner sticker0->index', cShift.join(''), new Set(cSwap).size > 1 ? 'MIXED' : cSwap[0]);
});
console.log('syms with non-constant edge shifts within a type:', nonconstEdge);
