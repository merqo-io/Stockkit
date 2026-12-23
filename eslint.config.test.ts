import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

const ERROR = 2;

describe('eslint config', () => {
  let rules: Record<string, unknown> = {};

  beforeAll(async () => {
    const config = await new ESLint().calculateConfigForFile('src/app/page.tsx');
    rules = config.rules ?? {};
  }, 60_000);

  it.each([
    'no-inline-comments',
    'sonarjs/no-commented-code',
    'eslint-comments/require-description',
    'max-lines',
    'no-restricted-syntax',
  ])('%s resolves to error for app source', (rule) => {
    const setting = rules[rule];
    expect(Array.isArray(setting) ? setting[0] : setting).toBe(ERROR);
  });
});

describe('admin access rule', () => {
  it('rejects an admin page that reads before the access check', async () => {
    const [result] = await new ESLint().lintText(
      'export default async function Page() {\n  await load();\n  await requireAdmin();\n  return null;\n}\n',
      { filePath: 'src/app/admin/probe/page.tsx' }
    );
    expect(result.messages).toContainEqual(
      expect.objectContaining({ ruleId: 'merqo-admin/access-check', severity: ERROR })
    );
  }, 60_000);
});
