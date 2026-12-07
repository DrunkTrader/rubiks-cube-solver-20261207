// usage: node tools/eval_wasm.mjs <dir> <budget> <n> [flags] [startBound]
import { readFileSync } from 'node:fs';
import { parseFacelets, fromColors, applyMove, isSolved } from '../cube.mjs';
import { loadWasmSolver } from '../wasm_solver.mjs';
const [dir, budget, n, flags, sb] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4] ?? 1e9), Number(process.argv[5] ?? 0), Number(process.argv[6] ?? 24)];
const W = await loadWasmSolver(new URL('../cubesearch.wasm', import.meta.url));
const keys = JSON.parse(readFileSync(dir + '/keys.json', 'utf8'));
let sum = 0, pts = 0, cnt = 0, ms = 0, work = 0; const hist = {};
for (const id of Object.keys(keys).slice(0, n)) {
  const col = parseFacelets(readFileSync(`${dir}/${id}/cube.txt`, 'utf8'));
  const t0 = performance.now(); const R = W.solve(col, budget, sb, 18, flags); ms += performance.now() - t0; work += R.work;
  let st = fromColors(col); for (const m of R.moves) st = applyMove(st, m);
  if (!isSolved(st)) throw new Error('not solved ' + id);
  const par = keys[id] - 2, L = R.moves.length;
  pts += 200 + 800 * Math.min(1, par / L) ** 2; sum += L; cnt++; hist[L] = (hist[L] ?? 0) + 1;
}
console.log(`flags ${flags} budget ${budget}: avg len ${(sum / cnt).toFixed(2)} score ${Math.round(pts / cnt * 1000)} ms/cube ${Math.round(ms / cnt)} Mwork/s ${(work / ms / 1000).toFixed(2)} hist ${JSON.stringify(hist)}`);
