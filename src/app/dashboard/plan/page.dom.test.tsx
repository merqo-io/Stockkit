// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlanPage from './page';

const {
  createServerClientMock,
  readVendorTierMock,
  fetchPlanCatalogMock,
  pricingLadderMock,
  realLadder,
} = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
  readVendorTierMock: vi.fn(),
  fetchPlanCatalogMock: vi.fn(),
  pricingLadderMock: vi.fn(),
  realLadder: { on: false },
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: createServerClientMock,
}));

vi.mock('@/lib/vendor-entitlement', () => ({
  readVendorTier: readVendorTierMock,
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

vi.mock('@merqo/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@merqo/ui')>();
  return {
    BackButton: ({ label }: { label: string }) => <span>{label}</span>,
    fetchPlanCatalog: fetchPlanCatalogMock,
    PageContainer: actual.PageContainer,
    PageHeader: ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
      <header>
        <h1>{title}</h1>
        <p>{children}</p>
      </header>
    ),
    PricingLadder: (props: Parameters<typeof actual.PricingLadder>[0]) => {
      pricingLadderMock(props);
      return realLadder.on ? actual.PricingLadder(props) : <div data-testid="pricing-ladder" />;
    },
  };
});

const originalBaseUrl = process.env.MERQO_BASE_URL;
const originalSecret = process.env.MERQO_CUSTOMER_SECRET;

beforeEach(() => {
  createServerClientMock.mockReset().mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
  });
  readVendorTierMock.mockReset().mockResolvedValue('free');
  fetchPlanCatalogMock.mockReset();
  pricingLadderMock.mockReset();
  realLadder.on = false;
  delete process.env.MERQO_BASE_URL;
  delete process.env.MERQO_CUSTOMER_SECRET;
});

afterEach(() => {
  if (originalBaseUrl === undefined) delete process.env.MERQO_BASE_URL;
  else process.env.MERQO_BASE_URL = originalBaseUrl;
  if (originalSecret === undefined) delete process.env.MERQO_CUSTOMER_SECRET;
  else process.env.MERQO_CUSTOMER_SECRET = originalSecret;
});

describe('PlanPage', () => {
  it('shows the charging-start notice above the shared ladder', async () => {
    realLadder.on = true;
    fetchPlanCatalogMock.mockResolvedValue({ plans: [] });
    render(await PlanPage());

    expect(screen.getByText('Try Pro free for 30 days. Free stays free.')).toBeInTheDocument();
    expect(screen.queryByText(/free during the pilot/)).not.toBeInTheDocument();
  });

  it('renders the ladder highlighting qkit when the catalog loads', async () => {
    const catalog = { plans: [] };
    fetchPlanCatalogMock.mockResolvedValue(catalog);
    render(await PlanPage());

    expect(screen.getByTestId('pricing-ladder')).toBeTruthy();
    expect(document.body.textContent).toContain('You are on the free plan.');
    expect(pricingLadderMock).toHaveBeenCalledWith({
      catalog,
      highlight: 'qkit',
      showEventPass: false,
      notice: 'Try Pro free for 30 days. Free stays free.',
    });
    expect(screen.queryByText(/Prices are unavailable/)).toBeNull();
  });

  it('shows no Request Pro button or every-feature line on Free', async () => {
    fetchPlanCatalogMock.mockResolvedValue(null);
    render(await PlanPage());
    expect(screen.queryByRole('button', { name: 'Request Pro' })).toBeNull();
    expect(screen.queryByText('You have every StockKit feature.')).toBeNull();
  });

  it('shows the every-feature line on Pro', async () => {
    readVendorTierMock.mockResolvedValue('pro');
    fetchPlanCatalogMock.mockResolvedValue(null);
    render(await PlanPage());
    expect(screen.getByText('You have every StockKit feature.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Request Pro' })).toBeNull();
  });

  it('falls back to the default merqo base url', async () => {
    fetchPlanCatalogMock.mockResolvedValue(null);
    await PlanPage();
    expect(fetchPlanCatalogMock).toHaveBeenCalledWith('https://www.merqo.io', undefined);
  });

  it('uses MERQO_BASE_URL when set', async () => {
    process.env.MERQO_BASE_URL = 'https://merqo.test';
    fetchPlanCatalogMock.mockResolvedValue(null);
    await PlanPage();
    expect(fetchPlanCatalogMock).toHaveBeenCalledWith('https://merqo.test', undefined);
  });

  it('sends the Authorization header when MERQO_CUSTOMER_SECRET is set', async () => {
    process.env.MERQO_CUSTOMER_SECRET = 'test-secret';
    fetchPlanCatalogMock.mockResolvedValue(null);
    await PlanPage();
    expect(fetchPlanCatalogMock).toHaveBeenCalledWith('https://www.merqo.io', {
      headers: { Authorization: 'Bearer test-secret' },
    });
  });

  it('shows the current plan and a calm note, with no prices, when the catalog is null', async () => {
    fetchPlanCatalogMock.mockResolvedValue(null);
    const { container } = render(await PlanPage());

    expect(document.body.textContent).toContain('You are on the free plan.');
    expect(screen.getByText('Prices are unavailable right now. Check back shortly.')).toBeTruthy();
    expect(screen.queryByTestId('pricing-ladder')).toBeNull();
    expect(container.textContent).not.toContain('S$');
  });
});
