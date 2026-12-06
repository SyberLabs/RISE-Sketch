/**
 * Keyboard map (DESIGN §5 "Keyboard"). Bindings use `e.code`, so they follow the
 * physical key on every layout; `?` is the one exception and matches `e.key`.
 * Mod = ⌘ on macOS and Ctrl elsewhere. Space (pan) is not a KeyAction: index.ts
 * tracks it as a held modifier.
 *
 * Decisions:
 *  - Single-key shortcuts require no Ctrl, ⌘ or Alt, so OS / browser chords and
 *    AltGr characters (Ctrl+Alt on Windows) never trigger them.
 *  - Mod chords require no Alt for the same reason (AltGr+E is "€" on many layouts).
 *  - Shift is ignored where it cannot mean anything else: `[ ] - =` (so `+` deepens
 *    too), Delete/Backspace, Escape. Numpad +/− also set depth.
 *  - `?` is accepted with AltGr (layouts that need it) but not with Mod alone.
 *  - Digit1–Digit9 and Digit0 pick the first ten Forms in sheet order (P0_FORMS; Ripple has no key); Shift+Digit0 is 100 %.
 *  - P1 bindings (Mod+D, Mod+Shift+E, M, arrows) return null.
 *  - Shift+P records the Share timelapse (P replays; the timelapse is the replay as a video).
 *    Not Mod+Shift+E: that is the P1 SVG export, and Ctrl+Shift+E opens Firefox's network panel.
 */
import type { KeyAction } from './types';

export interface KeyLike {
  code: string;
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

// Shared immutable results: mapping a key allocates nothing.
const act = <T extends KeyAction>(a: T): Readonly<T> => Object.freeze(a);
const A = {
  form: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(index => act({ k: 'form', index })),
  nibNext: act({ k: 'nib', dir: 1 }),
  nibPrev: act({ k: 'nib', dir: -1 }),
  inkNext: act({ k: 'ink', dir: 1 }),
  inkPrev: act({ k: 'ink', dir: -1 }),
  smaller: act({ k: 'size', factor: 0.8 }),
  larger: act({ k: 'size', factor: 1.25 }),
  shallower: act({ k: 'depth', delta: -0.5 }),
  deeper: act({ k: 'depth', delta: 0.5 }),
  symmetry: act({ k: 'symmetry', step: false }),
  folds: act({ k: 'symmetry', step: true }),
  undo: act({ k: 'undo' }),
  redo: act({ k: 'redo' }),
  del: act({ k: 'delete' }),
  help: act({ k: 'help' }),
};
/** The actions that carry nothing but their kind. */
type BareKind = Exclude<KeyAction['k'], 'form' | 'nib' | 'ink' | 'size' | 'depth' | 'symmetry'>;
const simple = (k: BareKind): KeyAction => act({ k });

/** What a key does without Shift and with Shift (null: nothing). */
type Pair = readonly [plain: KeyAction | null, shifted: KeyAction | null];
type KeyTable = Readonly<Partial<Record<string, Pair>>>;
/** A key Shift cannot change. */
const same = (a: KeyAction): Pair => [a, a];
/** A key that does nothing with Shift. */
const only = (a: KeyAction): Pair => [a, null];

/** Single keys (no Ctrl, ⌘ or Alt). Digit1–Digit0 pick the first ten Forms. */
const PLAIN: KeyTable = {
  Digit1: [A.form[0], simple('fit')],
  Digit2: only(A.form[1]), Digit3: only(A.form[2]), Digit4: only(A.form[3]), Digit5: only(A.form[4]),
  Digit6: only(A.form[5]), Digit7: only(A.form[6]), Digit8: only(A.form[7]), Digit9: only(A.form[8]),
  Digit0: [A.form[9], simple('resetView')],
  KeyB: [A.nibNext, A.nibPrev],
  KeyC: [A.inkNext, A.inkPrev],
  KeyG: only(simple('ground')),
  KeyE: only(simple('erase')),
  KeyR: only(simple('reseed')),
  KeyP: [simple('replay'), simple('timelapse')],
  KeyM: [A.symmetry, A.folds],
  BracketLeft: same(A.smaller), BracketRight: same(A.larger),
  Minus: same(A.shallower), NumpadSubtract: same(A.shallower),
  Equal: same(A.deeper), NumpadAdd: same(A.deeper),
  Delete: same(A.del), Backspace: same(A.del),
  Escape: same(simple('escape')),
  F1: same(A.help),
};

/** Mod chords (no Alt). */
const MOD: KeyTable = {
  KeyZ: [A.undo, A.redo],
  KeyA: only(simple('selectAll')),
  KeyS: only(simple('save')),
  KeyO: only(simple('open')),
  KeyE: only(simple('export')),
};

const pick = (table: KeyTable, e: KeyLike): KeyAction | null => table[e.code]?.[e.shiftKey ? 1 : 0] ?? null;

/** `?` opens help, also with AltGr (Ctrl+Alt), but not with ⌘ or Ctrl alone. */
const isHelpKey = (e: KeyLike): boolean => e.key === '?' && !e.metaKey && !(e.ctrlKey && !e.altKey);

/** Ctrl+Y redoes on every platform (on macOS Ctrl is not Mod). */
const isCtrlY = (e: KeyLike): boolean => e.code === 'KeyY' && e.ctrlKey && !e.altKey && !e.shiftKey;

/** Map a keydown to an action, or null when Rise does not handle it. */
export function keyAction(e: KeyLike, isMac: boolean): KeyAction | null {
  if (isHelpKey(e)) return A.help;
  if (isCtrlY(e)) return A.redo;
  const mod = isMac ? e.metaKey : e.ctrlKey;
  if (mod) return e.altKey ? null : pick(MOD, e);
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  return pick(PLAIN, e);
}

/** Whether an action may auto-repeat while its key is held (steps and undo do; toggles and commands do not). */
export function repeatable(a: KeyAction): boolean {
  return a.k === 'size' || a.k === 'depth' || a.k === 'nib' || a.k === 'ink' || a.k === 'undo' || a.k === 'redo';
}

/**
 * Whether a keydown is a chord (Ctrl or ⌘ held, no Alt): chords stay live while single
 * keys are blocked, except in text fields. Ctrl+Alt is AltGr on Windows, which types
 * characters (the AltGr `?` help key), so it is not a chord.
 */
export function isChord(e: KeyLike): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey;
}
