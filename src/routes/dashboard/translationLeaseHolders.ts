/**
 * Who is editing each document's Spanish version right now, as the server
 * broadcasts it (`translation_lease`). Keyed by translationLockKey.
 *
 * A leaf module on purpose: the dashboard socket writes here and the
 * TranslationPanel reads here, without either importing the other.
 */
import { writable } from 'svelte/store';

export interface LeaseHolder {
  holder: string;
  expiresAt: number;
}

export const translationLeaseHolders = writable<Record<string, LeaseHolder>>({});

/** Records one broadcast: `holder` null means nobody edits `key` any more. */
export function noteLeaseBroadcast(event: { key?: unknown; holder?: unknown; expiresAt?: unknown }): void {
  if (typeof event?.key !== 'string') return;
  const key = event.key;
  translationLeaseHolders.update((holders) => {
    const next = { ...holders };
    if (typeof event.holder === 'string' && typeof event.expiresAt === 'number') {
      next[key] = { holder: event.holder, expiresAt: event.expiresAt };
    } else {
      delete next[key];
    }
    return next;
  });
}

/** The person other than `me` who holds `key`, if their lease has not expired. */
export function otherEditor(holders: Record<string, LeaseHolder>, key: string, me: string | null, now: number): string | null {
  const lease = holders[key];
  if (!lease || lease.expiresAt <= now || lease.holder === me) return null;
  return lease.holder;
}
