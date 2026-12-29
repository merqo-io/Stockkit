import { EmptyState, PageContainer, PageHeader } from '@merqo/ui';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { listVendorQkitBooths, type QkitBoothsResult } from '@/lib/qkit-booths';
import { readAttention, summariseAttention } from '@/lib/qkit-sales/attention';
import { buildMenu, type ItemLink, type LinkProduct } from '@/lib/qkit-sales/menu';
import { syncMyQkitSales } from '@/lib/qkit-sales/sync';
import { readAllRows } from '@/lib/read-all-rows';
import { createServerClient } from '@/lib/supabase/server';
import { Booths, Orphans } from './menu-links';
import { NeedsAttention } from './needs-attention';
import { SalesSwitch } from './sales-switch';

export const metadata: Metadata = { title: 'QKit' };

// Counts and orders change between visits — never statically prerender.
export const revalidate = 0;

type ServerClient = Awaited<ReturnType<typeof createServerClient>>;

async function readEnabled(supabase: ServerClient, vendorId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('qkit_sales_settings')
    .select('enabled')
    .eq('vendor_id', vendorId)
    .maybeSingle();
  if (error) throw new Error('Could not load the QKit setting');
  return data?.enabled ?? false;
}

async function readLinks(supabase: ServerClient, vendorId: string): Promise<ItemLink[]> {
  const { data, error } = await readAllRows((after) => {
    const query = supabase
      .from('qkit_item_links')
      .select('id, booth_id, menu_item_id, product_id, qty_per_sale')
      .eq('vendor_id', vendorId)
      .order('id', { ascending: true })
      .limit(500);
    return after === null ? query : query.gt('id', after);
  });
  if (error || !data) throw new Error('Could not load your links');
  return data;
}

async function readProducts(supabase: ServerClient, vendorId: string): Promise<LinkProduct[]> {
  const { data, error } = await readAllRows((after) => {
    const query = supabase
      .from('products')
      .select('id, name, unit, on_hand, is_active')
      .eq('vendor_id', vendorId)
      .order('id', { ascending: true })
      .limit(500);
    return after === null ? query : query.gt('id', after);
  });
  if (error || !data) throw new Error('Could not load your products');
  return data.toSorted((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

function Menu({
  result,
  links,
  products,
}: {
  result: QkitBoothsResult;
  links: ItemLink[];
  products: LinkProduct[];
}) {
  // Without the booths there is no telling which links are out of date.
  if (!result.ok) {
    return (
      <p role="alert" className="text-muted-foreground text-sm">
        Could not load your QKit booths. Try again later.
      </p>
    );
  }
  const { booths, orphans } = buildMenu(result.booths, links, products);
  const choices = products.filter((p) => p.is_active);
  return (
    <>
      {booths.length === 0 ? (
        <EmptyState
          title="No QKit booth yet"
          description="Once you have a booth with a menu in QKit, its items show here to link to your products."
        />
      ) : (
        <>
          {choices.length === 0 && (
            <p className="text-muted-foreground text-sm">
              Add a product before you link your menu items.
            </p>
          )}
          <Booths booths={booths} choices={choices} />
        </>
      )}
      <Orphans orphans={orphans} />
    </>
  );
}

export default async function QkitPage() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // Before the reads, so counts and the list include orders just completed.
  await syncMyQkitSales(supabase);

  const [enabled, result, links, products, attention] = await Promise.all([
    readEnabled(supabase, user.id),
    listVendorQkitBooths(supabase, user.id),
    readLinks(supabase, user.id),
    readProducts(supabase, user.id),
    readAttention(supabase, user.id),
  ]);

  return (
    <PageContainer>
      <PageHeader eyebrow="Inventory" title="QKit" className="mb-0">
        Link your QKit menu to your products, so completed orders take stock.
      </PageHeader>
      {/* The header's mb-0 would cancel a parent space-y gap, so the sections sit in their own box. */}
      <div className="mt-8 space-y-6">
        <SalesSwitch enabled={enabled} />
        <NeedsAttention
          attention={
            attention &&
            summariseAttention(attention, result.ok ? result.booths : null, links, products)
          }
        />
        <Menu result={result} links={links} products={products} />
      </div>
    </PageContainer>
  );
}
