import { merqoAdminAccess, merqoEslintPreset, merqoNoLocalCopies } from '@merqo/ui/eslint';
import coreWebVitals from 'eslint-config-next/core-web-vitals';
import typescript from 'eslint-config-next/typescript';
import { default as sonarjs, default as tcSonarjs } from 'eslint-plugin-sonarjs';

const tsPlugin = typescript.find((c) => c.plugins?.['@typescript-eslint']).plugins[
  '@typescript-eslint'
];

const config = [
  ...coreWebVitals,
  ...typescript,
  sonarjs.configs.recommended,
  {
    rules: {
      // Honour the `_`-prefix convention for intentionally-unused args/vars.
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  ...merqoEslintPreset({ sonarjsPlugin: sonarjs.configs.recommended.plugins.sonarjs, tsPlugin }),
  // The allow list covers files that import the kit wrappers (supabase, legal-gate, rate-limit, dashboard-tour).
  ...merqoNoLocalCopies({
    allow: [
      'supabase-client',
      'supabase-server',
      'supabase-middleware',
      'legal-gate',
      'rate-limit',
      'dashboard-tour',
    ],
  }),
  // Every /admin page, layout and server action checks access before anything else.
  ...merqoAdminAccess(),
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'next-env.d.ts',
      '.claude/**',
      'coverage/**',
      '.stryker-tmp/**',
      'reports/**',
      'test-results/**',
      'playwright-report/**',
      'supabase/**',
      '.worktrees/**',
    ],
  },
  {
    // The service client bypasses RLS: keep it in lib helpers and bearer-gated
    // route handlers. A Server Action that needs it states why on the import.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/lib/**', 'src/app/api/**', '**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@/lib/supabase/server',
              importNames: ['createServiceClient'],
              message:
                'Service-role client bypasses RLS. Use it only in src/lib or src/app/api, or justify with an eslint-disable description.',
            },
          ],
        },
      ],
    },
  },
];

const tcBase = config;

const tcConfig = [
  { ignores: ['scripts/check-route-logging.mjs'] },
  { ignores: ['scripts/{check-comments,duplicate-tests-ts}.mjs'] },
  ...[tcBase].flat(),
  { ignores: ['coverage/**'] },
  {
    plugins: { sonarjs: tcSonarjs.configs.recommended.plugins.sonarjs },
    rules: { 'sonarjs/cognitive-complexity': ['error', 15] },
  },
];

export default tcConfig;
