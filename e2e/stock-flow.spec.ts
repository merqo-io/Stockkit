import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { signedInCookie, startSupabaseMock, type MockFixtures } from './mock-supabase';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const USER_ID = '6df824a1-9da2-4608-ad13-2400a9114ec0';

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

function product(overrides: Row = {}): Row {
  const now = '2026-11-01T00:00:00Z';
  return {
    id: randomUUID(),
    vendor_id: USER_ID,
    name: 'Espresso beans',
    unit: 'kg',
    unit_cost_cents: 0,
    on_hand: 10,
    low_stock_threshold: 5,
    is_active: true,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

function movement(productId: string, delta: number, minute: number): Row {
  return {
    id: randomUUID(),
    vendor_id: USER_ID,
    product_id: productId,
    delta,
    reason: delta > 0 ? 'restock' : 'waste',
    note: null,
    unit_cost_cents: null,
    created_at: `2026-11-01T00:${String(minute).padStart(2, '0')}:00Z`,
  };
}

function seed(tier: 'free' | 'pro', products: Row[] = [], movements: Row[] = []): Tables {
  return {
    // A fresh cached "terms accepted" answer keeps the dashboard layout from
    // asking merqo and redirecting to /legal/accept.
    legal_check_state: [
      { email: 'e2e-vendor@merqo.test', checked_at: new Date().toISOString(), is_current: true },
    ],
    products,
    stock_movements: movements,
    vendor_entitlements:
      tier === 'pro' ? [{ vendor_id: USER_ID, tier: 'paid', valid_until: null }] : [],
  };
}

// Stands in for stockkit.record_stock_movement: applies the delta to the
// product and appends the ledger row, as the real function does atomically.
function recordStockMovement(args: Row, tables: Tables): unknown {
  const target = tables.products.find((p) => p.id === args.p_product_id);
  if (!target) return null;
  target.on_hand = Number(target.on_hand) + Number(args.p_delta);
  tables.stock_movements.push({
    id: randomUUID(),
    vendor_id: USER_ID,
    product_id: target.id,
    delta: args.p_delta,
    reason: args.p_reason,
    note: args.p_note,
    unit_cost_cents: args.p_unit_cost_cents,
    created_at: new Date().toISOString(),
  });
  return target;
}

// Signed in against a stateful stand-in for Supabase, so each flow's writes
// are read back by the next page render.
test.describe('stock flow', () => {
  // One worker owns the stand-in's port, and every test resets its state.
  test.describe.configure({ mode: 'serial' });

  const fixtures: MockFixtures = { rpc: { record_stock_movement: recordStockMovement } };
  let server: Server;
  let listening = false;

  test.beforeAll(async () => {
    const url = new URL(SUPABASE_URL);
    server = startSupabaseMock(fixtures);
    listening = await new Promise<boolean>((resolve) => {
      server.once('error', () => resolve(false));
      server.listen(Number(url.port), url.hostname, () => resolve(true));
    });
  });

  test.afterAll(async () => {
    if (listening) await new Promise<void>((done) => server.close(() => done()));
  });

  test.beforeEach(async ({ context, baseURL }) => {
    // Intentional, conditional skip: a real stack already owns the port.
    test.skip(!listening, 'the Supabase stand-in could not bind its port');
    const { name, value } = signedInCookie(SUPABASE_URL);
    await context.addCookies([{ name, value, url: baseURL ?? 'http://localhost:3000' }]);
  });

  async function openProduct(page: Page, name: string) {
    await page.goto('/dashboard/products');
    await page.getByRole('button', { name: new RegExp(name) }).click();
    await expect(page.getByRole('heading', { name })).toBeVisible();
  }

  async function logStock(page: Page, reason: 'Restock' | 'Waste', quantity: number) {
    if (reason !== 'Restock') {
      await page.getByLabel('Reason').click();
      await page.getByRole('option', { name: reason }).click();
    }
    await page.getByLabel('Quantity', { exact: true }).fill(String(quantity));
    await page.getByRole('button', { name: new RegExp(`^Log ${reason.toLowerCase()} of`) }).click();
    await expect(page.getByText(`${reason} logged`)).toBeVisible();
  }

  test('creates a product', async ({ page }) => {
    fixtures.tables = seed('free');
    await page.goto('/dashboard/products');
    await expect(page.getByText('No products yet')).toBeVisible();

    await page.getByRole('button', { name: 'Add product' }).click();
    const form = page.locator('form').filter({ has: page.getByLabel('Starting quantity') });
    await form.getByLabel('Name').fill('Oat milk');
    await form.getByLabel('Starting quantity').fill('12');
    await form.getByLabel('Low-stock threshold', { exact: true }).fill('4');
    await form.getByRole('button', { name: 'Add product' }).click();

    const row = page.getByRole('button', { name: /Oat milk/ });
    await expect(row).toContainText('In stock');
    await expect(row).toContainText('Low at 4 unit');
    await expect(page.getByRole('heading', { name: 'Oat milk' })).toBeVisible();
    expect(fixtures.tables.products).toMatchObject([
      { name: 'Oat milk', vendor_id: USER_ID, on_hand: 12, low_stock_threshold: 4 },
    ]);
  });

  test('logs stock in and out', async ({ page }) => {
    const beans = product({ on_hand: 10 });
    fixtures.tables = seed('pro', [beans]);
    await openProduct(page, 'Espresso beans');

    await logStock(page, 'Restock', 5);
    await expect(page.getByText('kg on hand')).toBeVisible();
    await expect(page.getByRole('button', { name: /Espresso beans/ })).toContainText('15');

    await logStock(page, 'Waste', 3);
    await expect(page.getByRole('button', { name: /Espresso beans/ })).toContainText('12');

    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByText('+5')).toBeVisible();
    await expect(page.getByText('-3')).toBeVisible();
    expect(beans.on_hand).toBe(12);
  });

  test('flags a product low once stock drops to its threshold', async ({ page }) => {
    fixtures.tables = seed('free', [product({ on_hand: 8, low_stock_threshold: 5 })]);
    await openProduct(page, 'Espresso beans');
    await expect(page.getByRole('button', { name: /Espresso beans/ })).toContainText('In stock');

    await logStock(page, 'Waste', 4);
    await expect(page.getByRole('button', { name: /Espresso beans/ })).toContainText('Low');

    await page.goto('/dashboard');
    await expect(page.getByText('Low stock', { exact: true })).toBeVisible();
    await expect(page.getByText('Espresso beans')).toBeVisible();
  });

  test('archives a product and keeps it under the Archived filter', async ({ page }) => {
    const beans = product();
    fixtures.tables = seed('free', [beans]);
    await openProduct(page, 'Espresso beans');

    await page.getByRole('tab', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Archive product' }).click();
    await expect(page.getByText('Product archived')).toBeVisible();
    await expect(page.getByText('No matching products')).toBeVisible();

    await page.getByRole('radio', { name: 'Archived' }).click();
    await expect(page.getByRole('button', { name: /Espresso beans/ })).toContainText('Archived');
    // The archive commits once the Undo toast settles.
    await expect.poll(() => beans.is_active, { timeout: 30_000 }).toBe(false);
  });

  test('blocks CSV export on the Free plan', async ({ page }) => {
    const beans = product();
    fixtures.tables = seed('free', [beans], [movement(String(beans.id), 5, 1)]);
    await openProduct(page, 'Espresso beans');

    await page.getByRole('tab', { name: 'History' }).click();
    await expect(
      page.getByRole('button', { name: 'Download CSV (not available yet)' })
    ).toBeDisabled();
  });

  test('exports history as CSV on Pro', async ({ page }) => {
    const beans = product();
    fixtures.tables = seed('pro', [beans], [movement(String(beans.id), 5, 1)]);
    await openProduct(page, 'Espresso beans');

    await page.getByRole('tab', { name: 'History' }).click();
    const download = page.getByRole('button', { name: 'Download CSV' });
    await expect(download).toBeEnabled();
    const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
    expect(file.suggestedFilename()).toBe('stock-history.csv');
  });
});
