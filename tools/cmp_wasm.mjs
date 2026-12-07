// The WebAssembly core must answer exactly what solver.mjs answers (same moves, same work) for the same budget.
import { readFileSync } from 'node:fs';
import { parseFacelets, fromColors, applyMove, isSolved } from '../cube.mjs';
import { solveCube, buildTables } from '../solver.mjs';
import { loadWasmSolver } from '../wasm_solver.mjs';
const dir = process.argv[2] ?? '/tmp/set30', budget = Number(process.argv[3] ?? 2e6), n = Number(process.argv[4] ?? 10);
let t0 = performance.now(); const W = await loadWasmSolver(new URL('../cubesearch.wasm', import.meta.url)); console.log('wasm init ms', Math.round(performance.now() - t0));
t0 = performance.now(); buildTables(); console.log('js init ms', Math.round(performance.now() - t0));
const keys = JSON.parse(readFileSync(dir + '/keys.json', 'utf8'));
let same = 0, tj = 0, tw = 0;
for (const id of Object.keys(keys).slice(0, n)) {
  const col = parseFacelets(readFileSync(`${dir}/${id}/cube.txt`, 'utf8'));
  let a = performance.now(); const J = solveCube(col, budget); tj += performance.now() - a;
  a = performance.now(); const R = W.solve(col, budget); tw += performance.now() - a;
  let st = fromColors(col); for (const m of R.moves) st = applyMove(st, m);
  const eq = J.moves.join() === R.moves.join() && J.stats.work === R.work;
  if (eq) same++; else console.log(id, 'DIFF js', J.moves.length, J.stats.work, 'wasm', R.moves.length, R.work);
  if (!isSolved(st)) console.log(id, 'WASM ANSWER DOES NOT SOLVE');
}
console.log(`identical ${same}/${n}; js ${Math.round(tj)} ms, wasm ${Math.round(tw)} ms`);
