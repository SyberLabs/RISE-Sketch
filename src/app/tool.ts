/**
 * Tool state (DESIGN §2.5, §3.4): the nib, its size, the ink, the Form and its base depth.
 * Pure data with helpers; persisted in prefs (`rise:tool`) and never in history.
 *
 * First-run defaults (DESIGN §1.4): Night, Brush, Moss, Sprout at base 2.
 */
import type { ColorStyle, FormId, InkId, LCh, NibId, SymmetryTool, ToolState } from '../core/types';
import { INK_ORDER, P0_FORMS, P0_NIBS } from '../core/types';
import { NIBS } from '../ink/nibs';
import { FORMS } from '../ink/operators/registry';
import { prefs } from '../persist/prefs';
import { clampFolds, SYM_DEFAULT_FOLDS } from '../core/folds';

const TOOL_KEY = 'tool';

/** Fresh tool state (first run). */
export function defaultTool(): ToolState {
  return {
    nib: 'brush', lastNib: 'brush',
    sizes: { pen: NIBS.pen.S, brush: NIBS.brush.S, chisel: NIBS.chisel.S, charcoal: NIBS.charcoal.S },
    ink: 'moss', custom: null, recents: [],
    form: 'sprout',
    base: {
      line: FORMS.line.baseDefault, echo: FORMS.echo.baseDefault, sprout: FORMS.sprout.baseDefault, drift: FORMS.drift.baseDefault, ripple: FORMS.ripple.baseDefault,
      craze: FORMS.craze.baseDefault, plume: FORMS.plume.baseDefault, caustic: FORMS.caustic.baseDefault, burin: FORMS.burin.baseDefault, plait: FORMS.plait.baseDefault, orbit: FORMS.orbit.baseDefault,
    },
    mode: 'draw',
    sym: { on: false, folds: SYM_DEFAULT_FOLDS, cx: 0, cy: 0 },
  };
}

/** Clamp a size into its nib's range (NaN: the nib's default). */
export function clampSize(nib: NibId, s: number): number {
  const d = NIBS[nib];
  if (!(s === s)) return d.S;
  return s < d.min ? d.min : s > d.max ? d.max : s;
}

/** Quantise a base depth to quarter levels inside the Form's range. */
export function clampBase(form: FormId, b: number): number {
  const q = Math.round((b === b ? b : FORMS[form].baseDefault) * 4) / 4;
  const max = FORMS[form].dMax;
  return q < 0 ? 0 : q > max ? max : q;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
/** `v` when it is one of `list`, else null. */
const oneOf = <T>(list: readonly T[], v: unknown): T | null => list.find(x => x === v) ?? null;
const isLch = (v: unknown): v is LCh =>
  Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number' && Number.isFinite(x));
type Custom = NonNullable<ColorStyle['lch']>;
const isCustom = (v: unknown): v is Custom => isRecord(v) && isLch(v.night) && isLch(v.paper);
const ANY_INK: readonly InkId[] = [...INK_ORDER, 'custom'];

/** A custom ink needs its LCh pair; a palette ink carries none or a valid one (undefined: invalid). */
function lchOf(ink: InkId, v: unknown): Custom | null | undefined {
  if (v === null || v === undefined) return ink === 'custom' ? undefined : null;
  return isCustom(v) ? v : undefined;
}

function validColor(v: unknown): ColorStyle | null {
  if (!isRecord(v)) return null;
  const ink = oneOf(ANY_INK, v.ink);
  if (ink === null) return null;
  const lch = lchOf(ink, v.lch);
  if (lch === undefined) return null;
  return { ink, k: Number(v.k) || 0, dh: Number(v.dh) || 0, dL: Number(v.dL) || 0, lch };
}

/** Copy the finite numbers of `src` into `dst` (its own keys only), clamped. */
function readNumbers<K extends string>(dst: Record<K, number>, src: unknown, clamp: (k: K, v: number) => number): void {
  if (!isRecord(src)) return;
  for (const k in dst) {
    const n = Number(src[k]);
    if (Number.isFinite(n)) dst[k] = clamp(k, n);
  }
}

function readSymmetry(v: unknown, fallback: SymmetryTool): SymmetryTool {
  if (!isRecord(v)) return fallback;
  const cx = Number(v.cx), cy = Number(v.cy);
  const ok = Number.isFinite(cx) && Number.isFinite(cy);
  return { on: v.on === true && ok, folds: clampFolds(v.folds), cx: ok ? cx : 0, cy: ok ? cy : 0 };
}

/** The persisted tool state (validated field by field; anything odd falls back to the default). */
export function loadTool(): ToolState {
  const t = defaultTool();
  const v = prefs.get<unknown>(TOOL_KEY, null);
  if (!isRecord(v)) return t;
  t.nib = oneOf(P0_NIBS, v.nib) ?? t.nib;
  t.lastNib = oneOf(P0_NIBS, v.lastNib) ?? t.nib;
  readNumbers(t.sizes, v.sizes, clampSize);
  const ink = oneOf(INK_ORDER, v.ink);
  if (ink) t.ink = ink;
  else if (v.ink === 'custom' && isCustom(v.custom)) { t.ink = 'custom'; t.custom = v.custom; }
  if (Array.isArray(v.recents)) t.recents = v.recents.map(validColor).filter(c => c !== null).slice(0, 2);
  t.form = oneOf(P0_FORMS, v.form) ?? t.form;
  readNumbers(t.base, v.base, clampBase);
  t.sym = readSymmetry(v.sym, t.sym);
  return t;
}

/** Persist the tool (mode is session-only: a reload always starts drawing). */
export function saveTool(t: ToolState): void {
  prefs.set(TOOL_KEY, {
    nib: t.nib, lastNib: t.lastNib, sizes: t.sizes, ink: t.ink, custom: t.custom,
    recents: t.recents, form: t.form, base: t.base, sym: t.sym,
  });
}

/** The colour style the tool would draw with (variant fields neutral). */
export function toolColor(t: ToolState): ColorStyle {
  return { ink: t.ink, k: 0, dh: 0, dL: 0, lch: t.ink === 'custom' ? t.custom : null };
}

/** Next / previous P0 nib (never cycles into Erase). */
export function cycleNib(n: NibId, dir: 1 | -1): NibId {
  const i = P0_NIBS.indexOf(n);
  const k = ((i < 0 ? 0 : i) + dir + P0_NIBS.length) % P0_NIBS.length;
  return P0_NIBS[k];
}

/** Next / previous stock ink (a custom ink steps from Graphite's end). */
export function cycleInk(ink: InkId, dir: 1 | -1): InkId {
  const i = INK_ORDER.indexOf(ink);
  const k = i < 0 ? (dir > 0 ? 0 : INK_ORDER.length - 1) : (i + dir + INK_ORDER.length) % INK_ORDER.length;
  return INK_ORDER[k];
}

/** Two custom colours are the same ink. */
export function sameCustom(a: ColorStyle['lch'], b: ColorStyle['lch']): boolean {
  if (!a || !b) return a === b;
  for (const g of ['night', 'paper'] as const) for (let i = 0; i < 3; i++) if (Math.abs(a[g][i] - b[g][i]) > 1e-6) return false;
  return true;
}
