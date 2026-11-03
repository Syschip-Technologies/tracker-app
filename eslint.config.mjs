// @ts-check

import { createConfigForNuxt } from '@nuxt/eslint-config/flat'
import iconButtonName from './scripts/eslint/icon-button-name.mjs'
import noArbitraryDesignValues from './scripts/eslint/no-arbitrary-design-values.mjs'

export default createConfigForNuxt(
  {
    // Keep lint focused on correctness and low-churn maintainability.
    // Formatting is handled by editors/formatters, not ESLint rules.
    features: {
      stylistic: false,
      formatters: false,
      tooling: false,
    },
  },
  {
    name: 'local/ignores',
    ignores: [
      // Nuxt outputs / build artifacts
      '.nuxt/**',
      '.output/**',
      'dist/**',
      'android/**/build/**',
      'ios/**/build/**',

      // Worktrees / agent ops
      '_slots/**',
      '_ops/**',
      '--host/**',
      '--port/**',
      '--remote=preview/**',

      // Repo-local caches/state
      '.cache/**',
      '.data/**',
      '.home/**',
      '.xdg-config/**',
      '.pnpm-store/**',
      '.wrangler/**',
      'node_modules/**',
      'LLM/**',
      'design/mockups/**',
      'design/video/**',
    ],
  },
  {
    name: 'local/a11y',
    files: ['**/*.vue'],
    plugins: { local: { rules: { 'icon-button-name': iconButtonName, 'no-arbitrary-design-values': noArbitraryDesignValues } } },
    rules: { 'local/icon-button-name': 'error', 'local/no-arbitrary-design-values': 'warn' },
  },
  {
    name: 'local/overrides',
    rules: {
      // Allow `any` as an escape hatch at boundaries.
      '@typescript-eslint/no-explicit-any': 'off',

      // High-signal, low-friction unused checks.
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  },
)
