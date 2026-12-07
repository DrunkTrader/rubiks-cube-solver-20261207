// usage: node tools/eval_set.mjs <dir with keys.json> <budget per cube> [first n]  -> avg length, avg points, work
import { readFileSync, readdirSync } from 'node:fs';
import { parseFacelets, fromColors, applyMove, isSolved } from '../cube.mjs';
import { solveCube, buildTables } from '../solver.mjs';
const dir = process.argv[2], budget = Number(process.argv[3]), n = Number(process.argv[4] ?? 1e9);
const keys = JSON.parse(readFileSync(dir + '/keys.json', 'utf8'));
buildTables();
let sum = 0, pts = 0, cnt = 0, ms = 0; const hist = {};
for (const id of Object.keys(keys).slice(0, n)) {
  const col = parseFacelets(readFileSync(`${dir}/${id}/cube.txt`, 'utf8'));
  const t0 = performance.now();
  const { moves } = solveCube(col, budget);
  ms += performance.now() - t0;
  let st = fromColors(col); for (const m of moves) st = applyMove(st, m);
  if (!isSolved(st)) throw new Error('not solved ' + id);
  const par = keys[id] - 2;
  pts += 200 + 800 * Math.min(1, par / moves.length) ** 2; sum += moves.length; cnt++; hist[moves.length] = (hist[moves.length] ?? 0) + 1;
}
console.log(`budget ${budget}: avg len ${(sum / cnt).toFixed(2)}  score ${Math.round(pts / cnt * 1000)}  ms/cube ${Math.round(ms / cnt)}  hist ${JSON.stringify(hist)}`);
