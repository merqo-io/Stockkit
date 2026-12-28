import { beforeEach, describe, expect, it, vi } from 'vitest';

import { addQkitLink, removeQkitLink, setQkitSales, updateQkitLink } from './actions';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  calls: [] as unknown[][],
  result: { data: { id: 'x' } as unknown, error: null as unknown },
  revalidate: vi.fn(),
  service: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => ({
    auth: { getUser: mocks.getUser },
    rpc: mocks.rpc,
    from: mocks.from,
  })),
  createServiceClient: mocks.service,
}));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));

const BOOTH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PRODUCT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const LINK = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const input = { boothId: BOOTH, menuItemId: 'i1', productId: PRODUCT, qtyPerSale: 0.25 };

function builder() {
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(mocks.result).then(resolve),
  };
  for (const name of ['insert', 'update', 'delete', 'eq', 'select', 'maybeSingle']) {
    chain[name] = (...args: unknown[]) => {
      mocks.calls.push([name, ...args]);
      return chain;
    };
  }
  return chain;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.calls.length = 0;
  mocks.result = { data: { id: LINK }, error: null };
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'vendor-a' } } });
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.from.mockImplementation(builder);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const actions = [
  ['setQkitSales', () => setQkitSales(true)],
  ['addQkitLink', () => addQkitLink(input)],
  ['updateQkitLink', () => updateQkitLink({ linkId: LINK, qtyPerSale: 2 })],
  ['removeQkitLink', () => removeQkitLink(LINK)],
] as const;

describe.each(actions)('%s', (_name, run) => {
  it('refuses a signed-out caller', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    expect(await run()).toEqual({ success: false, error: 'Not signed in' });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('saves and refreshes the screen, without the service client', async () => {
    expect(await run()).toEqual({ success: true });
    expect(mocks.revalidate).toHaveBeenCalledWith('/dashboard/qkit');
    expect(mocks.service).not.toHaveBeenCalled();
  });

  it('reports a failed write without its message', async () => {
    mocks.result = { data: null, error: { message: 'secret detail' } };
    mocks.rpc.mockResolvedValue({ error: { message: 'secret detail' } });
    const result = await run();
    expect(result.success).toBe(false);
    expect(JSON.stringify(result)).not.toContain('secret detail');
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});

describe('input checks', () => {
  it.each([
    ['a non-boolean switch', () => setQkitSales('yes' as unknown as boolean)],
    ['a bad booth id', () => addQkitLink({ ...input, boothId: 'b' })],
    ['a bad product id', () => addQkitLink({ ...input, productId: 'p' })],
    ['an empty item id', () => addQkitLink({ ...input, menuItemId: '' })],
    ['a long item id', () => addQkitLink({ ...input, menuItemId: 'x'.repeat(201) })],
    ['a zero quantity', () => addQkitLink({ ...input, qtyPerSale: 0 })],
    ['a huge quantity', () => addQkitLink({ ...input, qtyPerSale: 1_000_001 })],
    ['a blank quantity', () => addQkitLink({ ...input, qtyPerSale: Number.NaN })],
    ['a bad link id', () => updateQkitLink({ linkId: 'l', qtyPerSale: 1 })],
    ['a negative quantity', () => updateQkitLink({ linkId: LINK, qtyPerSale: -1 })],
    ['a bad id to remove', () => removeQkitLink('l')],
  ])('rejects %s', async (_name, run) => {
    expect((await run()).success).toBe(false);
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe('writes', () => {
  it('turns the switch through the RPC', async () => {
    await setQkitSales(false);
    expect(mocks.rpc).toHaveBeenCalledWith('set_qkit_sales', { p_enabled: false });
  });

  it('takes the vendor from the session, never the input', async () => {
    await addQkitLink({ ...input, vendor_id: 'vendor-b' } as typeof input);
    expect(mocks.calls).toContainEqual([
      'insert',
      {
        vendor_id: 'vendor-a',
        booth_id: BOOTH,
        menu_item_id: 'i1',
        product_id: PRODUCT,
        qty_per_sale: 0.25,
      },
    ]);
  });

  it('scopes a change and a removal to the vendor', async () => {
    await updateQkitLink({ linkId: LINK, qtyPerSale: 2 });
    await removeQkitLink(LINK);
    expect(mocks.calls.filter((c) => c[0] === 'eq' && c[1] === 'vendor_id')).toEqual([
      ['eq', 'vendor_id', 'vendor-a'],
      ['eq', 'vendor_id', 'vendor-a'],
    ]);
  });

  it('explains a duplicate link', async () => {
    mocks.result = { data: null, error: { code: '23505', message: 'duplicate key' } };
    expect(await addQkitLink(input)).toEqual({
      success: false,
      error: 'That product is already linked to this item.',
    });
  });

  it('says when the link to change is not there', async () => {
    mocks.result = { data: null, error: null };
    expect(await updateQkitLink({ linkId: LINK, qtyPerSale: 2 })).toEqual({
      success: false,
      error: 'Link not found',
    });
  });
});
