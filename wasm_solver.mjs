// Drives the WebAssembly search core (native/src/lib.rs, built to cubesearch.wasm): passes it the moves and the
// symmetry actions, then solves cubes by their six variants, the same way solver.mjs does.
import { readFileSync } from 'node:fs';
import { MOVE, FACE_ROT } from './cube.mjs';
import { coordHelpers, makeVariants } from './solver.mjs';
import { packedSymActions } from './exact.mjs';

export async function loadWasmSolver(wasmUrl) {
  const { instance } = await WebAssembly.instantiate(readFileSync(wasmUrl));
  const x = instance.exports;
  const mem = () => new Uint8Array(x.memory.buffer);
  // moves: 18 x (cp, co, ep, eo)
  const mp = x.alloc(18 * 40 + 18);
  const mv = new Uint8Array(18 * 40 + 18);
  MOVE.forEach((M, m) => { mv.set(M.cp, m * 40); mv.set(M.co, m * 40 + 8); mv.set(M.ep, m * 40 + 16); mv.set(M.eo, m * 40 + 28); });
  // move m of a frame as a move of the frame rotated once more (a 120-degree turn about the URF-DBL diagonal)
  for (let m = 0; m < 18; m++) mv[18 * 40 + m] = FACE_ROT[Math.floor(m / 3)] * 3 + (m % 3);
  mem().set(mv, mp);
  const sym = packedSymActions(coordHelpers());
  const sp = x.alloc(sym.byteLength);
  mem().set(new Uint8Array(sym.buffer, sym.byteOffset, sym.byteLength), sp);
  x.init(mp, sp);

  function writeVariants(variants) {
    const io = x.io(), buf = mem();
    variants.forEach((v, i) => {
      const o = io + i * 32;
      const put16 = (k, val) => { buf[o + k] = val & 255; buf[o + k + 1] = val >> 8; };
      put16(0, v.twist); put16(2, v.flip); put16(4, v.slice); put16(6, v.cpc);
      buf.set(v.ep, o + 8);
      put16(20, v.ax[0][0]); put16(22, v.ax[0][1]); put16(24, v.ax[0][2]);
      put16(26, v.ax[1][0]); put16(28, v.ax[1][1]); put16(30, v.ax[1][2]);
    });
  }

  /**
   * A resumable search on one cube. step(budget) searches on from where the last step stopped, for solutions shorter
   * than the best so far, and spends at most about `budget` nodes. best: moves on the original cube, or null.
   */
  function session(colors, opts = {}) {
    const variants = makeVariants(colors);
    const st = { best: null, d1: 1, vi: 0, finished: false, work: 0, flags: opts.flags ?? 0, maxD1: opts.maxD1 ?? 18, startBound: opts.startBound ?? 24 };
    st.step = (budget) => {
      if (st.finished) return st;
      writeVariants(variants);
      const bound = st.best ? st.best.length - 1 : st.startBound;
      const len = x.solve(variants.length, budget, bound, st.maxD1, st.flags, st.d1, st.vi);
      const io = x.io(), out = mem();
      st.work += Number(new DataView(x.memory.buffer).getBigUint64(io + 64, true));
      if (len !== 255) st.best = variants[out[io]].toOriginal(Array.from(out.subarray(io + 2, io + 2 + len)));
      st.d1 = out[io + 72]; st.vi = out[io + 73]; st.finished = out[io + 74] === 1;
      return st;
    };
    return st;
  }

  /** Solves a cube given as facelet colours in one go. Returns { moves, work } (moves on the original cube). */
  function solve(colors, budget, startBound = 24, maxD1 = 18, flags = 0) {
    const s = session(colors, { startBound, maxD1, flags });
    s.step(budget);
    return { moves: s.best, work: s.work };
  }

  return { solve, session };
}
