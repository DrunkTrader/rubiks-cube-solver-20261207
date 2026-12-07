# Rubik's Cube solver (make.fun rubiks-cube-solver-01, 6 December 2026)

`node main.ts` reads `/input/<id>/cube.txt` and writes `/output/<id>/solution.txt`.

A two-phase search (Kociemba's method):

- phase 1 brings the cube into H = <U, D, R2, L2, F2, B2>, pruned by three projection tables and by an exact
  phase-1 distance table (every coset within 8 moves, reduced by the 16 symmetries that keep the up-down axis);
- phase 2 solves inside H with two pruning tables;
- every cube is searched from six views (three axes, the cube and its inverse), shortest answer kept;
- a small corner table looks ahead from phase 1 and cuts paths whose corners cannot finish in time.

The search runs in WebAssembly built from `native/src/lib.rs` (`cargo build --release --target wasm32-unknown-unknown`,
then copy `native/target/wasm32-unknown-unknown/release/cubesearch.wasm` here). `solver.mjs` is the same search in
plain JavaScript; `tools/cmp_wasm.mjs` checks both give the same answers. Budgets count search nodes, never the clock.

Tests: `node tools/test_cube.mjs`, `node tools/test_sym.mjs`, `node tools/test_exact.mjs`.
