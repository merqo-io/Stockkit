// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Product } from '@/lib/types';
import type { ActionResult } from '@merqo/ui/kit-api';

const { recordStockMovementMock } = vi.hoisted(() => ({
  recordStockMovementMock: vi.fn(async (): Promise<ActionResult<{ product: Product }>> => ({
    success: true,
    product: {} as Product,
  })),
}));
vi.mock('./actions', () => ({
  recordStockMovement: recordStockMovementMock,
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { toast } from 'sonner';

import { StockLogForm } from './stock-log-form';

const product = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  vendor_id: 'v1',
  name: 'Chicken thigh',
  unit: 'kg',
  unit_cost_cents: 500,
  on_hand: 10,
  low_stock_threshold: 2,
  is_active: true,
  alerts_muted: false,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

afterEach(() => {
  recordStockMovementMock.mockReset();
  recordStockMovementMock.mockResolvedValue({ success: true, product: {} as Product });
});

describe('StockLogForm', () => {
  it('sends the last valid restock price when the field holds an unparseable amount', async () => {
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    // A failed save keeps the typed price in the field.
    recordStockMovementMock.mockResolvedValueOnce({ success: false, error: 'Offline' });
    const costInput = screen.getByLabelText<HTMLInputElement>(/price paid per unit/i);
    await user.clear(costInput);
    await user.type(costInput, '6.25x');
    await user.click(screen.getByRole('button', { name: /restock/i }));

    expect(costInput.value).toBe('6.25');
    expect(recordStockMovementMock).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'restock', unit_cost_cents: 625 })
    );
  });

  it('explains that the price is averaged into the product cost', async () => {
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /about the price paid/i }));

    expect(await screen.findByText(/averaged into the product's cost/i)).toBeTruthy();
  });

  it('previews the average cost before saving', async () => {
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);
    const preview = () => document.getElementById('movement-cost-preview')?.textContent;

    const quantity = screen.getByLabelText('Quantity');
    await user.clear(quantity);
    await user.type(quantity, '10');
    const price = screen.getByLabelText(/price paid per unit/i);
    await user.clear(price);
    await user.type(price, '7.01');

    expect(preview()).toBe('Average cost after saving: S$6.01 per kg');
    expect(screen.getByText('S$6.01').className).toContain('font-mono');

    await user.clear(quantity);
    expect(preview()).toBe('Average cost stays at S$5.00 per kg');
  });

  it('sends no price, not zero, when the price field is blank', async () => {
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    await user.clear(screen.getByLabelText(/price paid per unit/i));
    expect(document.getElementById('movement-cost-preview')?.textContent).toBe(
      'Average cost stays at S$5.00 per kg'
    );
    await user.click(screen.getByRole('button', { name: /log restock/i }));

    expect(recordStockMovementMock).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'restock', unit_cost_cents: undefined })
    );
  });

  it('does not send the previous price with the next restock', async () => {
    recordStockMovementMock.mockResolvedValue({
      success: true,
      product: { ...product, unit_cost_cents: 560, on_hand: 11 },
    });
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    const price = screen.getByLabelText<HTMLInputElement>(/price paid per unit/i);
    await user.clear(price);
    // Submitted from the field itself, so it still has focus when the reset lands.
    await user.type(price, '7{Enter}');
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>(/price paid per unit/i).value).toBe('5.60')
    );
    await user.click(screen.getByRole('button', { name: /log restock/i }));

    expect(recordStockMovementMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ unit_cost_cents: 700 })
    );
    expect(recordStockMovementMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ unit_cost_cents: 560 })
    );
  });

  it('sends a zero price as a real price', async () => {
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    const price = screen.getByLabelText(/price paid per unit/i);
    await user.clear(price);
    await user.type(price, '0');
    await user.click(screen.getByRole('button', { name: /log restock/i }));

    expect(recordStockMovementMock).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'restock', unit_cost_cents: 0 })
    );
  });

  it('records a movement and reports it to onRecorded', async () => {
    const onRecorded = vi.fn();
    const updatedProduct = { ...product, on_hand: 11 };
    recordStockMovementMock.mockResolvedValueOnce({ success: true, product: updatedProduct });
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={onRecorded} />);

    await user.click(screen.getByRole('button', { name: /restock/i }));

    expect(recordStockMovementMock).toHaveBeenCalledWith(
      expect.objectContaining({ product_id: product.id, reason: 'restock', delta: 1 })
    );
    expect(onRecorded).toHaveBeenCalledWith(updatedProduct);
  });

  it('shows a toast when recording returns a failure', async () => {
    recordStockMovementMock.mockResolvedValueOnce({ success: false, error: 'Would go negative' });
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /restock/i }));

    expect(toast.error).toHaveBeenCalledWith('Would go negative');
  });

  it('shows a generic toast when recording throws instead of returning an error', async () => {
    recordStockMovementMock.mockRejectedValueOnce(new Error('network down'));
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /restock/i }));

    expect(toast.error).toHaveBeenCalledWith('Could not log the stock change. Try again.');
  });

  it('sends a negative delta for a waste movement', async () => {
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    await user.click(screen.getByRole('combobox', { name: /reason/i }));
    await user.click(await screen.findByRole('option', { name: 'Waste' }));
    await user.click(screen.getByRole('button', { name: /waste/i }));

    expect(recordStockMovementMock).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'waste', delta: -1 })
    );
  });

  it('sends a delta matching the chosen sign for an adjustment movement', async () => {
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    await user.click(screen.getByRole('combobox', { name: /reason/i }));
    await user.click(await screen.findByRole('option', { name: 'Adjustment' }));
    await user.click(screen.getByRole('button', { name: /remove stock/i }));
    await user.click(screen.getByRole('button', { name: /adjustment/i }));

    expect(recordStockMovementMock).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'adjustment', delta: -1 })
    );
  });

  it('labels the quantity input and writes the verb, amount and unit on the submit', async () => {
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    expect(screen.getByLabelText('Quantity')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log restock of 1 kg' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Increase quantity' }));
    expect(screen.getByRole('button', { name: 'Log restock of 2 kg' })).toBeInTheDocument();
  });

  it('logs with a per-type toast', async () => {
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /log restock/i }));

    expect(toast.success).toHaveBeenCalledWith('Restock logged');
  });

  it('shows an inline quantity error for a zero quantity', async () => {
    const user = userEvent.setup();
    render(<StockLogForm product={product} onRecorded={vi.fn()} />);

    await user.clear(screen.getByLabelText('Quantity'));
    await user.type(screen.getByLabelText('Quantity'), '0');
    await user.click(screen.getByRole('button', { name: /log restock/i }));

    const alert = await screen.findByRole('alert');
    expect(screen.getByLabelText('Quantity').getAttribute('aria-describedby')).toBe(alert.id);
    expect(recordStockMovementMock).not.toHaveBeenCalled();
  });
});
