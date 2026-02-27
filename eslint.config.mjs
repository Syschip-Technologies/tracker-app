// @ts-check
import { createConfigForNuxt } from '@nuxt/eslint-config/flat'

export default createConfigForNuxt(
  {
    // "Production-grade, minimal scaffolding" defaults:
    // - correctness > style
    // - no auto-formatting via ESLint (use your editor/formatter if desired)
    features: {
      stylistic: false,
      formatters: false,
      tooling: false,
    },
  },
  {
    name: 'local/ignores',
    ignores: [
      // Generated output / caches
      '.nuxt/**',
      '.output/**',
      'dist/**',

      // Worktree/agent artifacts
      '_slots/**',
      'LLM/**',
    ],
  },
  {
    name: 'local/overrides',
    rules: {
      // This repo currently uses `any` in many places; the strict rule creates massive churn
      // and doesn't improve safety on its own. Keep lint focused on actionable issues.
      '@typescript-eslint/no-explicit-any': 'off',

      // Keep unused checks high-signal but low-friction.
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
