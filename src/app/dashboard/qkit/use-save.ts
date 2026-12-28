'use client';

import type { ActionResult } from '@merqo/ui/kit-api';
import { useTransition } from 'react';
import { toast } from 'sonner';

/** Runs a server action, showing its error, or a general one if it throws. */
export function useSave() {
  const [saving, startSave] = useTransition();
  function save(action: () => Promise<ActionResult>, done: string, onDone?: () => void) {
    startSave(async () => {
      try {
        const result = await action();
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        toast.success(done);
        onDone?.();
      } catch {
        toast.error('Could not save. Try again.');
      }
    });
  }
  return { saving, save };
}
