import { accountLabel, FestiveBackdrop, FestiveStrip } from '@merqo/ui';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { DashboardTour } from '@/components/dashboard-tour';
import { SiteFooter } from '@/components/layout';
import { renderTourExample } from '@/components/tour-example';
import { ensureVendorRow } from '@/lib/ensure-vendor-row';
import { requireCurrentLegalAcceptance } from '@/lib/legal-gate';
import { createServerClient } from '@/lib/supabase/server';
import { stampTourSeen } from '@/lib/tour-prefs';
import { resolveVendorName } from '@/lib/vendor-name';
import { DashboardNav } from './dashboard-nav';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Defense in depth — proxy.ts already redirects unauthenticated requests
  // to /login before this layout renders.
  if (!user) redirect('/login');

  // A vendor whose accepted terms/privacy versions are stale is bounced to
  // the /legal/accept interstitial — stockkit has no shared vendor-gate
  // helper (unlike qkit/loopkit/paykit), so this is the one real entry point
  // every /dashboard/* page renders through.
  await requireCurrentLegalAcceptance(user.email);

  const { data: vendor } = await supabase
    .from('vendors')
    .select('name, tour_seen_at')
    .eq('id', user.id)
    .maybeSingle();

  // The auth cookie is shared across *.merqo.io, so a vendor signed in via
  // merqo can land here without ever running /auth/callback; heal the missing
  // row before anything FK-dependent (stampTourSeen, products) needs it.
  const seededName = vendor ? null : await ensureVendorRow(supabase, user);

  // Stamp before sending the response so a hard navigation cannot lose it.
  if (!vendor?.tour_seen_at) {
    await stampTourSeen(supabase, user.id);
  }

  // Shared vendor profile data takes precedence over the signup-time local name.
  const vendorName = await resolveVendorName(supabase, user.id, vendor?.name ?? seededName);

  // avatar_url is arbitrary JSON on the auth user — read defensively, per
  // the profile settings standard's §3.1 (kit-local, never the shared table).
  const rawAvatarUrl = user.user_metadata?.avatar_url;
  const avatarUrl = typeof rawAvatarUrl === 'string' ? rawAvatarUrl : null;

  // One instant for every decoration, so the server HTML already holds them.
  const now = new Date().toISOString();

  return (
    <div className="flex min-h-screen flex-col">
      {/* @merqo/ui's DashboardNav renders its own sticky <header> internally
          — this wrapper MUST stay `display: contents` (a plain box-generating
          element here would give the nested header no room in its containing
          block to shift, breaking `position: sticky`). */}
      <div className="contents print:hidden">
        <DashboardNav
          accountLabel={accountLabel(user, vendorName)}
          avatarUrl={avatarUrl}
          now={now}
        />
      </div>
      <FestiveStrip now={now} />
      {/* A flex column so the festive pattern can fill the room under a short page. */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-5 py-7 print:block">
        {children}
        <FestiveBackdrop now={now} />
      </main>
      <SiteFooter />
      <DashboardTour seen={!!vendor?.tour_seen_at} exampleIndicator={renderTourExample()} />
    </div>
  );
}
