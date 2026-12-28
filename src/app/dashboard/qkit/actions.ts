'use server';

import type { ActionResult } from '@merqo/ui/kit-api';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { PAGE_ROUTES } from '@/lib/constants/routes';
import { createServerClient } from '@/lib/supabase/server';

const NOT_SIGNED_IN = { success: false, error: 'Not signed in' } as const;

// The limits of the qkit_item_links table.
const qtyPerSale = z.number().positive().max(1_000_000);
const newLink = z.object({
  boothId: z.uuid(),
  menuItemId: z.string().min(1).max(200),
  productId: z.uuid(),
  qtyPerSale,
});
const linkChange = z.object({ linkId: z.uuid(), qtyPerSale });

const BAD_QTY = 'Enter a quantity above 0 and no more than 1,000,000';

async function signedIn() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? { supabase, userId: user.id } : null;
}

function saved(): ActionResult {
  revalidatePath(PAGE_ROUTES.QKIT);
  return { success: true };
}

function failed(action: string, message: string, error: { message: string }): ActionResult {
  console.error(`${action} failed`, error.message);
  return { success: false, error: message };
}

/** Turns stock deduction from QKit orders on or off. */
export async function setQkitSales(enabled: boolean): Promise<ActionResult> {
  const parsed = z.boolean().safeParse(enabled);
  if (!parsed.success) return { success: false, error: 'Invalid setting' };

  const session = await signedIn();
  if (!session) return NOT_SIGNED_IN;

  const { error } = await session.supabase.rpc('set_qkit_sales', { p_enabled: parsed.data });
  if (error) return failed('setQkitSales', 'Could not change the setting. Try again.', error);
  return saved();
}

export async function addQkitLink(input: z.input<typeof newLink>): Promise<ActionResult> {
  const parsed = newLink.safeParse(input);
  if (!parsed.success) return { success: false, error: `Pick a product. ${BAD_QTY}.` };

  const session = await signedIn();
  if (!session) return NOT_SIGNED_IN;

  const { boothId, menuItemId, productId, qtyPerSale: qty } = parsed.data;
  const { error } = await session.supabase.from('qkit_item_links').insert({
    vendor_id: session.userId,
    booth_id: boothId,
    menu_item_id: menuItemId,
    product_id: productId,
    qty_per_sale: qty,
  });
  if (error?.code === '23505') {
    return { success: false, error: 'That product is already linked to this item.' };
  }
  if (error) return failed('addQkitLink', 'Could not add the link. Try again.', error);
  return saved();
}

export async function updateQkitLink(input: z.input<typeof linkChange>): Promise<ActionResult> {
  const parsed = linkChange.safeParse(input);
  if (!parsed.success) return { success: false, error: `${BAD_QTY}.` };

  const session = await signedIn();
  if (!session) return NOT_SIGNED_IN;

  const { data, error } = await session.supabase
    .from('qkit_item_links')
    .update({ qty_per_sale: parsed.data.qtyPerSale })
    .eq('id', parsed.data.linkId)
    .eq('vendor_id', session.userId)
    .select('id')
    .maybeSingle();
  if (error) return failed('updateQkitLink', 'Could not save the quantity. Try again.', error);
  if (!data) return { success: false, error: 'Link not found' };
  return saved();
}

export async function removeQkitLink(linkId: string): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(linkId);
  if (!parsed.success) return { success: false, error: 'Invalid link' };

  const session = await signedIn();
  if (!session) return NOT_SIGNED_IN;

  const { error } = await session.supabase
    .from('qkit_item_links')
    .delete()
    .eq('id', parsed.data)
    .eq('vendor_id', session.userId);
  if (error) return failed('removeQkitLink', 'Could not remove the link. Try again.', error);
  return saved();
}
