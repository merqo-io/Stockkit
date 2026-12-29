import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requireAdminMock, signOutActionMock } = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  signOutActionMock: vi.fn(),
}));

vi.mock('@/lib/admin', () => ({ requireAdmin: requireAdminMock }));
vi.mock('@/app/actions/auth', () => ({ signOutAction: signOutActionMock }));
vi.mock('@/app/admin/admin-frame', () => ({ AdminFrame: () => null }));

import AdminLayout from './layout';

type Props = Record<string, unknown> & { children?: ReactNode };

/** Every element in a tree, depth first. */
function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<Props>(node)) return [];
  return [node, ...elements(node.props.children)];
}

beforeEach(() => {
  requireAdminMock
    .mockReset()
    .mockResolvedValue({ user: { id: 'admin-1', email: 'staff@merqo.test' } });
  vi.unstubAllEnvs();
});

describe('AdminLayout', () => {
  it('renders nothing when the access check refuses', async () => {
    requireAdminMock.mockRejectedValue(new Error('NEXT_NOT_FOUND'));
    await expect(AdminLayout({ children: 'page' })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it("links the hub's admin from the configured merqo URL", async () => {
    vi.stubEnv('MERQO_BASE_URL', 'https://hub.test');
    const element = await AdminLayout({ children: 'page-content' });

    expect(element.props.hubHref).toBe('https://hub.test/admin');
    expect(element.props.children).toBe('page-content');
  });

  it('shows the signed-in staff email and signs out through the shared action', async () => {
    const element = await AdminLayout({ children: null });
    const account = elements(element.props.account);

    expect(account.some((node) => node.props.children === 'staff@merqo.test')).toBe(true);
    const form = account.find((node) => node.type === 'form');
    expect(form?.props.action).toBe(signOutActionMock);
  });
});
