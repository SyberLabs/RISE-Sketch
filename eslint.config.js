// @ts-check
// Lint rules that keep code (agent-written or not) small, flat and strictly typed.
// Sources: Böckeler, "Maintainability sensors for coding agents" (martinfowler.com, 2026);
// eslint-config-setup "AI mode"; Cloudzy, "Linting for AI-generated code" (2026).
// Never raise a threshold to pass: refactor. Files that were over a limit when these rules
// arrived are listed in eslint.ratchet.json with their limits at the time; a limit there may only
// go down (regenerate it with `node scripts/lint-ratchet.mjs` after a file gets better).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import { readFileSync } from 'node:fs';

/** @type {Record<string, Record<string, number | 'off'>>} */
const legacy = process.env.LINT_RATCHET === 'off' ? {} : JSON.parse(readFileSync(new URL('./eslint.ratchet.json', import.meta.url), 'utf8'));

/**
 * @param {string} rule
 * @param {number | 'off'} limit
 * @returns {import('eslint').Linter.RuleEntry}
 */
function legacyRule(rule, limit) {
  if (limit === 'off') return 'off';
  if (rule === 'max-lines-per-function' || rule === 'max-lines') return ['error', { max: limit, skipBlankLines: true, skipComments: true }];
  return ['error', limit];
}
/** One override per legacy file: its limits as they were, never looser. */
const ratchet = Object.entries(legacy).map(([file, rules]) => ({
  files: [file],
  rules: Object.fromEntries(Object.entries(rules).map(([rule, limit]) => [rule, legacyRule(rule, limit)])),
}));

/** Size and shape limits for all code. @type {import('eslint').Linter.RulesRecord} */
const shape = {
  complexity: ['error', 8],
  'max-depth': ['error', 3],
  'max-lines-per-function': ['error', { max: 50, skipBlankLines: true, skipComments: true }],
  'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
  'max-params': ['error', 3],
  'no-nested-ternary': 'error',
  'no-else-return': 'error',
  'prefer-const': 'error',
  'no-param-reassign': 'error',
};

/** Type rules for TypeScript (type-aware). @type {import('eslint').Linter.RulesRecord} */
const types = {
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/no-non-null-assertion': 'error',
  '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
  '@typescript-eslint/explicit-module-boundary-types': 'error',
  '@typescript-eslint/no-unnecessary-condition': 'error',
  '@typescript-eslint/strict-boolean-expressions': 'error',
  '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
};

export default tseslint.config(
  { ignores: ['node_modules/', 'dist/', 'dist-single/', 'dist-debug/', 'e2e-out/'] },
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      parserOptions: { project: ['./tsconfig.test.json', './tsconfig.json'], tsconfigRootDir: import.meta.dirname },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: { ...shape, ...types },
  },
  {
    files: ['**/*.mjs', '**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: shape,
  },
  // Tests may relax size limits only, never types.
  {
    files: ['tests/**/*.ts'],
    rules: { 'max-lines-per-function': 'off', 'max-lines': 'off', 'max-params': 'off' },
  },
  ...ratchet,
);
