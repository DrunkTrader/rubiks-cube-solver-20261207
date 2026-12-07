//! Two-phase search core, compiled to WebAssembly and driven by main.ts.
//!
//! The JS side passes in the 18 moves (as cubie permutations) and the coordinate actions of the 16 symmetries that
//! keep the up-down axis; this module builds every table from them and runs the search. It mirrors solver.mjs move
//! for move, so both give the same answers. The work budget counts search nodes, never the clock.

use std::vec::Vec;

const N_TWIST: usize = 2187;
const N_FLIP: usize = 2048;
const N_SLICE: usize = 495;
const N_PERM8: usize = 40320;
const N_PERM4: usize = 24;
const EXACT_DEPTH: u32 = 8;
const UNKNOWN: u32 = 15;
const LCP_DEPTH: usize = 2;
const H_MOVES: [usize; 10] = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];

#[derive(Clone, Copy)]
struct Mv {
    cp: [u8; 8],
    co: [u8; 8],
    ep: [u8; 12],
    eo: [u8; 12],
}

/// Unchecked read for the search's hot paths: every index there is a coordinate (or a coordinate times a row
/// length plus a column) inside its table by construction, so the bounds checks are dead weight.
macro_rules! at {
    ($v:expr, $i:expr) => {
        unsafe { *$v.get_unchecked($i) }
    };
}

struct Tables {
    mv: [Mv; 18],
    twist_move: Vec<u16>,
    flip_move: Vec<u16>,
    slice_move: Vec<u16>,
    cp18: Vec<u16>,
    cp_move: Vec<u16>,
    ep_move: Vec<u16>,
    sp_move: Vec<u8>,
    p_ts: Vec<u8>,
    p_fs: Vec<u8>,
    p_tf: Vec<u8>,
    m_ts: Vec<i32>,
    m_fs: Vec<i32>,
    m_tf: Vec<i32>,
    p_cpsp: Vec<u8>,
    p_epsp: Vec<u8>,
    p_cponly: Vec<u8>,
    /// lcp[r * 40320 + c]: the least phase-2 corner distance reachable from corner permutation c in r more moves
    lcp: Vec<u8>,
    /// (flip, slice) -> (flip-slice class << 4 | symmetry taking the pair to its class representative)
    x_cs: Vec<u32>,
    /// symmetry g applied to a twist: x_st[g * 2187 + twist]
    x_st: Vec<u16>,
    /// exact phase-1 distance, 4 bits per (flip-slice class, twist), UNKNOWN past EXACT_DEPTH
    x_nib: Vec<u8>,
    allow1: [u32; 7],
    allow2: [[u8; 10]; 7],
    allow2_len: [usize; 7],
    not_h: u32,
    is_h: [bool; 18],
}

static mut TABLES: Option<Tables> = None;
static mut IO: [u8; 4096] = [0; 4096];

fn binom(n: usize, k: usize) -> usize {
    if k > n {
        return 0;
    }
    let mut r: usize = 1;
    for i in 1..=k {
        r = r * (n - k + i) / i;
    }
    r
}

fn twist_of(co: &[u8]) -> usize {
    let mut t = 0;
    for i in 0..7 {
        t = t * 3 + co[i] as usize;
    }
    t
}
fn flip_of(eo: &[u8]) -> usize {
    let mut f = 0;
    for i in 0..11 {
        f = f * 2 + eo[i] as usize;
    }
    f
}
fn slice_of(ep: &[u8]) -> usize {
    let (mut a, mut x) = (0, 0);
    for j in (0..12).rev() {
        if ep[j] >= 8 {
            a += binom(11 - j, x + 1);
            x += 1;
        }
    }
    a
}
fn twist_to_co(mut t: usize) -> [u8; 8] {
    let mut co = [0u8; 8];
    let mut sum = 0;
    for i in (0..7).rev() {
        co[i] = (t % 3) as u8;
        sum += co[i] as usize;
        t /= 3;
    }
    co[7] = ((3 - sum % 3) % 3) as u8;
    co
}
fn flip_to_eo(mut f: usize) -> [u8; 12] {
    let mut eo = [0u8; 12];
    let mut sum = 0;
    for i in (0..11).rev() {
        eo[i] = (f & 1) as u8;
        sum += eo[i] as usize;
        f >>= 1;
    }
    eo[11] = (sum & 1) as u8;
    eo
}
fn rank(p: &[u8]) -> usize {
    let n = p.len();
    let mut r = 0;
    for i in 0..n - 1 {
        let mut c = 0;
        for j in i + 1..n {
            if p[j] < p[i] {
                c += 1;
            }
        }
        r = r * (n - i) + c;
    }
    r
}
fn unrank(mut r: usize, n: usize) -> Vec<u8> {
    let mut digits = vec![0usize; n];
    for i in (0..n - 1).rev() {
        let base = n - i;
        digits[i] = r % base;
        r /= base;
    }
    let mut avail: Vec<u8> = (0..n as u8).collect();
    digits.iter().map(|&d| avail.remove(d)).collect()
}

/// Distance over pairs (a, b), index b * size_a + a; move tables laid out [coordinate * n_moves + move].
fn bfs<A: Copy + Into<u32>, B: Copy + Into<u32>>(size_a: usize, size_b: usize, move_a: &[A], move_b: &[B], n_moves: usize) -> Vec<u8> {
    let size = size_a * size_b;
    let mut dist = vec![255u8; size];
    let mut queue = vec![0u32; size];
    let (mut head, mut tail) = (0usize, 0usize);
    dist[0] = 0;
    queue[tail] = 0;
    tail += 1;
    while head < tail {
        let cur = queue[head] as usize;
        head += 1;
        let a = cur % size_a;
        let b = cur / size_a;
        let d = dist[cur] + 1;
        for m in 0..n_moves {
            let idx = move_b[b * n_moves + m].into() as usize * size_a + move_a[a * n_moves + m].into() as usize;
            if dist[idx] == 255 {
                dist[idx] = d;
                queue[tail] = idx as u32;
                tail += 1;
            }
        }
    }
    dist
}

fn masks<A: Copy + Into<u32>, B: Copy + Into<u32>>(dist: &[u8], size_a: usize, size_b: usize, move_a: &[A], move_b: &[B]) -> Vec<i32> {
    let mut packed = vec![0i32; 2 * size_a * size_b];
    for b in 0..size_b {
        for a in 0..size_a {
            let i = b * size_a + a;
            let d = dist[i];
            let (mut l, mut e) = (0i32, 0i32);
            for m in 0..18 {
                let nd = dist[move_b[b * 18 + m].into() as usize * size_a + move_a[a * 18 + m].into() as usize];
                if nd < d {
                    l |= 1 << m;
                }
                if nd <= d {
                    e |= 1 << m;
                }
            }
            packed[2 * i] = l | ((d as i32) << 18);
            packed[2 * i + 1] = e;
        }
    }
    packed
}

fn build(moves: &[u8], sym: &[u16]) -> Tables {
    let mut mv = [Mv { cp: [0; 8], co: [0; 8], ep: [0; 12], eo: [0; 12] }; 18];
    for m in 0..18 {
        let b = &moves[m * 40..m * 40 + 40];
        mv[m].cp.copy_from_slice(&b[0..8]);
        mv[m].co.copy_from_slice(&b[8..16]);
        mv[m].ep.copy_from_slice(&b[16..28]);
        mv[m].eo.copy_from_slice(&b[28..40]);
    }
    let mut twist_move = vec![0u16; N_TWIST * 18];
    for t in 0..N_TWIST {
        let co = twist_to_co(t);
        for m in 0..18 {
            let mut out = [0u8; 8];
            for i in 0..8 {
                out[i] = (co[mv[m].cp[i] as usize] + mv[m].co[i]) % 3;
            }
            twist_move[t * 18 + m] = twist_of(&out) as u16;
        }
    }
    let mut flip_move = vec![0u16; N_FLIP * 18];
    for f in 0..N_FLIP {
        let eo = flip_to_eo(f);
        for m in 0..18 {
            let mut out = [0u8; 12];
            for i in 0..12 {
                out[i] = eo[mv[m].ep[i] as usize] ^ mv[m].eo[i];
            }
            flip_move[f * 18 + m] = flip_of(&out) as u16;
        }
    }
    let mut slice_pos = vec![[0u8; 12]; N_SLICE];
    for mask in 0..4096usize {
        if mask.count_ones() != 4 {
            continue;
        }
        let mut ep = [0u8; 12];
        let (mut hi, mut lo) = (8u8, 0u8);
        for j in 0..12 {
            if (mask >> j) & 1 == 1 {
                ep[j] = hi;
                hi += 1;
            } else {
                ep[j] = lo;
                lo += 1;
            }
        }
        slice_pos[slice_of(&ep)] = ep;
    }
    let mut slice_move = vec![0u16; N_SLICE * 18];
    for c in 0..N_SLICE {
        for m in 0..18 {
            let mut out = [0u8; 12];
            for i in 0..12 {
                out[i] = slice_pos[c][mv[m].ep[i] as usize];
            }
            slice_move[c * 18 + m] = slice_of(&out) as u16;
        }
    }
    let mut cp18 = vec![0u16; N_PERM8 * 18];
    let mut cp_move = vec![0u16; N_PERM8 * 10];
    let mut ep_move = vec![0u16; N_PERM8 * 10];
    for r in 0..N_PERM8 {
        let p = unrank(r, 8);
        for m in 0..18 {
            let mut q = [0u8; 8];
            for i in 0..8 {
                q[i] = p[mv[m].cp[i] as usize];
            }
            cp18[r * 18 + m] = rank(&q) as u16;
        }
        for j in 0..10 {
            let m = H_MOVES[j];
            let mut q = [0u8; 8];
            let mut e = [0u8; 8];
            for i in 0..8 {
                q[i] = p[mv[m].cp[i] as usize];
                e[i] = p[mv[m].ep[i] as usize];
            }
            cp_move[r * 10 + j] = rank(&q) as u16;
            ep_move[r * 10 + j] = rank(&e) as u16;
        }
    }
    let mut sp_move = vec![0u8; N_PERM4 * 10];
    for r in 0..N_PERM4 {
        let p = unrank(r, 4);
        for j in 0..10 {
            let m = H_MOVES[j];
            let mut q = [0u8; 4];
            for i in 0..4 {
                q[i] = p[(mv[m].ep[8 + i] - 8) as usize];
            }
            sp_move[r * 10 + j] = rank(&q) as u8;
        }
    }
    let p_ts = bfs(N_TWIST, N_SLICE, &twist_move, &slice_move, 18);
    let p_fs = bfs(N_FLIP, N_SLICE, &flip_move, &slice_move, 18);
    let p_tf = bfs(N_TWIST, N_FLIP, &twist_move, &flip_move, 18);
    let p_cpsp = bfs(N_PERM8, N_PERM4, &cp_move, &sp_move, 10);
    let p_epsp = bfs(N_PERM8, N_PERM4, &ep_move, &sp_move, 10);
    let m_ts = masks(&p_ts, N_TWIST, N_SLICE, &twist_move, &slice_move);
    let m_fs = masks(&p_fs, N_FLIP, N_SLICE, &flip_move, &slice_move);
    let m_tf = masks(&p_tf, N_TWIST, N_FLIP, &twist_move, &flip_move);
    let mut p_cponly = vec![255u8; N_PERM8];
    for s in 0..N_PERM4 {
        for c in 0..N_PERM8 {
            let d = p_cpsp[s * N_PERM8 + c];
            if d < p_cponly[c] {
                p_cponly[c] = d;
            }
        }
    }
    let mut lcp = vec![0u8; LCP_DEPTH * N_PERM8];
    lcp[..N_PERM8].copy_from_slice(&p_cponly);
    for r in 1..LCP_DEPTH {
        for c in 0..N_PERM8 {
            let mut b = 255u8;
            for m in 0..18 {
                let v = lcp[(r - 1) * N_PERM8 + cp18[c * 18 + m] as usize];
                if v < b { b = v; }
            }
            lcp[r * N_PERM8 + c] = b;
        }
    }
    let (x_cs, x_st, x_nib) = build_exact(sym, &twist_move, &flip_move, &slice_move);

    let mut is_h = [false; 18];
    for &m in H_MOVES.iter() {
        is_h[m] = true;
    }
    let mut not_h = 0u32;
    for m in 0..18 {
        if !is_h[m] {
            not_h |= 1 << m;
        }
    }
    let mut allow1 = [0u32; 7];
    let mut allow2 = [[0u8; 10]; 7];
    let mut allow2_len = [0usize; 7];
    for last in 0..7usize {
        for m in 0..18 {
            let f = m / 3;
            if last == 6 || (f != last && f + 3 != last) {
                allow1[last] |= 1 << m;
            }
        }
        for j in 0..10 {
            let f = H_MOVES[j] / 3;
            if last == 6 || (f != last && f + 3 != last) {
                allow2[last][allow2_len[last]] = j as u8;
                allow2_len[last] += 1;
            }
        }
    }
    Tables {
        mv, twist_move, flip_move, slice_move, cp18, cp_move, ep_move, sp_move, p_ts, p_fs, p_tf, m_ts, m_fs, m_tf,
        p_cpsp, p_epsp, p_cponly, lcp, x_cs, x_st, x_nib, allow1, allow2, allow2_len, not_h, is_h,
    }
}

/// Exact phase-1 distances up to EXACT_DEPTH, one 4-bit entry per (flip-slice class, twist). `sym` holds, for each of
/// the 16 symmetries: twist[2187], A[2048], B[495], S[495], with flip' = A[flip] ^ B[slice] and slice' = S[slice].
fn build_exact(sym: &[u16], twist_move: &[u16], flip_move: &[u16], slice_move: &[u16]) -> (Vec<u32>, Vec<u16>, Vec<u8>) {
    let stride = N_TWIST + N_FLIP + 2 * N_SLICE;
    let tw = |g: usize, t: usize| sym[g * stride + t] as usize;
    let a_ = |g: usize, f: usize| sym[g * stride + N_TWIST + f] as usize;
    let b_ = |g: usize, s: usize| sym[g * stride + N_TWIST + N_FLIP + s] as usize;
    let s_ = |g: usize, s: usize| sym[g * stride + N_TWIST + N_FLIP + N_SLICE + s] as usize;
    let mut x_st = vec![0u16; 16 * N_TWIST];
    for g in 0..16 {
        for t in 0..N_TWIST {
            x_st[g * N_TWIST + t] = tw(g, t) as u16;
        }
    }
    let np = N_FLIP * N_SLICE;
    let mut best = vec![0u32; np];
    let mut best_sym = vec![0u8; np];
    for f in 0..N_FLIP {
        for s in 0..N_SLICE {
            let mut b = f * N_SLICE + s;
            let mut bg = 0;
            for g in 1..16 {
                let q = (a_(g, f) ^ b_(g, s)) * N_SLICE + s_(g, s);
                if q < b {
                    b = q;
                    bg = g;
                }
            }
            best[f * N_SLICE + s] = b as u32;
            best_sym[f * N_SLICE + s] = bg as u8;
        }
    }
    let mut class_of_rep = vec![u32::MAX; np];
    let mut rep_f: Vec<u16> = Vec::new();
    let mut rep_s: Vec<u16> = Vec::new();
    for p in 0..np {
        if best[p] as usize == p {
            class_of_rep[p] = rep_f.len() as u32;
            rep_f.push((p / N_SLICE) as u16);
            rep_s.push((p % N_SLICE) as u16);
        }
    }
    let mut x_cs = vec![0u32; np];
    for p in 0..np {
        x_cs[p] = (class_of_rep[best[p] as usize] << 4) | best_sym[p] as u32;
    }
    let n_classes = rep_f.len();
    let mut stabs: Vec<Vec<u8>> = Vec::with_capacity(n_classes);
    for c in 0..n_classes {
        let (f, s) = (rep_f[c] as usize, rep_s[c] as usize);
        let p = f * N_SLICE + s;
        let mut list = Vec::new();
        for g in 1..16 {
            if (a_(g, f) ^ b_(g, s)) * N_SLICE + s_(g, s) == p {
                list.push(g as u8);
            }
        }
        stabs.push(list);
    }
    let total = n_classes * N_TWIST;
    let mut nib = vec![0xffu8; (total + 1) >> 1];
    #[inline(always)]
    fn get(nib: &[u8], i: usize) -> u32 {
        ((nib[i >> 1] >> ((i & 1) << 2)) & 15) as u32
    }
    #[inline(always)]
    fn put(nib: &mut [u8], i: usize, d: u32) {
        let sh = (i & 1) << 2;
        nib[i >> 1] = (nib[i >> 1] & !(15u8 << sh)) | ((d as u8) << sh);
    }
    let mark = |nib: &mut Vec<u8>, j: usize, d: u32| {
        put(nib, j, d);
        let c = j / N_TWIST;
        let t = j - c * N_TWIST;
        for &g in stabs[c].iter() {
            let k = c * N_TWIST + x_st[g as usize * N_TWIST + t] as usize;
            if get(nib, k) == UNKNOWN {
                put(nib, k, d);
            }
        }
    };
    let v0 = x_cs[0];
    let start = (v0 >> 4) as usize * N_TWIST + x_st[(v0 & 15) as usize * N_TWIST] as usize;
    mark(&mut nib, start, 0);
    let mut frontier: Vec<u32> = vec![start as u32];
    for d in 0..EXACT_DEPTH {
        let mut next: Vec<u32> = Vec::new();
        let expand = d + 1 < EXACT_DEPTH;
        for &idx in frontier.iter() {
            let idx = idx as usize;
            let c = idx / N_TWIST;
            let t = idx - c * N_TWIST;
            let (fb, sb, tb) = (rep_f[c] as usize * 18, rep_s[c] as usize * 18, t * 18);
            for m in 0..18 {
                let v = x_cs[flip_move[fb + m] as usize * N_SLICE + slice_move[sb + m] as usize];
                let j = (v >> 4) as usize * N_TWIST + x_st[(v & 15) as usize * N_TWIST + twist_move[tb + m] as usize] as usize;
                if get(&nib, j) == UNKNOWN {
                    mark(&mut nib, j, d + 1);
                    if expand {
                        next.push(j as u32);
                    }
                }
            }
        }
        frontier = next;
    }
    (x_cs, x_st, nib)
}

// ---- search ----------------------------------------------------------------------------------------------------------

struct Variant {
    twist: usize,
    flip: usize,
    slice: usize,
    cpc: usize,
    ep: [u8; 12],
}

struct Search<'a> {
    t: &'a Tables,
    work: u64,
    limit: u64,
    bound: usize,
    found: bool,
    d1: usize,
    path: [u8; 40],
    sol2: [u8; 40],
    v: usize,
    variants: &'a [Variant],
    best: Vec<u8>,
    best_variant: i32,
    flags: u32,
}

impl<'a> Search<'a> {
    #[inline(always)]
    fn exact_index(t: &Tables, tw: usize, fl: usize, sl: usize) -> usize {
        let v = at!(t.x_cs, fl * N_SLICE + sl);
        (v >> 4) as usize * N_TWIST + at!(t.x_st, (v & 15) as usize * N_TWIST + tw) as usize
    }

    #[inline(always)]
    fn exact(&self, tw: usize, fl: usize, sl: usize) -> u32 {
        let j = Self::exact_index(self.t, tw, fl, sl);
        ((at!(self.t.x_nib, j >> 1) >> ((j & 1) << 2)) & 15) as u32
    }

    /// The moves allowed out of a phase-1 node by the three projection tables (each reads one cache line).
    #[inline(always)]
    fn node_mask(t: &Tables, tw: usize, fl: usize, sl: usize, rem: usize, last: usize) -> u32 {
        let mut mask = at!(t.allow1, last) as i32;
        let its = 2 * (sl * N_TWIST + tw);
        let ifs = 2 * (sl * N_FLIP + fl);
        let itf = 2 * (fl * N_TWIST + tw);
        let r = rem as i32;
        let w = at!(t.m_ts, its);
        let h = w >> 18;
        if h == r { mask &= w & 0x3ffff; } else if h == r - 1 { mask &= at!(t.m_ts, its + 1); }
        let w = at!(t.m_fs, ifs);
        let h = w >> 18;
        if h == r { mask &= w & 0x3ffff; } else if h == r - 1 { mask &= at!(t.m_fs, ifs + 1); }
        let w = at!(t.m_tf, itf);
        let h = w >> 18;
        if h == r { mask &= w & 0x3ffff; } else if h == r - 1 { mask &= at!(t.m_tf, itf + 1); }
        mask as u32
    }

    fn dfs2(&mut self, c: usize, e: usize, s: usize, rem: usize, last: usize, d: usize) {
        if rem == 0 {
            if c == 0 && e == 0 && s == 0 {
                self.found = true;
            }
            return;
        }
        self.work += 1;
        let t = self.t;
        let n = t.allow2_len[last];
        for i in 0..n {
            let j = t.allow2[last][i] as usize;
            let nc = at!(t.cp_move, c * 10 + j) as usize;
            let ns = at!(t.sp_move, s * 10 + j) as usize;
            if at!(t.p_cpsp, ns * N_PERM8 + nc) as usize >= rem {
                continue;
            }
            let ne = at!(t.ep_move, e * 10 + j) as usize;
            if at!(t.p_epsp, ns * N_PERM8 + ne) as usize >= rem {
                continue;
            }
            self.sol2[d] = H_MOVES[j] as u8;
            self.dfs2(nc, ne, ns, rem - 1, H_MOVES[j] / 3, d + 1);
            if self.found {
                return;
            }
        }
    }

    fn leaf(&mut self, last_face: usize, c: usize) {
        let t = self.t;
        let d1 = self.d1;
        if self.bound < d1 {
            return;
        }
        let k = self.bound - d1;
        let mut ep = self.variants[self.v].ep;
        for i in 0..d1 {
            let mep = &t.mv[self.path[i] as usize].ep;
            let mut q = [0u8; 12];
            for j in 0..12 {
                q[j] = ep[mep[j] as usize];
            }
            ep = q;
        }
        let e = rank(&ep[0..8]);
        let s = rank(&[ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8]);
        let hh = core::cmp::max(at!(t.p_cpsp, s * N_PERM8 + c), at!(t.p_epsp, s * N_PERM8 + e)) as usize;
        if hh > k {
            return;
        }
        for depth in hh..=k {
            self.found = false;
            self.dfs2(c, e, s, depth, last_face, 0);
            if self.found {
                let total = d1 + depth;
                if total <= self.bound {
                    self.best.clear();
                    self.best.extend_from_slice(&self.path[0..d1]);
                    self.best.extend_from_slice(&self.sol2[0..depth]);
                    self.best_variant = self.v as i32;
                    self.bound = total - 1;
                }
                return;
            }
            if self.work > self.limit {
                return;
            }
        }
    }

    /// `ub`: an upper bound on the node's exact phase-1 distance (UNKNOWN when none is known). A child of a node with
    /// ub + 1 <= rem - 1 can certainly still reach the goal in time, so it needs no table read at all.
    fn dfs1(&mut self, tw: usize, fl: usize, sl: usize, cpc: usize, rem: usize, mask0: u32, ub: u32, d: usize) {
        if self.work > self.limit {
            return;
        }
        self.work += 1;
        let t = self.t;
        let (tb, fb, sb) = (tw * 18, fl * 18, sl * 18);
        let mut mask = mask0;
        if rem == 1 {
            mask &= t.not_h;
            while mask != 0 {
                let m = mask.trailing_zeros() as usize;
                mask &= mask - 1;
                if at!(t.twist_move, tb + m) == 0 && at!(t.flip_move, fb + m) == 0 && at!(t.slice_move, sb + m) == 0 {
                    let c = at!(t.cp18, cpc * 18 + m) as usize;
                    if self.bound >= self.d1 && (at!(t.p_cponly, c) as usize) <= self.bound - self.d1 {
                        self.path[d] = m as u8;
                        self.leaf(m / 3, c);
                    }
                }
            }
            return;
        }
        let r1 = rem - 1;
        // Gather the children first, each packed in one word (move 5 bits, twist 12, flip 11, slice 9, corner
        // permutation 16): their table reads are independent, so the processor overlaps the cache misses.
        let mut kids = core::mem::MaybeUninit::<[u64; 18]>::uninit();
        let kids = unsafe { &mut *kids.as_mut_ptr() };
        let mut n = 0usize;
        let lcp_ok = r1 < LCP_DEPTH; // further out the corner look-ahead never prunes; it only costs reads
        let lcp_base = r1 * N_PERM8;
        let room = self.bound - self.d1;
        while mask != 0 {
            let m = mask.trailing_zeros() as usize;
            mask &= mask - 1;
            let ncp = at!(t.cp18, cpc * 18 + m) as u64;
            if lcp_ok && (at!(t.lcp, lcp_base + ncp as usize) as usize) > room {
                continue;
            }
            let (nt, nf, ns) = (at!(t.twist_move, tb + m) as u64, at!(t.flip_move, fb + m) as u64, at!(t.slice_move, sb + m) as u64);
            unsafe { *kids.get_unchecked_mut(n) = m as u64 | (nt << 5) | (nf << 17) | (ns << 28) | (ncp << 37); }
            n += 1;
        }
        let mut dist = [ub + 1; 18];
        if !(ub != UNKNOWN && ub + 1 <= r1 as u32) {
            if (r1 as u32) <= EXACT_DEPTH {
                for i in 0..n {
                    let w = unsafe { *kids.get_unchecked(i) };
                    let j = Self::exact_index(t, ((w >> 5) & 0xfff) as usize, ((w >> 17) & 0x7ff) as usize, ((w >> 28) & 0x1ff) as usize);
                    unsafe { *dist.get_unchecked_mut(i) = ((at!(t.x_nib, j >> 1) >> ((j & 1) << 2)) & 15) as u32; }
                }
                let mut k = 0usize;
                for i in 0..n {
                    let di = unsafe { *dist.get_unchecked(i) };
                    if (di as usize) <= r1 {
                        unsafe {
                            *kids.get_unchecked_mut(k) = *kids.get_unchecked(i);
                            *dist.get_unchecked_mut(k) = di;
                        }
                        k += 1;
                    }
                }
                n = k;
            } else {
                for i in 0..n {
                    unsafe { *dist.get_unchecked_mut(i) = UNKNOWN; }
                }
            }
        }
        let mut msk = core::mem::MaybeUninit::<[u32; 18]>::uninit();
        let msk = unsafe { &mut *msk.as_mut_ptr() };
        for i in 0..n {
            let w = unsafe { *kids.get_unchecked(i) };
            let di = unsafe { *dist.get_unchecked(i) };
            let face = (w & 31) as usize / 3;
            // a slack child (its bound at least two under its remaining moves) needs no projection masks
            let mk = if di != UNKNOWN && di + 2 <= r1 as u32 {
                at!(t.allow1, face)
            } else {
                Self::node_mask(t, ((w >> 5) & 0xfff) as usize, ((w >> 17) & 0x7ff) as usize, ((w >> 28) & 0x1ff) as usize, r1, face)
            };
            unsafe { *msk.get_unchecked_mut(i) = mk; }
        }
        for i in 0..n {
            let w = unsafe { *kids.get_unchecked(i) };
            unsafe { *self.path.get_unchecked_mut(d) = (w & 31) as u8; }
            let mk = unsafe { *msk.get_unchecked(i) };
            let di = unsafe { *dist.get_unchecked(i) };
            self.dfs1(((w >> 5) & 0xfff) as usize, ((w >> 17) & 0x7ff) as usize, ((w >> 28) & 0x1ff) as usize, (w >> 37) as usize, r1, mk, di, d + 1);
        }
    }

    fn lower_bound(&self, v: &Variant) -> usize {
        let t = self.t;
        let a = at!(t.p_ts, v.slice * N_TWIST + v.twist);
        let b = at!(t.p_fs, v.slice * N_FLIP + v.flip);
        let c = at!(t.p_tf, v.flip * N_TWIST + v.twist);
        core::cmp::max(a, core::cmp::max(b, c)) as usize
    }

    fn level(&mut self, vi: usize, d1: usize) {
        self.v = vi;
        self.d1 = d1;
        let v = &self.variants[vi];
        let (tw, fl, sl, cpc) = (v.twist, v.flip, v.slice, v.cpc);
        let t = self.t;
        let ht = (at!(t.m_ts, 2 * (sl * N_TWIST + tw)) >> 18) as usize;
        let hf = (at!(t.m_fs, 2 * (sl * N_FLIP + fl)) >> 18) as usize;
        let hx = (at!(t.m_tf, 2 * (fl * N_TWIST + tw)) >> 18) as usize;
        if core::cmp::max(ht, core::cmp::max(hf, hx)) > d1 {
            return;
        }
        let ex = self.exact(tw, fl, sl);
        if if ex == UNKNOWN { d1 as u32 <= EXACT_DEPTH } else { ex > d1 as u32 } {
            return;
        }
        let m0 = Self::node_mask(t, tw, fl, sl, d1, 6);
        self.dfs1(tw, fl, sl, cpc, d1, m0, ex, 0);
    }
}

// ---- exports ---------------------------------------------------------------------------------------------------------

/// The I/O buffer: JS writes inputs here and reads answers back.
#[no_mangle]
pub extern "C" fn io() -> *mut u8 {
    unsafe { core::ptr::addr_of_mut!(IO) as *mut u8 }
}

/// Space for a larger input (the symmetry actions), freed by nothing: it is used once.
#[no_mangle]
pub extern "C" fn alloc(n: usize) -> *mut u8 {
    let mut v = vec![0u8; n];
    let p = v.as_mut_ptr();
    core::mem::forget(v);
    p
}

/// Builds every table. `moves`: 18 x 40 bytes (cp, co, ep, eo). `sym`: 16 x (2187 + 2048 + 495 + 495) u16.
#[no_mangle]
pub extern "C" fn init(moves: *const u8, sym: *const u16) {
    let moves = unsafe { core::slice::from_raw_parts(moves, 18 * 40 + 18) };
    let sym = unsafe { core::slice::from_raw_parts(sym, 16 * (N_TWIST + N_FLIP + 2 * N_SLICE)) };
    let t = build(moves, sym);
    unsafe {
        TABLES = Some(t);
    }
}

/// Solves one cube given as `n` variants in IO: each 32 bytes (twist u16, flip u16, slice u16, cpc u16, ep[12], and
/// the other two frames' coordinates, which this search does not use).
/// Accepts only solutions of at most `start_bound` moves. The search resumes at phase-1 length `start_d1`, variant
/// `start_vi` (pass 1, 0 for a fresh search) and runs until `budget` nodes are spent or every level up to the bound
/// is done. Writes [variant, length, moves...] to IO, the work done at IO[64..72] and where to resume at
/// IO[72] (phase-1 length) and IO[73] (variant), IO[74] = 1 when the search finished (nothing left to look at).
/// Returns the length found (255 when nothing was found).
#[no_mangle]
pub extern "C" fn solve(n: usize, budget: f64, start_bound: usize, max_d1: usize, flags: u32, start_d1: usize, start_vi: usize) -> u32 {
    let t: &Tables = unsafe { (*core::ptr::addr_of!(TABLES)).as_ref().unwrap() };
    let io = unsafe { &mut *core::ptr::addr_of_mut!(IO) };
    let mut variants: Vec<Variant> = Vec::with_capacity(n);
    for i in 0..n {
        let b = &io[i * 32..i * 32 + 32];
        let u = |k: usize| (b[k] as usize) | ((b[k + 1] as usize) << 8);
        let mut ep = [0u8; 12];
        ep.copy_from_slice(&b[8..20]);
        variants.push(Variant { twist: u(0), flip: u(2), slice: u(4), cpc: u(6), ep });
    }
    let mut s = Search {
        t,
        work: 0,
        limit: budget as u64,
        bound: start_bound,
        found: false,
        d1: 0,
        path: [0; 40],
        sol2: [0; 40],
        v: 0,
        variants: &variants,
        best: Vec::new(),
        best_variant: -1,
        flags,
    };
    let lbs: Vec<usize> = variants.iter().map(|v| s.lower_bound(v)).collect();
    let (mut d1, mut vi) = (start_d1.max(1), start_vi);
    let mut finished = false;
    loop {
        if d1 > max_d1 || d1 > s.bound {
            finished = true;
            break;
        }
        if vi >= n {
            d1 += 1;
            vi = 0;
            continue;
        }
        if s.work >= s.limit {
            break;
        }
        if d1 >= lbs[vi] {
            s.level(vi, d1);
            if s.work > s.limit {
                break; // interrupted: this (level, variant) is searched again on resume
            }
        }
        vi += 1;
    }
    let len = if s.best_variant < 0 { 255 } else { s.best.len() as u32 };
    io[0] = if s.best_variant < 0 { 0 } else { s.best_variant as u8 };
    io[1] = len as u8;
    for (i, &m) in s.best.iter().enumerate() {
        io[2 + i] = m;
    }
    let w = s.work.to_le_bytes();
    io[64..72].copy_from_slice(&w);
    io[72] = d1 as u8;
    io[73] = vi as u8;
    io[74] = finished as u8;
    len
}
