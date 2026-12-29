// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { routerPush, routerRefresh, searchParamsValue, completeSignupMock, authMock } = vi.hoisted(
  () => ({
    routerPush: vi.fn(),
    routerRefresh: vi.fn(),
    searchParamsValue: { current: '' },
    completeSignupMock: vi.fn(),
    authMock: {
      signInWithOAuth: vi.fn(),
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      resetPasswordForEmail: vi.fn(),
    },
  })
);

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
  useSearchParams: () => new URLSearchParams(searchParamsValue.current),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: authMock }),
}));

vi.mock('./actions', () => ({
  completeSignup: completeSignupMock,
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { toast } from 'sonner';

import { LoginForm } from './login-form';

// Decorations follow the calendar, so the clock is pinned: ORDINARY_DAY by
// default, CHRISTMAS_DAY where a run is wanted.
const ORDINARY_DAY = new Date('2027-04-15T04:00:00Z');
const CHRISTMAS_DAY = new Date('2026-12-10T04:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(ORDINARY_DAY);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('LoginForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsValue.current = '';
    authMock.signInWithOAuth.mockResolvedValue({ error: null });
    authMock.signUp.mockResolvedValue({ data: { session: {} }, error: null });
    authMock.signInWithPassword.mockResolvedValue({ error: null });
    authMock.resetPasswordForEmail.mockResolvedValue({ error: null });
    completeSignupMock.mockResolvedValue({ success: true });
  });

  async function fillSignUp(user: ReturnType<typeof userEvent.setup>, business: string) {
    if (business) await user.type(screen.getByLabelText('Business name'), business);
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(screen.getByLabelText('Password'), 'hunter22');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
  }

  it('renders the sign-in form by default', () => {
    render(<LoginForm />);
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Forgot password?' })).toBeTruthy();
    expect(screen.queryByLabelText('Business name')).toBeNull();
  });

  it('shows the expired-link message when the error search param is link', () => {
    searchParamsValue.current = 'error=link';
    render(<LoginForm />);
    expect(screen.getByRole('alert').textContent).toBe(
      'That link is invalid or has expired. Request a new one.'
    );
  });

  it('starts in signup mode when the mode search param is signup', () => {
    searchParamsValue.current = 'mode=signup';
    render(<LoginForm />);
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeTruthy();
    expect(screen.getByLabelText('Business name')).toBeTruthy();
  });

  it('switches to sign-up by touch and shows the business name field', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.pointer({
      keys: '[TouchA]',
      target: screen.getByRole('button', { name: 'Create an account' }),
    });
    expect(await screen.findByLabelText('Business name')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeTruthy();
  });

  it('calls signInWithOAuth when Continue with Google is tapped', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.pointer({
      keys: '[TouchA]',
      target: screen.getByRole('button', { name: /Continue with Google/ }),
    });
    await waitFor(() =>
      expect(authMock.signInWithOAuth).toHaveBeenCalledWith({
        provider: 'google',
        options: {
          redirectTo: expect.stringContaining('/auth/callback'),
          queryParams: { hl: 'en' },
        },
      })
    );
  });

  it('shows an inline error when Google sign-in fails to start', async () => {
    authMock.signInWithOAuth.mockResolvedValue({ error: { message: 'OAuth unavailable' } });
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(screen.getByRole('button', { name: /Continue with Google/ }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not sign in with Google. Try again.'
    );
  });

  it('shows a generic inline error when Google sign-in throws', async () => {
    authMock.signInWithOAuth.mockRejectedValueOnce(new Error('network down'));
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(screen.getByRole('button', { name: /Continue with Google/ }));
    expect((await screen.findByRole('alert')).textContent).toBe('Something went wrong. Try again.');
  });

  it('blocks sign-up without a business name before calling signUp', async () => {
    searchParamsValue.current = 'mode=signup';
    const user = userEvent.setup();
    render(<LoginForm />);
    await fillSignUp(user, '');
    expect((await screen.findByRole('alert')).textContent).toBe('Stall name is required');
    expect(authMock.signUp).not.toHaveBeenCalled();
    expect(completeSignupMock).not.toHaveBeenCalled();
  });

  it('links the business name field to its validation error', async () => {
    searchParamsValue.current = 'mode=signup';
    const user = userEvent.setup();
    render(<LoginForm />);
    const field = screen.getByLabelText('Business name');
    expect(field.getAttribute('aria-invalid')).toBeNull();
    await fillSignUp(user, '');
    const alert = await screen.findByRole('alert');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')).toBe(alert.id);
    await user.type(field, 'M');
    expect(field.getAttribute('aria-invalid')).toBeNull();
    expect(field.getAttribute('aria-describedby')).toBeNull();
  });

  it('passes the trimmed business name to completeSignup', async () => {
    searchParamsValue.current = 'mode=signup';
    const user = userEvent.setup();
    render(<LoginForm />);
    await fillSignUp(user, "  Mama's Kitchen  ");
    await waitFor(() => expect(completeSignupMock).toHaveBeenCalledWith("Mama's Kitchen"));
  });

  it('signs up, completes vendor setup, and redirects when a session is returned', async () => {
    searchParamsValue.current = 'mode=signup';
    const user = userEvent.setup();
    render(<LoginForm />);
    await fillSignUp(user, "Mama's Kitchen");

    await waitFor(() => expect(completeSignupMock).toHaveBeenCalledWith("Mama's Kitchen"));
    expect(authMock.signUp).toHaveBeenCalledWith({
      email: 'new@example.com',
      password: 'hunter22',
      options: { emailRedirectTo: expect.stringContaining('/auth/callback') },
    });
    expect(routerPush).toHaveBeenCalledWith('/dashboard');
  });

  it('toasts a failed vendor setup but still redirects', async () => {
    completeSignupMock.mockResolvedValue({
      success: false,
      error: 'Could not set up your account',
    });
    searchParamsValue.current = 'mode=signup';
    const user = userEvent.setup();
    render(<LoginForm />);
    await fillSignUp(user, "Mama's Kitchen");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Could not set up your account'));
    expect(routerPush).toHaveBeenCalledWith('/dashboard');
  });

  it('shows the check-your-email state when signUp returns no session', async () => {
    authMock.signUp.mockResolvedValue({ data: { session: null }, error: null });
    searchParamsValue.current = 'mode=signup';
    const user = userEvent.setup();
    render(<LoginForm />);
    await fillSignUp(user, "Mama's Kitchen");

    expect(await screen.findByText('Check your email')).toBeTruthy();
    expect(screen.getByText(/confirmation link/)).toBeTruthy();
    expect(completeSignupMock).not.toHaveBeenCalled();
  });

  it('shows an inline error when signUp returns an error', async () => {
    authMock.signUp.mockResolvedValue({
      data: { session: null },
      error: { code: 'user_already_exists', message: 'Email taken' },
    });
    searchParamsValue.current = 'mode=signup';
    const user = userEvent.setup();
    render(<LoginForm />);
    await fillSignUp(user, "Mama's Kitchen");

    expect((await screen.findByRole('alert')).textContent).toBe(
      'That email already has an account. Sign in instead.'
    );
    expect(completeSignupMock).not.toHaveBeenCalled();
  });

  it('shows the specific message when signUp rejects a weak password', async () => {
    authMock.signUp.mockResolvedValue({
      data: { session: null },
      error: {
        code: 'weak_password',
        status: 422,
        reasons: ['characters'],
        message:
          'Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz, ABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789, !@#$.',
      },
    });
    searchParamsValue.current = 'mode=signup';
    const user = userEvent.setup();
    render(<LoginForm />);
    await fillSignUp(user, "Mama's Kitchen");

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Password must include a lowercase letter, an uppercase letter, a number and a symbol.'
    );
  });

  it('shows the password requirements hint in signup mode only', () => {
    searchParamsValue.current = 'mode=signup';
    const { unmount } = render(<LoginForm />);
    expect(screen.getByRole('button', { name: 'Password requirements' })).toBeTruthy();
    unmount();
    searchParamsValue.current = '';
    render(<LoginForm />);
    expect(screen.queryByRole('button', { name: 'Password requirements' })).toBeNull();
  });

  it('signs in with email/password and redirects to dashboard on success', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText('Email'), 'vendor@example.com');
    await user.type(screen.getByLabelText('Password'), 'hunter22');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() =>
      expect(authMock.signInWithPassword).toHaveBeenCalledWith({
        email: 'vendor@example.com',
        password: 'hunter22',
      })
    );
    expect(routerPush).toHaveBeenCalledWith('/dashboard');
  });

  it('shows a generic inline error when sign-in throws', async () => {
    authMock.signInWithPassword.mockRejectedValueOnce(new Error('network down'));
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText('Email'), 'vendor@example.com');
    await user.type(screen.getByLabelText('Password'), 'hunter22');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Something went wrong. Try again.');
    expect(routerPush).not.toHaveBeenCalled();
  });

  it('shows an inline error when sign-in fails', async () => {
    authMock.signInWithPassword.mockResolvedValue({
      error: { code: 'invalid_credentials', message: 'Invalid credentials' },
    });
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText('Email'), 'vendor@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrongpass');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Email or password is wrong. Try again or reset your password.'
    );
    expect(routerPush).not.toHaveBeenCalled();
  });

  it('does not send a reset when Forgot password is tapped with no email', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.pointer({
      keys: '[TouchA]',
      target: screen.getByRole('button', { name: 'Forgot password?' }),
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(authMock.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('sends a password-reset email and shows a notice', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText('Email'), 'vendor@example.com');
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));

    await waitFor(() =>
      expect(authMock.resetPasswordForEmail).toHaveBeenCalledWith('vendor@example.com', {
        redirectTo: expect.stringContaining('/auth/callback?next=/reset-password'),
      })
    );
    expect(await screen.findByText(/password reset link/)).toBeTruthy();
  });

  it('shows an inline error when the reset email send returns an error', async () => {
    authMock.resetPasswordForEmail.mockResolvedValue({
      error: { code: 'over_email_send_rate_limit', message: 'Rate limited' },
    });
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText('Email'), 'vendor@example.com');
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Too many attempts. Wait a minute and try again.'
    );
  });

  it('returns to sign-in from the check-your-email state', async () => {
    authMock.signUp.mockResolvedValue({ data: { session: null }, error: null });
    searchParamsValue.current = 'mode=signup';
    const user = userEvent.setup();
    render(<LoginForm />);
    await fillSignUp(user, "Mama's Kitchen");
    await screen.findByText('Check your email');

    await user.click(screen.getByRole('button', { name: 'Back to sign in' }));
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeTruthy();
  });
});

describe('LoginForm festive decorations', () => {
  beforeEach(() => {
    searchParamsValue.current = '';
    vi.setSystemTime(CHRISTMAS_DAY);
    // jsdom has no matchMedia, which the festive components read.
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('decorates the page, the card corner and the wordmark during a run', () => {
    const { container } = render(<LoginForm />);

    expect(container.querySelector('[data-festive="login"]')).toBeInTheDocument();
    const motif = container.querySelector('.festive-beside')!;
    expect(motif).not.toBeNull();
    expect(motif.closest('a')).toBeNull();
    expect(
      container.querySelector('h1')!.previousElementSibling!.querySelector('svg')
    ).not.toBeNull();
  });

  it('renders nothing festive outside a run', () => {
    vi.setSystemTime(ORDINARY_DAY);
    const { container } = render(<LoginForm />);

    expect(container.querySelector('[data-festive], .festive-beside')).toBeNull();
  });

  it('has a single main, so the pattern can fill the whole page', () => {
    const { container } = render(<LoginForm />);

    expect(container.querySelectorAll('main')).toHaveLength(1);
    expect(container.firstElementChild!.tagName).toBe('MAIN');
  });

  // The width class targets AuthShell's own markup, so a change there must show up here.
  it('narrows the card column, the last child of main, to its form', () => {
    const { container } = render(<LoginForm />);

    expect(container.querySelector('main')).toHaveClass('[&>div:last-child]:w-fit');
    expect(container.querySelector('main > div:last-child')).toContainElement(
      container.querySelector('h1')
    );
  });

  it('keeps the server HTML plain during a run, so the route stays static', () => {
    const html = renderToString(<LoginForm />);

    expect(html).toContain('Welcome back');
    expect(html).not.toContain('data-festive');
    expect(html).not.toContain('festive-beside');
    // The corner ornament carries neither marker, so compare with a plain day.
    vi.setSystemTime(ORDINARY_DAY);
    expect(html).toBe(renderToString(<LoginForm />));
  });
});
