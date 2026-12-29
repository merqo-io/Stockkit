import { defineConfig } from 'vitest/config';
import base from './vitest.config';

// Mutation runs load only the tests beside src/lib. Vitest's related-file
// lookup would otherwise pull in every page that imports a mutated module, and
// each of those pays a cold @merqo/ui import on every mutant.
export default defineConfig({
  ...base,
  test: { ...base.test, include: ['src/lib/**/*.test.{ts,tsx}'] },
});
