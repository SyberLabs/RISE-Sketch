/**
 * Fixtures for the ink-forms tests: recipes per Form built from the ink-instrument's
 * synthetic hand, a draft feeder with pools / closure, and Cooked invariants.
 */
import type { Cooked, DraftStroke, FormId, NibId, Device, StrokeRecipe } from '../src/core/types';
import { PL, S } from '../src/core/types';
import { fnv1a } from '../src/core/det';
import { clamp01 } from '../src/core/num';
import { Hand, recipe, scribble, mulberry32 } from './ink-instrument.fixtures';
import { cook, createIncrementalCook } from '../src/ink/cook';
import type { FormOps } from '../src/ink/operators/types';

export { Hand, scribble, mulberry32 };

interface FormOpts {
  /** Operator version (default 1: the frozen v1 fixtures). */
  v?: number;
  form: FormId; base?: number; nib?: NibId; size?: number; device?: Device; z?: number;
  closed?: boolean; radial?: boolean; pools?: number[]; seed?: number; s0?: number; cut?: number; resume?: Float32Array | null;
}

/** A committed recipe over rows with the given Form, base depth and pools ([s, a, s, a, …]). */
export function formRecipe(rows: Float32Array, o: FormOpts): StrokeRecipe {
  const r = recipe(rows, {
    device: o.device ?? 'pen', nib: o.nib ?? 'brush', size: o.size ?? 9, z: o.z ?? 1, closed: o.closed ?? false,
    seed: o.seed ?? 7, s0: o.s0, cut: o.cut, resume: o.resume ?? null,
  });
  const pl = o.pools ?? [];
  const pools = new Float32Array((pl.length / 2) * PL.STRIDE);
  for (let i = 0; i < pl.length / 2; i++) {
    pools[i * PL.STRIDE + PL.S] = pl[2 * i]; pools[i * PL.STRIDE + PL.A] = pl[2 * i + 1];
    pools[i * PL.STRIDE + PL.T0] = 0; pools[i * PL.STRIDE + PL.T1] = 0;
  }
  return { ...r, form: { form: o.form, v: o.v ?? 1, base: o.base ?? (o.form === 'line' ? 0 : 2) }, pools, radial: o.radial ?? false };
}

/** The operator tests' shared gestures: a closed loop, three held corners, a held tap. */
export const loop = (seed = 7): Hand => {
  const h = new Hand(170, 90, { jitter: 0.15, seed, p: 0.6 });
  h.arc(110, 90, 60, 0, 2 * Math.PI * 1.01, 0.8);
  return h;
};
export const corners = (seed = 9): Hand => {
  const h = new Hand(10, 140, { jitter: 0.2, seed, p: 0.55 });
  h.moveTo(60, 20, 0.5).moveTo(61, 21, 0.05).hold(70).moveTo(130, 150, 0.6).moveTo(131, 149, 0.05).hold(70);
  h.moveTo(200, 20, 0.6).moveTo(201, 21, 0.05).hold(70).moveTo(280, 140, 0.9, 0.3);
  return h;
};
export const tap = (hold = 60, seed = 13, p = 0.65): Hand => {
  const h = new Hand(0, 0, { jitter: 0.05, seed, p });
  h.hold(hold);
  return h;
};

/** A signature: an arc, a fast run and a flick. */
export const sig = (seed = 3): Hand => {
  const h = new Hand(0, 60, { jitter: 0.25, seed, p: 0.3 });
  h.moveTo(40, 20, 0.5, 0.7).arc(80, 40, 45, Math.PI, 2.1 * Math.PI, 0.9).moveTo(150, 110, 1.3, 0.55).moveTo(300, 40, 2.3, 0.25);
  return h;
};
/** A jitter-free straight run along y = 100. */
export const straight = (speed: number, o: { p?: number; alt?: number; az?: number; c?: number; cs?: number; seed?: number; len?: number } = {}): Hand => {
  const h = new Hand(0, 100, { jitter: 0, seed: o.seed ?? 1, p: o.p ?? 0.5, alt: o.alt, az: o.az, c: o.c, cs: o.cs });
  h.moveTo(o.len ?? 400, 100, speed);
  return h;
};
/** A gentle wave (the v2 operator tests). */
export const wave = (seed = 5, p = 0.6): Hand => {
  const h = new Hand(0, 60, { jitter: 0.2, seed, p });
  h.moveTo(150, 30, 0.5, 0.8).moveTo(300, 70, 0.5, 0.6).moveTo(420, 40, 0.6, 0.5);
  return h;
};
/** A tight curve. */
export const curl = (seed = 7): Hand => {
  const h = new Hand(0, 0, { jitter: 0.15, seed, p: 0.7 });
  h.arc(60, 0, 60, Math.PI, 2.6 * Math.PI, 0.6);
  return h;
};

/** Every poly as per-point arrays (the v2 operator tests). */
export interface Ribbon { gen: number; tone: number; unit: number; born: number; x: number[]; y: number[]; w: number[]; a: number[] }
export function ribbons(c: Cooked): Ribbon[] {
  const out: Ribbon[] = [];
  for (let i = 0; i < c.nPolys; i++) {
    const p: Ribbon = { gen: c.gen[i], tone: c.tone[i], unit: c.unit[i], born: c.born[i], x: [], y: [], w: [], a: [] };
    for (let k = 0; k < c.count[i]; k++) {
      const j = c.start[i] + k;
      p.x.push(c.pts[4 * j]); p.y.push(c.pts[4 * j + 1]); p.w.push(c.pts[4 * j + 2]); p.a.push(c.pts[4 * j + 3]);
    }
    out.push(p);
  }
  return out;
}

/** Signed clearance of (x, y) from a ribbon: distance to its centreline minus its half width there. */
export function ribbonClear(r: Ribbon, x: number, y: number): number {
  let best = Infinity;
  const n = r.x.length;
  if (n === 1) return Math.hypot(r.x[0] - x, r.y[0] - y) - r.w[0] / 2;
  for (let k = 0; k + 1 < n; k++) {
    const ax = r.x[k], ay = r.y[k], dx = r.x[k + 1] - ax, dy = r.y[k + 1] - ay, L2 = dx * dx + dy * dy;
    const t = clamp01(L2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0);
    const d = Math.hypot(ax + dx * t - x, ay + dy * t - y) - (r.w[k] + (r.w[k + 1] - r.w[k]) * t) / 2;
    if (d < best) best = d;
  }
  return best;
}

/** A long, varied pen stroke: speed changes, corners, a hold, curves, a fast flick. */
export function longStroke(seed = 3, hz = 240): Hand {
  const h = new Hand(20, 40, { jitter: 0.2, seed, hz, p: 0.35 });
  h.moveTo(120, 60, 0.6, 0.8).moveTo(220, 30, 1.4, 0.6);
  h.arc(260, 90, 60, -Math.PI / 2, Math.PI / 2, 0.9);
  h.moveTo(150, 160, 0.25, 0.9).hold(80);
  h.moveTo(150, 260, 0.2, 0.5);
  h.arc(220, 260, 70, Math.PI, 2.2 * Math.PI, 1.2);
  h.moveTo(420, 300, 2.2, 0.2);
  return h;
}

/** A closed loop (circle of radius R) with an overshoot back onto the start. */
export function loopStroke(R = 70, seed = 5): Hand {
  const h = new Hand(100 + R, 100, { jitter: 0.15, seed, p: 0.55 });
  h.arc(100, 100, R, 0, 2 * Math.PI * 1.02, 0.8);
  return h;
}

/** A tap (radial seed) or a bloom (hold at pen-down). */
export function tapStroke(holdMs = 60, seed = 9): Hand {
  const h = new Hand(50, 50, { jitter: 0.05, seed, p: 0.6 });
  h.hold(holdMs);
  h.moveTo(51, 50.5, 0.05);
  return h;
}

/**
 * A draft that reveals a recipe's rows `feed(k)` at a time and lets a test edit its pools
 * (rows of [s, a]) and closure, the way app/draft.ts and rise.ts would.
 */
export class Feeder {
  readonly d: DraftStroke;
  readonly total: number;
  private buf: { data: Float32Array; n: number };
  private pl: { data: Float32Array; n: number };
  constructor(readonly r: StrokeRecipe, startPools: number[] = []) {
    this.total = Math.floor(r.samples.length / S.STRIDE);
    this.buf = { data: new Float32Array(16 * S.STRIDE), n: 0 };
    this.pl = { data: new Float32Array(4 * PL.STRIDE), n: 0 };
    this.d = {
      origin: r.origin, z: r.z, rot: r.rot, seed: r.seed, device: r.device, calib: r.calib,
      stroke: r.stroke, color: r.color, form: r.form, s0: r.s0, cut: r.cut, resume: r.resume,
      samples: this.buf, pools: this.pl, closing: false,
    };
    this.setPools(startPools);
  }
  get fed(): number { return this.buf.n; }
  feed(k: number): number {
    const b = this.buf, n = Math.min(this.total, b.n + k);
    if (n * S.STRIDE > b.data.length) {
      let c = b.data.length;
      while (c < n * S.STRIDE) c *= 2;
      const g = new Float32Array(c); g.set(b.data); b.data = g;
    }
    b.data.set(this.r.samples.subarray(b.n * S.STRIDE, n * S.STRIDE), b.n * S.STRIDE);
    b.n = n;
    return n;
  }
  /** Replace the pool rows ([s, a, s, a, …]). */
  setPools(rows: number[]): void {
    const n = rows.length / 2, p = this.pl;
    if (n * PL.STRIDE > p.data.length) p.data = new Float32Array(Math.max(n * PL.STRIDE, 2 * p.data.length));
    for (let i = 0; i < n; i++) {
      p.data[i * PL.STRIDE + PL.S] = rows[2 * i]; p.data[i * PL.STRIDE + PL.A] = rows[2 * i + 1];
      p.data[i * PL.STRIDE + PL.T0] = 0; p.data[i * PL.STRIDE + PL.T1] = 0;
    }
    p.n = n;
  }
  /** The committed recipe as app/draft.ts would freeze it (rows, pools, closure). */
  freeze(closed: boolean): StrokeRecipe {
    const pools = this.pl.data.slice(0, this.pl.n * PL.STRIDE);
    return { ...this.r, samples: this.buf.data.slice(0, this.buf.n * S.STRIDE), pools, closed };
  }
}

/** Golden hash of every Cooked array (and the scalar fields). */
export function cookedHash(c: Cooked): number {
  const sc = new Float64Array([c.nPolys, c.nPts, c.inkBox.x0, c.inkBox.y0, c.inkBox.x1, c.inkBox.y1,
    c.hitBox.x0, c.hitBox.y0, c.hitBox.x1, c.hitBox.y1, c.ceilingMax, c.coverage, c.bytes]);
  const arrs: ArrayBufferView[] = [c.pts, c.start, c.count, c.kind, c.gen, c.tone, c.alpha, c.born, c.unit, c.box, c.genStart, sc];
  if (c.ang) arrs.push(c.ang);
  return fnv1a(arrs);
}

/** Bitwise equality of two Cooked (first difference as a message, or null). */
export function cookedDiff(a: Cooked, b: Cooked): string | null {
  if (a.nPolys !== b.nPolys) return `nPolys ${a.nPolys} vs ${b.nPolys}`;
  if (a.nPts !== b.nPts) return `nPts ${a.nPts} vs ${b.nPts}`;
  const fields = ['pts', 'start', 'count', 'kind', 'gen', 'tone', 'alpha', 'born', 'unit', 'box', 'genStart'] as const;
  for (const f of fields) {
    const x = a[f], y = b[f];
    if (x.length !== y.length) return `${f}.length ${x.length} vs ${y.length}`;
    const ux = new Uint8Array(x.buffer, x.byteOffset, x.byteLength), uy = new Uint8Array(y.buffer, y.byteOffset, y.byteLength);
    for (let i = 0; i < ux.length; i++) if (ux[i] !== uy[i]) {
      const el = Math.floor(i / (x.byteLength / x.length));
      return `${f}[${el}] ${x[el]} vs ${y[el]}`;
    }
  }
  if (!!a.ang !== !!b.ang) return 'ang presence';
  if (a.ang && b.ang) for (let i = 0; i < a.ang.length; i++) if (!Object.is(a.ang[i], b.ang[i])) return `ang[${i}]`;
  for (const k of ['x0', 'y0', 'x1', 'y1'] as const) {
    if (!Object.is(a.inkBox[k], b.inkBox[k])) return `inkBox.${k}`;
    if (!Object.is(a.hitBox[k], b.hitBox[k])) return `hitBox.${k}`;
  }
  if (!Object.is(a.ceilingMax, b.ceilingMax)) return `ceilingMax ${a.ceilingMax} vs ${b.ceilingMax}`;
  if (!Object.is(a.coverage, b.coverage)) return 'coverage';
  if (a.bytes !== b.bytes) return 'bytes';
  return null;
}

/** Structural invariants every Cooked must satisfy; returns the problems found. */
export function cookedProblems(c: Cooked): string[] {
  const out: string[] = [];
  if (c.pts.length !== 4 * c.nPts) out.push('pts length');
  for (let i = 0; i < c.pts.length; i++) if (!Number.isFinite(c.pts[i])) { out.push(`NaN pts[${i}]`); break; }
  for (let i = 0; i < c.box.length; i++) if (!Number.isFinite(c.box[i])) { out.push(`NaN box[${i}]`); break; }
  let prevGen = 0, covered = 0;
  for (let i = 0; i < c.nPolys; i++) {
    if (c.gen[i] < prevGen) { out.push(`gen not sorted at ${i}`); break; }
    prevGen = c.gen[i];
    if (c.start[i] !== covered) { out.push(`start gap at ${i}`); break; }
    covered += c.count[i];
    if (c.count[i] < (c.kind[i] === 2 ? 1 : 2)) out.push(`short poly ${i}`);
    if (!(c.alpha[i] > 0 && c.alpha[i] <= 1)) out.push(`alpha ${c.alpha[i]} at ${i}`);
    if (c.tone[i] > 29) out.push(`tone ${c.tone[i]}`);
    for (let k = 0; k < c.count[i]; k++) {
      const j = c.start[i] + k, x = c.pts[4 * j], y = c.pts[4 * j + 1], h = 0.5 * c.pts[4 * j + 2];
      // per-poly boxes (relative to the origin) contain every point and its half width exactly
      if (x - h < c.box[4 * i] || x + h > c.box[4 * i + 2] || y - h < c.box[4 * i + 1] || y + h > c.box[4 * i + 3]) {
        out.push(`point outside poly box at ${i}`); break;
      }
      if (k > 0 && c.pts[4 * j + 3] < c.pts[4 * j - 1] - 1e-6) { out.push(`arc decreasing at ${i}`); break; }
    }
    if (out.length > 8) break;
  }
  if (covered !== c.nPts) out.push('counts do not cover pts');
  const gs = c.genStart;
  if (gs[gs.length - 1] !== c.nPolys) out.push('genStart end');
  for (let g = 1; g < gs.length; g++) if (gs[g] < gs[g - 1]) out.push('genStart order');
  for (let g = 0; g + 1 < gs.length; g++) for (let i = gs[g]; i < gs[g + 1]; i++) if (c.gen[i] !== g) { out.push(`genStart mismatch at ${i}`); break; }
  return out;
}

/** Whether every point of c lies in its absolute inkBox (origin added in Float64). */
export function inkBoxContains(c: Cooked, origin: readonly [number, number]): boolean {
  for (let j = 0; j < c.nPts; j++) {
    const x = origin[0] + c.pts[4 * j], y = origin[1] + c.pts[4 * j + 1];
    if (x < c.inkBox.x0 - 1e-6 || x > c.inkBox.x1 + 1e-6 || y < c.inkBox.y0 - 1e-6 || y > c.inkBox.y1 + 1e-6) return false;
  }
  return true;
}

// ================================================================ per-Form drivers (ported from the forms lab harness)

/** Options of a test stroke for a Form's operator (the lab harness's stroke options). */
interface OpsStrokeOpts {
  base?: number; nib?: NibId; size?: number; device?: Device; z?: number;
  closed?: boolean; radial?: boolean; pools?: number[]; seed?: number; noP?: boolean;
  origin?: readonly [number, number];
}

/**
 * A committed recipe over a Hand gesture, drawn with a shipped Form's operator (its id and
 * version). Defaults match the forms lab: base = the operator's baseDefault, seed 11.
 */
function opsRecipe(ops: FormOps, h: Hand, o: OpsStrokeOpts = {}): StrokeRecipe {
  const rows = h.rows(o.z ?? 1, !!o.noP);
  const base = o.base ?? ops.baseDefault;
  const r0 = formRecipe(rows, {
    form: ops.id, base, nib: o.nib, size: o.size, device: o.device, z: o.z,
    closed: o.closed, radial: o.radial, pools: o.pools, seed: o.seed ?? 11,
  });
  return { ...r0, form: { form: ops.id, v: ops.v, base }, origin: o.origin ?? r0.origin };
}

/** One-shot cook of a test stroke (≡ incremental finish, by construction). */
export function opsCook(ops: FormOps, h: Hand, o: OpsStrokeOpts = {}): { r: StrokeRecipe; c: Cooked } {
  const r = opsRecipe(ops, h, o);
  return { r, c: cook(r) };
}

interface OpsLiveStage { r: StrokeRecipe; c: Cooked; ghost: Cooked | null; fraction: number }

/** Live views of a stroke at several fractions of its rows (optionally a pool near the tip at the last one). */
export function opsLive(ops: FormOps, h: Hand, fractions: number[], o: OpsStrokeOpts & { poolAtTip?: number } = {}): OpsLiveStage[] {
  const r = opsRecipe(ops, h, o);
  return fractions.map((fr, i) => {
    const fd = new Feeder(r);
    const ic = createIncrementalCook(fd.d);
    const stop = Math.floor(fd.total * fr);
    while (fd.fed < stop) { const n0 = fd.fed; fd.feed(4); ic.append(fd.fed - n0); }
    if (o.poolAtTip && i === fractions.length - 1) { fd.setPools([ic.spine().L - 4, o.poolAtTip]); ic.regrow(0, 1e9); }
    const v = ic.view();
    return { r, c: v.geom, ghost: v.ghost, fraction: fr };
  });
}

/**
 * Incremental cooking under any append chunking, hold schedule and closure flicker must finish
 * bit-identical to the one-shot cook. Null when it holds, else the first difference.
 */
export function opsIncremental(ops: FormOps, h: Hand, o: OpsStrokeOpts & { chunks?: number[]; holds?: number[][]; flickerClosure?: boolean } = {}): string | null {
  const r = opsRecipe(ops, h, o);
  const chunks = o.chunks ?? [1, 3, 7, 25, 64, 500];
  for (const k of chunks) {
    const fd = new Feeder(r);
    const ic = createIncrementalCook(fd.d);
    let step = 0;
    while (fd.fed < fd.total) {
      const n0 = fd.fed; fd.feed(k); ic.append(fd.fed - n0);
      step++;
      if (o.holds && step % 3 === 0) {
        const L = ic.spine().L;
        const hold = o.holds[step % o.holds.length];
        if (hold) { fd.setPools([Math.max(0, L - hold[0]), hold[1]]); ic.regrow(0, 1e9); }
      }
      if (o.flickerClosure && step % 5 === 0) ic.setClosing(step % 10 === 0);
    }
    if (o.pools) { fd.setPools(o.pools); ic.regrow(0, 1e9); }
    ic.setClosing(!!o.closed);
    const frozen = fd.freeze(!!o.closed);
    const inc = ic.finish(frozen);
    const full = cook(frozen);
    const d = cookedDiff(inc, full);
    if (d) return `chunk ${k}: ${d}`;
  }
  return null;
}
