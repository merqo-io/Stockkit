// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requireAdminMock, platformTotalsMock, recentActivityMock, vendorOverviewMock } = vi.hoisted(
  () => ({
    requireAdminMock: vi.fn(),
    platformTotalsMock: vi.fn(),
    recentActivityMock: vi.fn(),
    vendorOverviewMock: vi.fn(),
  })
);

vi.mock('@/lib/admin', () => ({ requireAdmin: requireAdminMock }));
vi.mock('@/lib/admin-data', () => ({
  platformTotals: platformTotalsMock,
  recentActivity: recentActivityMock,
  vendorOverview: vendorOverviewMock,
}));
vi.mock('next/navigation', () => ({ unstable_rethrow: () => {} }));

import AdminOverviewPage from './page';

const flagged = (n: number) => ({
  id: `v${n}`,
  name: `Vendor ${n}`,
  href: `/admin/vendors/v${n}`,
  status: 'quiet' as const,
  attention: [{ id: 'quiet', title: `No stock movement for ${n + 20} days.` }],
});

const statusCounts = { attention: 1, stuck: 2, quiet: 3, new: 4, healthy: 6 };

beforeEach(() => {
  requireAdminMock.mockReset().mockResolvedValue({ user: { id: 'admin-1' } });
  platformTotalsMock.mockReset().mockResolvedValue({
    vendors: 5,
    freeVendors: 3,
    proVendors: 2,
    products: 40,
    activeProducts: 35,
    stockMovements: 900,
    movements7d: 17,
  });
  recentActivityMock.mockReset().mockResolvedValue([
    {
      id: 'e1',
      delta: 5,
      reason: 'restock',
      created_at: '2026-07-10T00:00:00Z',
      vendor_id: 'v1',
      vendor_name: 'Kopi Stall',
      product_name: 'Kopi O',
    },
    {
      id: 'e2',
      delta: -2,
      reason: 'waste',
      created_at: '2026-07-11T00:00:00Z',
      vendor_id: 'v2',
      vendor_name: null,
      product_name: null,
    },
  ]);
  vendorOverviewMock.mockReset().mockResolvedValue({ needsLook: [flagged(1)], statusCounts });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const section = (name: string) => screen.getByRole('region', { name });

describe('AdminOverviewPage', () => {
  it('loads nothing when the access check refuses', async () => {
    requireAdminMock.mockRejectedValue(new Error('refused'));
    await expect(AdminOverviewPage()).rejects.toThrow('refused');
    expect(platformTotalsMock).not.toHaveBeenCalled();
    expect(recentActivityMock).not.toHaveBeenCalled();
    expect(vendorOverviewMock).not.toHaveBeenCalled();
  });

  it('says why each vendor needs a look and links to its page', async () => {
    render(await AdminOverviewPage());
    const attention = within(section('Needs attention'));
    expect(attention.getByRole('link', { name: 'Vendor 1' })).toHaveAttribute(
      'href',
      '/admin/vendors/v1'
    );
    expect(attention.getByText('No stock movement for 21 days.')).toBeInTheDocument();
    expect(attention.getByText('Quiet')).toBeInTheDocument();
  });

  it('shows the first five vendors and links the rest to the vendor list', async () => {
    vendorOverviewMock.mockResolvedValue({
      needsLook: [1, 2, 3, 4, 5, 6, 7].map(flagged),
      statusCounts,
    });
    render(await AdminOverviewPage());
    const attention = within(section('Needs attention'));
    expect(attention.getByRole('link', { name: 'Vendor 5' })).toBeInTheDocument();
    expect(attention.queryByText('Vendor 6')).not.toBeInTheDocument();
    expect(attention.getByRole('link', { name: '2 more vendors need a look' })).toHaveAttribute(
      'href',
      '/admin/vendors'
    );
  });

  it('merges the plan and active splits into their totals and names each period', async () => {
    render(await AdminOverviewPage());
    const numbers = section('Key numbers');
    expect(within(numbers).getByRole('link', { name: /Vendors/ })).toHaveAttribute(
      'href',
      '/admin/vendors'
    );
    expect(numbers).toHaveTextContent('Vendors5All time, 3 Free, 2 Pro');
    expect(numbers).toHaveTextContent('Products40All time, 35 active');
    expect(numbers).toHaveTextContent('Stock movements900All time');
    expect(numbers).toHaveTextContent('Recent movements17Last 7 days');
  });

  it('tables recent movements, linking a vendor only when it is known', async () => {
    const { container } = render(await AdminOverviewPage());
    const table = within(screen.getByRole('table', { name: 'Recent stock movements' }));
    for (const header of ['Product', 'Vendor', 'Reason', 'Change', 'When']) {
      expect(table.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    expect(table.getByRole('link', { name: 'Kopi Stall' })).toHaveAttribute(
      'href',
      '/admin/vendors/v1'
    );
    expect(table.getAllByRole('link')).toHaveLength(1);
    expect(table.getByText('+5')).toHaveClass('text-stock-ok');
    expect(table.getByText('-2')).toHaveClass('text-stock-out');
    expect(table.getByText('Unknown product')).toBeInTheDocument();
    expect(table.getByText('Unknown vendor')).toBeInTheDocument();
    expect(container.querySelectorAll('time')).toHaveLength(2);
  });

  it('names a QKit sale and its undo in plain words', async () => {
    const sale = {
      created_at: '2026-07-12T00:00:00Z',
      vendor_id: 'v1',
      vendor_name: 'Kopi Stall',
      product_name: 'Kopi O',
    };
    recentActivityMock.mockResolvedValue([
      { ...sale, id: 's1', delta: -1, reason: 'sale' },
      { ...sale, id: 's2', delta: 1, reason: 'sale_reversal' },
    ]);
    render(await AdminOverviewPage());
    const table = within(screen.getByRole('table', { name: 'Recent stock movements' }));
    expect(table.getByText('Sale')).toBeInTheDocument();
    expect(table.getByText('Sale undone')).toBeInTheDocument();
  });

  it('counts vendors by status, each linking to the filtered list', async () => {
    render(await AdminOverviewPage());
    const shortcuts = within(section('Vendors by status'));
    expect(shortcuts.getByRole('link', { name: 'Needs attention 1' })).toHaveAttribute(
      'href',
      '/admin/vendors?status=attention'
    );
    expect(shortcuts.getByRole('link', { name: 'Healthy 6' })).toHaveAttribute(
      'href',
      '/admin/vendors?status=healthy'
    );
    expect(shortcuts.getAllByRole('link')).toHaveLength(5);
  });

  it('shows the empty states when nothing has happened', async () => {
    vendorOverviewMock.mockResolvedValue({ needsLook: [], statusCounts });
    recentActivityMock.mockResolvedValue([]);
    render(await AdminOverviewPage());
    expect(screen.getByText('Nothing needs attention.')).toBeInTheDocument();
    expect(screen.getByText('No activity yet.')).toBeInTheDocument();
  });

  it('says what failed to load instead of showing zeroes or all clear', async () => {
    platformTotalsMock.mockRejectedValue(new Error('down'));
    recentActivityMock.mockRejectedValue(new Error('down'));
    vendorOverviewMock.mockRejectedValue(new Error('down'));
    render(await AdminOverviewPage());
    expect(screen.getByText('Could not load what needs attention.')).toBeInTheDocument();
    expect(screen.getByText('Could not load the key numbers.')).toBeInTheDocument();
    expect(screen.getByText('Could not load recent activity.')).toBeInTheDocument();
    expect(
      within(
        screen.getByText('Could not load recent activity.').closest('[role="alert"]')!
      ).getByRole('link', { name: 'Try again' })
    ).toHaveAttribute('href', '/admin');
    expect(screen.queryByText('Nothing needs attention.')).not.toBeInTheDocument();
    expect(screen.queryByText('No activity yet.')).not.toBeInTheDocument();
    expect(screen.queryByText('Vendors by status')).not.toBeInTheDocument();
  });

  it('has no pricing section, since pricing lives in merqo', async () => {
    render(await AdminOverviewPage());
    expect(screen.queryByText('Pricing')).not.toBeInTheDocument();
  });
});
