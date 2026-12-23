import { LogOut } from 'lucide-react';

import { signOutAction } from '@/app/actions/auth';
import { AdminFrame } from '@/app/admin/admin-frame';
import { requireAdmin } from '@/lib/admin';
import { merqoBaseUrl } from '@merqo/ui/kit-api';
import { Button } from '@merqo/ui/primitives';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Gate every /admin route: non-admins get a 404 from requireAdmin.
  const { user } = await requireAdmin();

  return (
    <AdminFrame
      hubHref={`${merqoBaseUrl()}/admin`}
      account={
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-muted-foreground max-w-44 truncate text-sm">{user.email}</span>
          <form action={signOutAction}>
            <Button
              type="submit"
              variant="ghost"
              aria-label="Sign out"
              className="text-muted-foreground h-11 min-w-11 rounded-lg"
            >
              <LogOut aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </form>
        </div>
      }
    >
      {children}
    </AdminFrame>
  );
}
