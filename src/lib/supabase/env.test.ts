import { afterEach, describe, expect, it, vi } from 'vitest';

describe('publicEnv', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  function stub(url: string, key: string) {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', key);
  }

  it('exposes both values when they are set', async () => {
    stub('https://db.example.com', 'publishable');
    const { publicEnv } = await import('./env');
    expect(publicEnv).toEqual({
      supabaseUrl: 'https://db.example.com',
      supabasePublishableKey: 'publishable',
    });
  });

  it.each([
    ['NEXT_PUBLIC_SUPABASE_URL', '', 'publishable'],
    ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'https://db.example.com', ''],
  ])('fails at import naming %s when it is missing', async (name, url, key) => {
    stub(url, key);
    await expect(import('./env')).rejects.toThrow(`Missing required environment variable: ${name}`);
  });
});
