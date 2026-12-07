// usage: node tools/run_practice.mjs [budgetWork] [dir of inputs]   (prints lengths vs L and time)
import { readFileSync, readdirSync } from 'node:fs';
import { parseFacelets, fromColors, applyMove, isSolved, moveName } from '../cube.mjs';
import { solveCube, buildTables } from '../solver.mjs';
const K = process.env.KIT ?? process.env.HOME + '/makefun-work/rubiks-cube-solver-01-run-20261206-kit';
const budget = Number(process.argv[2] ?? 2e7);
const dir = process.argv[3] ?? K + '/practice/input';
const keys = JSON.parse(readFileSync(K + '/practice/reference/manifest.json', 'utf8')).instances;
let t0 = performance.now();
buildTables();
console.log('tables ms', Math.round(performance.now() - t0));
let sum = 0, score = 0;
for (const id of readdirSync(dir).sort()) {
  const col = parseFacelets(readFileSync(dir + '/' + id + '/cube.txt', 'utf8'));
  const t1 = performance.now();
  const { moves, stats } = solveCube(col, budget);
  const ms = Math.round(performance.now() - t1);
  let st = fromColors(col); for (const m of moves) st = applyMove(st, m);
  const L = keys.find((k) => k.id === id)?.key.L; const par = L - 2;
  const ok = isSolved(st);
  const pts = ok ? 200 + 800 * Math.min(1, par / moves.length) ** 2 : 0;
  sum += moves.length; score += pts;
  console.log(id, 'L', L, 'len', moves.length, ok ? 'ok' : 'NOT SOLVED', 'ms', ms, 'work', stats.work, 'pts', Math.round(pts), moves.map(moveName).join(' '));
}
console.log('avg len', (sum / 10).toFixed(2), 'score', Math.round(score * 100));
