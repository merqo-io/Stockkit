'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { PasswordRequirementsTip } from '@/components/password-requirements-tip';
import { BrandText } from '@/components/widgets';
import { navigatingAway } from '@/hooks';
import { PAGE_ROUTES } from '@/lib/constants/routes';
import { vendorSchema } from '@/lib/schemas';
import { createClient } from '@/lib/supabase/client';
import {
  authErrorMessage,
  AuthShell,
  FestiveLoginDecoration,
  FestiveMotif,
  FORM_LABEL_CLASS,
  LoginForm as SharedLoginForm,
  type LoginCredentials,
  type LoginMode,
} from '@merqo/ui';
import { Input, Label } from '@merqo/ui/primitives';

import { completeSignup } from './actions';

const GENERIC_ERROR = 'Something went wrong. Try again.';
const LINK_ERROR = 'That link is invalid or has expired. Request a new one.';

// Callbacks return final vendor copy or `{ error }`, and a thrown rejection
// (a raw network failure) becomes the generic line, so provider text never
// reaches the page.
async function guarded<T>(run: () => Promise<T>): Promise<T | string> {
  try {
    return await run();
  } catch {
    return GENERIC_ERROR;
  }
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<LoginMode>(
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin'
  );
  const [businessName, setBusinessName] = useState('');
  const [nameInvalid, setNameInvalid] = useState(false);
  const isSignin = mode === 'signin';

  function goToDashboard() {
    router.push(PAGE_ROUTES.DASHBOARD);
    router.refresh();
    return navigatingAway();
  }

  const signIn = ({ email, password }: LoginCredentials) =>
    guarded(async () => {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { error };
      await goToDashboard();
    });

  const signUp = ({ email, password }: LoginCredentials) =>
    guarded(async () => {
      setNameInvalid(false);
      const parsedName = vendorSchema.safeParse({ name: businessName.trim() });
      if (!parsedName.success) {
        setNameInvalid(true);
        return parsedName.error.issues[0]?.message ?? 'Enter your business name';
      }
      const supabase = createClient();
      // Land the confirmation-email link back on stockkit: the shared
      // Supabase project's Site URL may point at another kit, so without
      // this the confirm link would bounce the vendor to the wrong app.
      const { data: result, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) return { error };
      if (!result.session) return { confirmEmail: email };
      const signupResult = await completeSignup(parsedName.data.name);
      if (!signupResult.success) toast.error(signupResult.error);
      await goToDashboard();
    });

  const google = () =>
    guarded(async () => {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: { hl: 'en' },
        },
      });
      if (error) return { error };
    });

  const forgotPassword = (email: string) =>
    guarded(async () => {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?next=${PAGE_ROUTES.RESET_PASSWORD}`,
      });
      if (error) return { error };
      return {
        notice: `We sent a password reset link to ${email}. Open it to choose a new password.`,
      };
    });

  return (
    <AuthShell
      // The card column is only as wide as its form, not the shell's full max-w-md.
      className="[&>div:last-child]:w-fit"
      wordmark={
        <span className="relative inline-block">
          <Link
            href={PAGE_ROUTES.HOME}
            className="font-display text-3xl font-semibold tracking-tight"
          >
            <BrandText />
          </Link>
          <FestiveMotif />
        </span>
      }
      // No `now`: the device clock alone decides here, so there is nothing to
      // hydrate differently.
      signature={<FestiveMotif placement="corner" />}
      decoration={<FestiveLoginDecoration />}
      tagline="Track stock in and out, and know your costs."
      title={isSignin ? 'Welcome back' : 'Create your account'}
      subtitle={
        isSignin
          ? 'Sign in to your vendor dashboard.'
          : 'Create an account to start tracking stock.'
      }
    >
      <SharedLoginForm
        defaultMode={mode}
        onModeChange={setMode}
        onPasswordSignIn={signIn}
        onPasswordSignUp={signUp}
        onGoogleSignIn={google}
        onForgotPassword={forgotPassword}
        mapError={(raw) => raw}
        mapErrorObject={(error, context) => authErrorMessage(error, context)}
        initialError={searchParams.get('error') === 'link' ? LINK_ERROR : undefined}
        emailPlaceholder="you@business.sg"
        modeTogglePrompt={{ signin: 'New to StockKit?', signup: 'Already have an account?' }}
        confirmEmailBody={(email) => (
          <>
            We sent a confirmation link to{' '}
            <span className="text-foreground font-medium">{email}</span>. Click it to activate your
            account, then sign in.
          </>
        )}
        passwordLabelSlot={(m) => (m === 'signup' ? <PasswordRequirementsTip /> : null)}
        signUpFields={
          <div className="space-y-2">
            <Label htmlFor="businessName" className={FORM_LABEL_CLASS}>
              Business name
            </Label>
            <Input
              id="businessName"
              name="businessName"
              value={businessName}
              onChange={(e) => {
                setBusinessName(e.target.value);
                setNameInvalid(false);
              }}
              aria-invalid={nameInvalid || undefined}
              aria-describedby={nameInvalid ? 'login-form-error' : undefined}
              placeholder="Mama's Kitchen"
              className="h-11 rounded-xl"
            />
          </div>
        }
      />
    </AuthShell>
  );
}
