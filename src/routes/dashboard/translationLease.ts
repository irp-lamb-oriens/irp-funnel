/**
 * The dashboard side of translation leases (server: helper/translationLease.ts).
 *
 * A session takes the lease for one document's Spanish when someone starts
 * working on it, renews it while they work, sends its token with the save, and
 * gives it back when they leave. Saving without the lease is refused (423).
 */
import { apiFetch } from './store.ts';
import { noteLeaseBroadcast } from './translationLeaseHolders.ts';

const RENEW_EVERY_MS = 20_000;

export interface LeaseSession {
  /** The token of a held lease; takes the lease first if needed. Throws when someone else holds it. */
  ensure(): Promise<string>;
  /** Gives the lease back and stops renewing it. */
  end(): Promise<void>;
}

interface LeaseReply {
  key: string;
  holder: string;
  token: string;
  expiresAt: number;
}

export function createLeaseSession(key: string): LeaseSession {
  let token: string | null = null;
  let renewTimer: ReturnType<typeof setInterval> | null = null;

  function stopRenewing() {
    if (renewTimer) clearInterval(renewTimer);
    renewTimer = null;
  }

  async function renew() {
    if (!token) return;
    try {
      await apiFetch('/api/dashboard/translation-leases/renew', { method: 'POST', body: JSON.stringify({ key, token }) });
    } catch (error) {
      // The lease is gone (expired or taken): the next save takes it again or says who has it.
      console.warn('[translationLease] renew failed', key, error);
      token = null;
      stopRenewing();
    }
  }

  return {
    async ensure() {
      if (token) return token;
      const lease: LeaseReply = await apiFetch('/api/dashboard/translation-leases', {
        method: 'POST',
        body: JSON.stringify({ key }),
      });
      token = lease.token;
      noteLeaseBroadcast(lease);
      stopRenewing();
      renewTimer = setInterval(renew, RENEW_EVERY_MS);
      return lease.token;
    },
    async end() {
      stopRenewing();
      if (!token) return;
      const released = token;
      token = null;
      await apiFetch('/api/dashboard/translation-leases/release', {
        method: 'POST',
        body: JSON.stringify({ key, token: released }),
      });
    },
  };
}
