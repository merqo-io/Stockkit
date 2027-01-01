import { describe, expect, it, vi } from 'vitest';

const { loadLato } = vi.hoisted(() => ({
  loadLato: vi.fn((_options: { weight: string[] }) => ({ variable: '--font-lato' })),
}));

vi.mock('next/font/google', () => ({
  Fraunces: () => ({ variable: '--font-fraunces' }),
  Geist_Mono: () => ({ variable: '--font-geist-mono' }),
  Lato: loadLato,
}));

const { default: RootLayout, metadata } = await import('./layout');

describe('root layout metadata', () => {
  it('sets the browser-tab title', () => {
    expect(metadata.title).toEqual({
      default: 'StockKit | Inventory Tracking',
      template: '%s | StockKit',
    });
  });
});

describe('root layout fonts', () => {
  it('preloads only the Lato weights the font-weight classes can map to', () => {
    expect(loadLato.mock.calls[0]?.[0].weight).toEqual(['400', '700', '900']);
  });

  it('sets the font variables on <html>, where the theme fonts resolve', () => {
    const html = RootLayout({ children: null });
    const body = html.props.children;
    const fontVariables = ['--font-lato', '--font-geist-mono', '--font-fraunces'];

    expect([html.type, body.type]).toEqual(['html', 'body']);
    expect(html.props.className.split(' ')).toEqual(expect.arrayContaining(fontVariables));
    for (const variable of fontVariables) {
      expect(body.props.className).not.toContain(variable);
    }
  });
});
