// Drives the WebAssembly search core (native/src/lib.rs, built to cubesearch.wasm): passes it the moves and the
// symmetry actions, then solves cubes by their six variants, the same way solver.mjs does.
import { readFileSync } from 'node:fs';
import { MOVE } from './cube.mjs';
import { coordHelpers, makeVariants } from './solver.mjs';
import { packedSymActions } from './exact.mjs';

export async function loadWasmSolver(wasmUrl) {
  const { instance } = await WebAssembly.instantiate(readFileSync(wasmUrl));
  const x = instance.exports;
  const mem = () => new Uint8Array(x.memory.buffer);
  // moves: 18 x (cp, co, ep, eo)
  const mp = x.alloc(18 * 40);
  const mv = new Uint8Array(18 * 40);
  MOVE.forEach((M, m) => { mv.set(M.cp, m * 40); mv.set(M.co, m * 40 + 8); mv.set(M.ep, m * 40 + 16); mv.set(M.eo, m * 40 + 28); });
  mem().set(mv, mp);
  const sym = packedSymActions(coordHelpers());
  const sp = x.alloc(sym.byteLength);
  mem().set(new Uint8Array(sym.buffer, sym.byteOffset, sym.byteLength), sp);
  x.init(mp, sp);

  /** Solves a cube given as facelet colours. Returns { moves, work } (moves on the original cube). */
  function solve(colors, budget, startBound = 24, maxD1 = 18, flags = 0) {
    const variants = makeVariants(colors);
    const io = x.io();
    const buf = mem();
    variants.forEach((v, i) => {
      const o = io + i * 20;
      buf[o] = v.twist & 255; buf[o + 1] = v.twist >> 8;
      buf[o + 2] = v.flip & 255; buf[o + 3] = v.flip >> 8;
      buf[o + 4] = v.slice & 255; buf[o + 5] = v.slice >> 8;
      buf[o + 6] = v.cpc & 255; buf[o + 7] = v.cpc >> 8;
      buf.set(v.ep, o + 8);
    });
    const len = x.solve(variants.length, budget, startBound, maxD1, flags);
    const out = mem();
    const work = Number(new DataView(x.memory.buffer).getBigUint64(io + 64, true));
    if (len === 255) return { moves: null, work };
    const vi = out[io];
    const raw = Array.from(out.subarray(io + 2, io + 2 + len));
    return { moves: variants[vi].toOriginal(raw), work };
  }
  return { solve };
}
