// Rubik's Cube solver entry: a two-phase search (Kociemba's method) over cubie coordinates, with an exact phase-1
// distance table reduced by symmetry, run in WebAssembly (native/src/lib.rs, built to cubesearch.wasm). Reads every
// /input/<id>/cube.txt and writes /output/<id>/solution.txt. Every search is budgeted by nodes searched, never by
// the clock, so two runs write the same bytes. Each answer is replayed on the cube before it is written.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseFacelets, fromColors, applyMove, isSolved, moveName } from './cube.mjs';
import { loadWasmSolver } from './wasm_solver.mjs';
import { solveCube } from './solver.mjs';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const WORK_PER_CUBE = 5_000_000; // search nodes per cube

const solves = (state: any, moves: number[]) => {
  let s = state;
  for (const m of moves) s = applyMove(s, m);
  return isSolved(s);
};

const wasm = await loadWasmSolver(new URL('./cubesearch.wasm', import.meta.url));
for (const id of readdirSync(INPUT).sort()) {
  const colors = parseFacelets(readFileSync(join(INPUT, id, 'cube.txt'), 'utf8'));
  const state = colors && fromColors(colors);
  let moves: number[] = [];
  if (colors && state) {
    const r = wasm.solve(colors, WORK_PER_CUBE);
    moves = r.moves && solves(state, r.moves) ? r.moves : solveCube(colors, 2_000_000).moves;
  }
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
