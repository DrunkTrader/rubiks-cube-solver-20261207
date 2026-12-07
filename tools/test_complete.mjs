// Completeness: for a scramble of length L there is a solution of length <= L, so the search must find one when its
// budget lets it finish the phase-1 levels up to L. Short scrambles keep that affordable.
import { SOLVED_COLORS, applyFaceletMove, fromColors, applyMove, isSolved } from '../cube.mjs';
import { loadWasmSolver } from '../wasm_solver.mjs';
import { solveCube } from '../solver.mjs';
const W = await loadWasmSolver(new URL('../cubesearch.wasm', import.meta.url));
let a = 99; const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const L = Number(process.argv[2] ?? 11), N = Number(process.argv[3] ?? 30), useJs = process.argv[4] === 'js';
let bad = 0;
for (let k = 0; k < N; k++) {
  const moves = []; let last = -1;
  while (moves.length < L) { const m = Math.floor(rnd() * 18), f = Math.floor(m / 3); if (last !== -1 && (f === last || f === last - 3)) continue; moves.push(m); last = f; }
  let col = SOLVED_COLORS; for (const m of moves) col = applyFaceletMove(col, m);
  const r = useJs ? { moves: solveCube(col, 1e12, { startBound: L }).moves } : W.solve(col, 1e12, L, 18, 32);
  const len = r.moves ? r.moves.length : 99;
  let st = fromColors(col); for (const m of r.moves ?? []) st = applyMove(st, m);
  if (!r.moves || len > L || !isSolved(st)) { bad++; console.log('scramble', k, 'L', L, 'found', len, isSolved(st) ? '' : 'NOT SOLVED'); }
}
console.log(bad ? `INCOMPLETE: ${bad}/${N} scrambles of length ${L} got no solution <= ${L}` : `complete: all ${N} scrambles of length ${L} solved in <= ${L}`);
