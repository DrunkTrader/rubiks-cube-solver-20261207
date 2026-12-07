# Rubik's Cube solver (make.fun rubiks-cube-solver-01, 6 December 2026)

`node main.ts` reads `/input/<id>/cube.txt` and writes `/output/<id>/solution.txt`.

A two-phase search (Kociemba's method), written for this contest:

- phase 1 brings the cube into H = <U, D, R2, L2, F2, B2>. It is pruned by three projection tables, kept as move
  masks (the moves that lower or keep each projection's distance), and by an exact phase-1 distance table: every
  coset within 8 moves, one 4-bit entry per (flip-slice symmetry class, twist) under the 16 symmetries that keep the
  up-down axis;
- the corner permutation is carried through phase 1, and one move before a phase-1 solution a small table checks
  that the corners can still finish within the moves left;
- phase 2 solves inside H with two pruning tables (corners and edges, each with the middle-layer permutation);
- every cube is searched from six views (three axes, the cube and its inverse), level by level of phase-1 length,
  the shortest answer kept.

The search runs in WebAssembly built from `native/src/lib.rs`:
`cargo build --release --target wasm32-unknown-unknown`, then copy
`native/target/wasm32-unknown-unknown/release/cubesearch.wasm` here. The JavaScript side (`cube.mjs`, `sym.mjs`,
`exact.mjs`, `solver.mjs`, `wasm_solver.mjs`) derives the 18 moves and the symmetries from the facelet geometry and
passes them in. `solver.mjs` is also a plain JavaScript two-phase solver, used only if the WebAssembly answer ever
failed its replay. Budgets count search nodes, never the clock, so two runs write the same bytes.

Tests: `node tools/test_cube.mjs` (against the kit's cube model), `node tools/test_sym.mjs`,
`node tools/test_exact.mjs`, `node tools/test_complete.mjs 12 20` (finds a solution no longer than every scramble).
