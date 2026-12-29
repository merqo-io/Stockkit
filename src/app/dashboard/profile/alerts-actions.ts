'use server';

import { scheduleStockAlerts } from '@/lib/alerts/schedule';
import { mintTelegramDeepLink, unlinkTelegram } from '@/lib/alerts/telegram-link';
import { sendTestMessage, type TestMessageResult } from '@/lib/alerts/test-message';
import { PAGE_ROUTES } from '@/lib/constants/routes';
import { checkLimits, LIMITS, RATE_LIMIT_MESSAGE, userAndIpSpecs } from '@/lib/rate-limit';
import { createServerClient } from '@/lib/supabase/server';
import { qrSvg } from '@merqo/ui';
import type { ActionResult } from '@merqo/ui/kit-api';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const NOT_SIGNED_IN = { success: false, error: 'Not signed in' } as const;

async function signedIn() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? { supabase, userId: user.id } : null;
}

async function allowed(action: string, userId: string, limit: number): Promise<boolean> {
  const outcome = await checkLimits(userAndIpSpecs(action, userId, null, { user: limit }));
  return outcome === 'allowed';
}

/** Turns low-stock alerts on or off. Turning on queues a summary, sent after the response. */
export async function setStockAlerts(enabled: boolean): Promise<ActionResult> {
  const parsed = z.boolean().safeParse(enabled);
  if (!parsed.success) return { success: false, error: 'Invalid setting' };

  const session = await signedIn();
  if (!session) return NOT_SIGNED_IN;

  const { error } = await session.supabase.rpc('set_stock_alerts', { p_enabled: parsed.data });
  if (error) {
    console.error('setStockAlerts failed', error.message);
    return { success: false, error: 'Could not change alerts. Try again.' };
  }
  if (parsed.data) scheduleStockAlerts(session.userId);

  revalidatePath(PAGE_ROUTES.PROFILE);
  return { success: true };
}

export async function sendTestAlert(): Promise<ActionResult<{ result: TestMessageResult }>> {
  const session = await signedIn();
  if (!session) return NOT_SIGNED_IN;
  if (!(await allowed('alert_test', session.userId, LIMITS.alertTestUser))) {
    return { success: false, error: RATE_LIMIT_MESSAGE };
  }
  return { success: true, result: await sendTestMessage(session.userId) };
}

export async function connectTelegram(): Promise<
  ActionResult<{ deepLink: string; qrSvgMarkup: string }>
> {
  const session = await signedIn();
  if (!session) return NOT_SIGNED_IN;
  if (!(await allowed('telegram_link', session.userId, LIMITS.telegramLinkUser))) {
    return { success: false, error: RATE_LIMIT_MESSAGE };
  }
  const deepLink = await mintTelegramDeepLink(session.userId);
  if (!deepLink) return { success: false, error: 'Could not create a Telegram link' };
  return { success: true, deepLink, qrSvgMarkup: await qrSvg(deepLink) };
}

export async function disconnectTelegram(): Promise<ActionResult> {
  const session = await signedIn();
  if (!session) return NOT_SIGNED_IN;
  if (!(await unlinkTelegram(session.userId))) {
    return { success: false, error: 'Could not disconnect Telegram' };
  }
  revalidatePath(PAGE_ROUTES.PROFILE);
  return { success: true };
}
