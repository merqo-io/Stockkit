// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requireAdminMock, listVendorsMock, loadVendorMock, listAuditMock } = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  listVendorsMock: vi.fn(),
  loadVendorMock: vi.fn(),
  listAuditMock: vi.fn(),
}));

vi.mock('@/lib/admin', () => ({ requireAdmin: requireAdminMock }));
vi.mock('@/lib/admin-data', () => ({
  listVendors: listVendorsMock,
  loadVendor: loadVendorMock,
  listAudit: listAuditMock,
  VENDOR_MOVEMENT_LIMIT: 15,
}));
vi.mock('next/form', () => ({
  default: (props: React.FormHTMLAttributes<HTMLFormElement>) => <form {...props} />,
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  unstable_rethrow: () => {},
}));

import AdminActivityLogPage from './activity/page';
import AdminVendorDetailPage from './vendors/[id]/page';
import AdminVendorsPage from './vendors/page';

const VENDOR_ID = '00000000-0000-4000-8000-000000000001';
const search = (params: Record<string, string> = {}) => ({
  searchParams: Promise.resolve(params),
});
const vendorProps = { params: Promise.resolve({ id: VENDOR_ID }) };

const detail = {
  name: 'Kopi Corner',
  status: 'stuck' as const,
  plan: 'pro' as const,
  createdAt: '2026-11-01T00:00:00Z',
  productCount: 60,
  activeProductCount: 58,
  movements30d: 0,
  totalMovements: 0,
  lastMovementAt: null,
  attention: [
    { id: 'no-movements', title: 'Has products but has never recorded a stock movement.' },
  ],
  products: [{ id: 'p1', name: 'Beans', unit: 'kg', onHand: 4, status: 'low' as const }],
  movements: [],
  activity: [],
};

beforeEach(() => {
  requireAdminMock.mockReset().mockResolvedValue({ user: { id: 'admin-1' } });
  listVendorsMock.mockReset().mockResolvedValue({ rows: [], total: 0 });
  loadVendorMock.mockReset().mockResolvedValue(detail);
  listAuditMock.mockReset().mockResolvedValue({ rows: [], total: 0 });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('access', () => {
  it.each([
    ['vendors', () => AdminVendorsPage(search())],
    ['vendor', () => AdminVendorDetailPage(vendorProps)],
    ['activity', () => AdminActivityLogPage(search())],
  ])('loads nothing on the %s page when the check refuses', async (_name, page) => {
    requireAdminMock.mockRejectedValue(new Error('refused'));

    await expect(page()).rejects.toThrow('refused');
    expect(listVendorsMock).not.toHaveBeenCalled();
    expect(loadVendorMock).not.toHaveBeenCalled();
    expect(listAuditMock).not.toHaveBeenCalled();
  });
});

describe('vendors page', () => {
  it('shows why a vendor needs a look and when it last moved stock', async () => {
    listVendorsMock.mockResolvedValue({
      rows: [
        {
          id: VENDOR_ID,
          name: 'Kopi Corner',
          href: `/admin/vendors/${VENDOR_ID}`,
          status: 'stuck',
          plan: 'free',
          createdAt: '2026-11-01T00:00:00Z',
          productCount: 2,
          attention: detail.attention,
          lastMovementAt: null,
        },
        {
          id: 'v2',
          name: 'Bakery',
          href: '/admin/vendors/v2',
          status: 'healthy',
          plan: 'pro',
          createdAt: '2026-11-01T00:00:00Z',
          productCount: 3,
          attention: [],
          lastMovementAt: '2026-12-01T00:00:00Z',
        },
      ],
      total: 2,
    });
    render(await AdminVendorsPage(search()));

    expect(screen.getByRole('columnheader', { name: 'Why' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Last movement' })).toBeInTheDocument();
    expect(
      screen.getByText('Has products but has never recorded a stock movement.')
    ).toBeInTheDocument();
    expect(screen.getByText('Nothing to flag')).toBeInTheDocument();
    expect(screen.getByText('None yet')).toBeInTheDocument();
  });

  it('reads the search, status and page from the URL', async () => {
    await AdminVendorsPage(search({ q: ' kopi ', status: 'quiet', page: '3' }));
    expect(listVendorsMock).toHaveBeenCalledWith({
      q: 'kopi',
      status: 'quiet',
      page: 3,
      filters: {},
    });
  });

  it('links each row to the vendor page and counts the matches', async () => {
    listVendorsMock.mockResolvedValue({
      rows: [
        {
          id: VENDOR_ID,
          name: 'Kopi Corner',
          href: `/admin/vendors/${VENDOR_ID}`,
          status: 'attention',
          plan: 'pro',
          createdAt: '2026-11-01T00:00:00Z',
          productCount: 4,
          attention: [],
          lastMovementAt: null,
        },
      ],
      total: 1,
    });
    render(await AdminVendorsPage(search()));

    expect(screen.getByRole('link', { name: 'Kopi Corner' })).toHaveAttribute(
      'href',
      `/admin/vendors/${VENDOR_ID}`
    );
    expect(screen.getByRole('status')).toHaveTextContent('1 vendor');
    expect(within(screen.getByRole('table')).getByText('Needs attention')).toBeInTheDocument();
  });

  it.each([
    [{}, 'No vendors yet'],
    [{ q: 'zzz' }, 'No vendors match'],
  ])('says so when %o finds nothing', async (params, title) => {
    render(await AdminVendorsPage(search(params)));
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it('labels a vendor without a paid plan as Free', async () => {
    listVendorsMock.mockResolvedValue({
      rows: [
        {
          id: VENDOR_ID,
          name: 'Kopi Corner',
          href: `/admin/vendors/${VENDOR_ID}`,
          status: 'quiet',
          plan: 'free',
          createdAt: '2026-11-01T00:00:00Z',
          productCount: 4,
          attention: [],
          lastMovementAt: null,
        },
      ],
      total: 1,
    });
    render(await AdminVendorsPage(search()));
    const table = within(screen.getByRole('table'));
    expect(table.getByText('Free')).toBeInTheDocument();
    expect(table.queryByText('Pro')).not.toBeInTheDocument();
  });

  it('shows the failed state', async () => {
    listVendorsMock.mockRejectedValue(new Error('boom'));
    render(await AdminVendorsPage(search()));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load vendors.');
  });
});

describe('vendor page', () => {
  it('shows the free plan, the last movement and movements of a deleted product', async () => {
    loadVendorMock.mockResolvedValue({
      ...detail,
      plan: 'free',
      productCount: 0,
      activeProductCount: 0,
      totalMovements: 1,
      lastMovementAt: '2026-12-01T00:00:00Z',
      products: [],
      movements: [
        {
          id: 'm1',
          delta: -3,
          reason: 'waste',
          createdAt: '2026-12-01T00:00:00Z',
          productName: null,
        },
      ],
    });
    render(await AdminVendorDetailPage(vendorProps));

    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.queryByText('None yet')).not.toBeInTheDocument();
    expect(screen.getByText('No products yet.')).toBeInTheDocument();
    expect(screen.getByText('Unknown product')).toBeInTheDocument();
    expect(screen.getByText('-3')).toHaveClass('text-stock-out');
  });

  it('shows the status, facts, reasons and the capped products', async () => {
    render(await AdminVendorDetailPage(vendorProps));

    expect(loadVendorMock).toHaveBeenCalledWith(VENDOR_ID);
    expect(screen.getByRole('heading', { name: 'Kopi Corner' })).toBeInTheDocument();
    expect(screen.getByText('Stuck')).toBeInTheDocument();
    expect(screen.getByText('58 active of 60')).toBeInTheDocument();
    expect(screen.getByText('None yet')).toBeInTheDocument();
    expect(screen.getByText(/never recorded a stock movement/)).toBeInTheDocument();
    expect(screen.getByText('4 kg')).toBeInTheDocument();
    expect(screen.getByText(/Showing 1 of 60 products/)).toBeInTheDocument();
    expect(screen.getByText('No stock movements yet.')).toBeInTheDocument();
  });

  it.each([
    // Three restocks among many sales: the total counts only the restocks.
    [15, 3, true],
    [14, 14, false],
  ])(
    'states the movement cap when %i movements are listed and %i are counted',
    async (listed, total, capped) => {
      const movements = Array.from({ length: listed }, (_, i) => ({
        id: `m${i}`,
        delta: -1,
        reason: i < 3 ? 'restock' : 'sale',
        createdAt: '2026-12-01T00:00:00Z',
        productName: 'Beans',
      }));
      loadVendorMock.mockResolvedValue({ ...detail, movements, totalMovements: total });
      render(await AdminVendorDetailPage(vendorProps));

      expect(screen.queryByText('Latest 15 movements.') !== null).toBe(capped);
    }
  );

  it('links to the log filtered to this vendor', async () => {
    render(await AdminVendorDetailPage(vendorProps));

    expect(
      screen
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
        .filter((href) => href?.startsWith('/admin/activity?'))
    ).toEqual([`/admin/activity?vendor=${VENDOR_ID}`]);
  });

  it('is not found for an unknown or malformed id', async () => {
    loadVendorMock.mockResolvedValue(undefined);
    await expect(AdminVendorDetailPage(vendorProps)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('shows the failed state', async () => {
    loadVendorMock.mockRejectedValue(new Error('boom'));
    render(await AdminVendorDetailPage(vendorProps));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load this vendor.');
  });
});

describe('activity page', () => {
  it('keeps the filters and page from the URL, including legacy actions', async () => {
    await AdminActivityLogPage(
      search({ action: 'set_pricing', from: '2026-12-01', to: 'nonsense', page: '2' })
    );
    expect(listAuditMock).toHaveBeenCalledWith({
      action: 'set_pricing',
      from: '2026-12-01',
      to: null,
      page: 2,
    });
  });

  it('reads the vendor filter and names the vendor', async () => {
    listAuditMock.mockResolvedValue({ rows: [], total: 0, vendorName: 'Kopi Corner' });
    render(await AdminActivityLogPage(search({ vendor: VENDOR_ID })));

    expect(listAuditMock).toHaveBeenCalledWith(expect.objectContaining({ vendor: VENDOR_ID }));
    expect(screen.getByText(/Vendor: Kopi Corner/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show all vendors' })).toHaveAttribute(
      'href',
      '/admin/activity'
    );
  });

  it('links a row to its vendor', async () => {
    listAuditMock.mockResolvedValue({
      rows: [
        {
          id: 'a1',
          actor: 'System',
          action: 'set_vendor_plan',
          target: 'Kopi Corner',
          targetHref: `/admin/vendors/${VENDOR_ID}`,
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      total: 1,
    });
    render(await AdminActivityLogPage(search()));

    expect(screen.getByRole('link', { name: 'Kopi Corner' })).toHaveAttribute(
      'href',
      `/admin/vendors/${VENDOR_ID}`
    );
  });

  it('labels legacy actions and offers them as filters', async () => {
    listAuditMock.mockResolvedValue({
      rows: [
        {
          id: 'a1',
          actor: 'System',
          action: 'merqo_vendor_provision',
          target: 'Kopi Corner',
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      total: 1,
    });
    render(await AdminActivityLogPage(search()));

    // Once in the log, once as a filter option.
    expect(screen.getAllByText('Provisioned by merqo')).toHaveLength(2);
    for (const name of [
      'Archive product',
      'Delete product',
      'Set vendor plan',
      'Set pricing',
      'Provisioned by merqo',
    ]) {
      expect(screen.getByRole('option', { name })).toBeInTheDocument();
    }
  });

  it('shows the failed state', async () => {
    listAuditMock.mockRejectedValue(new Error('boom'));
    render(await AdminActivityLogPage(search()));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load activity.');
  });
});
