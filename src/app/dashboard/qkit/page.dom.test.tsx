// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from 'sonner';

import Loading from './loading';
import QkitPage from './page';

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  tables: {} as Record<string, unknown>,
  failing: new Set<string>(),
  booths: vi.fn(),
  attention: vi.fn(),
  sync: vi.fn(),
  setSales: vi.fn(),
  add: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

function from(table: string) {
  let paged = false;
  const chain = {
    select: () => chain,
    eq: () => chain,
    order: () => chain,
    limit: () => chain,
    gt: () => {
      paged = true;
      return chain;
    },
    maybeSingle: () => chain,
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve(
        m.failing.has(table)
          ? { data: null, error: { message: 'boom' } }
          : { data: paged ? [] : m.tables[table], error: null }
      ).then(resolve),
  };
  return chain;
}

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({ auth: { getUser: m.getUser }, from }),
}));
vi.mock('@/lib/qkit-booths', () => ({ listVendorQkitBooths: m.booths }));
vi.mock('@/lib/qkit-sales/attention', async (orig) => ({
  ...(await orig<typeof import('@/lib/qkit-sales/attention')>()),
  readAttention: m.attention,
}));
vi.mock('@/lib/qkit-sales/sync', () => ({ syncMyQkitSales: m.sync }));
vi.mock('./actions', () => ({
  setQkitSales: m.setSales,
  addQkitLink: m.add,
  updateQkitLink: m.update,
  removeQkitLink: m.remove,
}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const noAttention = {
  unlinked: [],
  undos: [],
  problems: [],
  shortfalls: [],
  cut: { unlinked: false, problems: false, shortfalls: false },
};
const booth = {
  id: 'b1',
  name: 'Kopi stall',
  items: [
    { id: 'i1', name: 'Kopi' },
    { id: 'i2', name: 'Toast' },
  ],
};
const link = (id: string, menu_item_id: string, product_id: string, qty_per_sale: number) => ({
  id,
  booth_id: 'b1',
  menu_item_id,
  product_id,
  qty_per_sale,
});
const product = (id: string, name: string, on_hand: number) => ({
  id,
  name,
  unit: 'kg',
  on_hand,
  is_active: true,
});

const show = async () => render(await QkitPage());

beforeEach(() => {
  vi.resetAllMocks();
  m.failing.clear();
  m.getUser.mockResolvedValue({ data: { user: { id: 'vendor-a' } } });
  m.tables = {
    qkit_sales_settings: null,
    qkit_item_links: [link('l1', 'i1', 'p1', 0.1)],
    products: [product('p1', 'Beans', 0.3), product('p2', 'Milk', 5)],
  };
  m.booths.mockResolvedValue({ ok: true, booths: [booth] });
  m.attention.mockResolvedValue(noAttention);
  for (const action of [m.setSales, m.add, m.update, m.remove]) {
    action.mockResolvedValue({ success: true });
  }
});

describe('QkitPage', () => {
  it('sends a signed-out visitor to sign in', async () => {
    m.getUser.mockResolvedValue({ data: { user: null } });
    await expect(QkitPage()).rejects.toThrow('redirect:/login');
  });

  it('shows the switch off, the menu and how much there is enough for', async () => {
    await show();
    expect(m.sync).toHaveBeenCalled();
    expect(screen.getByRole('switch')).not.toBeChecked();
    expect(screen.getByText(/only orders completed after you turn it on/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Kopi stall' })).toBeInTheDocument();
    expect(screen.getByText('3')).toHaveClass('font-mono');
    expect(screen.getByRole('spinbutton', { name: /beans per kopi/i })).toHaveClass('font-mono');
    expect(screen.getByText('Not linked')).toBeInTheDocument();
    expect(screen.getByText('Nothing from the last 30 days.')).toBeInTheDocument();
  });

  it('turns the switch on', async () => {
    const user = userEvent.setup();
    await show();
    await user.click(screen.getByRole('switch'));
    await waitFor(() => expect(m.setSales).toHaveBeenCalledWith(true));
    expect(toast.success).toHaveBeenCalledWith('QKit orders now take stock');
  });

  it('changes and removes a link', async () => {
    const user = userEvent.setup();
    await show();
    const qty = screen.getByRole('spinbutton', { name: /beans per kopi/i });
    await user.clear(qty);
    await user.type(qty, '0.2');
    await user.click(screen.getByRole('button', { name: 'Save Beans per Kopi' }));
    await waitFor(() => expect(m.update).toHaveBeenCalledWith({ linkId: 'l1', qtyPerSale: 0.2 }));
    await user.click(screen.getByRole('button', { name: 'Remove Beans per Kopi' }));
    await waitFor(() => expect(m.remove).toHaveBeenCalledWith('l1'));
  });

  it('links a product that is not linked yet', async () => {
    const user = userEvent.setup();
    await show();
    await user.click(screen.getByRole('combobox', { name: 'Product to link to Kopi' }));
    expect(screen.queryByRole('option', { name: 'Beans' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Milk' }));
    await user.click(screen.getByRole('button', { name: 'Link product to Kopi' }));
    await waitFor(() =>
      expect(m.add).toHaveBeenCalledWith({
        boothId: 'b1',
        menuItemId: 'i1',
        productId: 'p2',
        qtyPerSale: 1,
      })
    );
  });

  it('shows why a save failed', async () => {
    const user = userEvent.setup();
    m.setSales.mockResolvedValue({ success: false, error: 'Nope' });
    m.remove.mockRejectedValue(new Error('offline'));
    await show();
    await user.click(screen.getByRole('switch'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Nope'));
    await user.click(screen.getByRole('button', { name: 'Remove Beans per Kopi' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Could not save. Try again.'));
  });

  it('shows an empty state for a vendor with no booth', async () => {
    m.tables.qkit_item_links = [];
    m.booths.mockResolvedValue({ ok: true, booths: [] });
    await show();
    expect(screen.getByText('No QKit booth yet')).toBeInTheDocument();
  });

  it('shows an error, not the empty state, when the booths cannot be read', async () => {
    m.booths.mockResolvedValue({ ok: false });
    await show();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load your QKit booths');
    expect(screen.queryByText('No QKit booth yet')).not.toBeInTheDocument();
  });

  it('words unlinked sales neutrally when the booths cannot be read', async () => {
    m.booths.mockResolvedValue({ ok: false });
    m.attention.mockResolvedValue({
      ...noAttention,
      unlinked: [
        {
          event_id: 'e1',
          order_id: 'o1',
          emitted_at: '2026-12-20T00:00:00Z',
          unlinked: [{ booth_id: 'b1', menu_item_id: 'i2', qty: 4 }],
        },
      ],
    });
    await show();
    const row = screen.getByRole('listitem');
    expect(row).toHaveTextContent(/^A menu item: 4 sold/);
    expect(screen.queryByText(/Unknown booth|not on your menu/)).not.toBeInTheDocument();
  });

  it('keeps links to a removed item or booth listed and removable', async () => {
    const user = userEvent.setup();
    m.tables.qkit_item_links = [
      link('l1', 'gone', 'p1', 2),
      { ...link('l2', 'i1', 'p2', 1), booth_id: 'deleted' },
    ];
    await show();
    expect(screen.getByText(/item removed from Kopi stall/)).toBeInTheDocument();
    expect(screen.getByText(/booth deleted/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove the old link to Milk' }));
    await waitFor(() => expect(m.remove).toHaveBeenCalledWith('l2'));
  });

  it('asks for a product first when there is none, and says a booth has no items', async () => {
    m.tables.products = [];
    m.tables.qkit_item_links = [];
    m.tables.qkit_sales_settings = { enabled: true };
    m.booths.mockResolvedValue({
      ok: true,
      booths: [booth, { id: 'b2', name: 'Empty', items: [] }],
    });
    await show();
    expect(screen.getByRole('switch')).toBeChecked();
    expect(screen.getByText('Add a product before you link your menu items.')).toBeInTheDocument();
    expect(screen.getByText('This booth has no menu items yet.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('lists what needs attention, and says when a list is cut', async () => {
    m.attention.mockResolvedValue({
      unlinked: [
        {
          event_id: 'e1',
          order_id: 'o1',
          emitted_at: '2026-12-20T00:00:00Z',
          unlinked: [{ booth_id: 'b1', menu_item_id: 'i2', qty: 4 }],
        },
      ],
      undos: [],
      problems: [
        {
          event_id: 'e2',
          kind: 'completed',
          outcome: 'failed',
          emitted_at: '2026-12-20T00:00:00Z',
        },
      ],
      shortfalls: [
        {
          event_id: 'e3',
          product_id: 'p1',
          qty: 1.5,
          qkit_sale_events: { emitted_at: '2026-12-20T00:00:00Z' },
        },
      ],
      cut: { unlinked: true, problems: true, shortfalls: true },
    });
    await show();
    expect(screen.getByText('4')).toHaveClass('font-mono');
    expect(screen.getByText('1.5')).toHaveClass('font-mono');
    expect(screen.getByText(/An order could not be counted/)).toBeInTheDocument();
    expect(screen.getByText(/Only the most recent orders/)).toBeInTheDocument();
    expect(screen.getAllByText('Only the newest 100 are shown.')).toHaveLength(2);
  });

  it('says when the attention list cannot be read', async () => {
    m.attention.mockResolvedValue(null);
    m.booths.mockResolvedValue({ ok: true, booths: [booth] });
    await show();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load this list');
  });

  it.each(['qkit_sales_settings', 'qkit_item_links', 'products'])(
    'fails the page rather than show a wrong one when %s cannot be read',
    async (table) => {
      m.failing.add(table);
      await expect(QkitPage()).rejects.toThrow('Could not load');
    }
  );

  // The header's mb-0 cancels a parent space-y gap, so the sections carry the offset.
  it('keeps the gap under the header, on the page and while loading', async () => {
    const page = await show();
    expect(screen.getByRole('switch').closest('.mt-8')).toHaveClass('space-y-6');
    page.unmount();
    render(<Loading />);
    expect(screen.getByText('Loading…').closest('.mt-8')).toHaveClass('space-y-6');
  });

  it('has a loading state', () => {
    render(<Loading />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });
});
