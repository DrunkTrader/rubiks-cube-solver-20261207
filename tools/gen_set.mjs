// Draws a test set with the contest generator's rules: L in 16..18, moves never repeat a face, opposite faces only in
// the order U D, R L, F B. Writes <dir>/<id>/cube.txt and <dir>/keys.json ({id: L}).
import { mkdirSync, writeFileSync } from 'node:fs';
import { SOLVED_COLORS, applyFaceletMove, FACES } from '../cube.mjs';
const [dir, count, seed0] = [process.argv[2], Number(process.argv[3] ?? 30), Number(process.argv[4] ?? 1)];
let a = seed0 >>> 0;
const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ri = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const keys = {};
for (let k = 0; k < count; k++) {
  const L = ri(16, 18), moves = []; let last = -1;
  while (moves.length < L) { const m = ri(0, 17), f = Math.floor(m / 3); if (last !== -1 && (f === last || f === last - 3)) continue; moves.push(m); last = f; }
  let col = SOLVED_COLORS; for (const m of moves) col = applyFaceletMove(col, m);
  const id = 'i' + String(k + 1).padStart(3, '0');
  mkdirSync(`${dir}/${id}`, { recursive: true });
  writeFileSync(`${dir}/${id}/cube.txt`, col.map((f) => FACES[f]).join('') + '\n');
  keys[id] = L;
}
writeFileSync(`${dir}/keys.json`, JSON.stringify(keys));
console.log('wrote', count, 'cubes to', dir);
