// @ts-check
// Regenerates eslint.ratchet.json: the per-file exceptions for code that was over a lint limit
// when the limits arrived. Each listed file keeps the limit it had then (thresholds) or has the
// rule off (type rules); nothing else is relaxed. Run after a file gets better so its limit
// drops; never edit a limit upward by hand.
//   node scripts/lint-ratchet.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';

const OUT = 'eslint.ratchet.json';
/** Rules with a numeric limit: the message's first number is the file's actual value. */
const THRESHOLD = new Set(['complexity', 'max-depth', 'max-lines-per-function', 'max-lines', 'max-params']);

/** @returns {{ filePath: string, messages: { ruleId: string | null, message: string }[] }[]} */
function lintWithoutRatchet() {
  try {
    execFileSync('npx', ['eslint', '.', '-f', 'json', '-o', 'e2e-out/eslint-ratchet.json'], {
      env: { ...process.env, LINT_RATCHET: 'off' }, stdio: 'inherit',
    });
  } catch { /* a lint run with problems exits 1; the report is still written */ }
  return JSON.parse(readFileSync('e2e-out/eslint-ratchet.json', 'utf8'));
}

/** @param {string} message */
const valueIn = message => Number(/\((\d+)\)|of (\d+)\./.exec(message)?.slice(1).find(Boolean));

/** @type {Record<string, Record<string, number | 'off'>>} */
const byFile = {};
for (const f of lintWithoutRatchet()) {
  for (const m of f.messages) {
    if (m.ruleId === null) throw new Error(`${f.filePath}: ${m.message}`);
    const file = relative(process.cwd(), f.filePath);
    const rules = (byFile[file] ??= {});
    if (!THRESHOLD.has(m.ruleId)) { rules[m.ruleId] = 'off'; continue; }
    const prev = rules[m.ruleId];
    rules[m.ruleId] = Math.max(typeof prev === 'number' ? prev : 0, valueIn(m.message));
  }
}
const sorted = Object.fromEntries(Object.keys(byFile).sort().map(k => [k, byFile[k]]));
writeFileSync(OUT, JSON.stringify(sorted, null, 1) + '\n');
console.log(`${OUT}: ${Object.keys(sorted).length} files`);
