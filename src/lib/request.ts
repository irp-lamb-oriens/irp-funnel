/**
 * Every request the dashboard and the client portal send goes through
 * `fetchWithRecovery`, so a failed connection always ends in an error a person
 * can act on. The browser's own message for it ("Failed to fetch", "Load
 * failed") never reaches the screen. scripts/check-raw-fetch.mjs fails the
 * build when a new bare fetch() appears outside this file.
 */

// "Failed to fetch" means no answer reached the browser: the server restarting,
// a dropped connection, a gateway with no CORS headers. A read (GET) is safe to
// repeat, so it is retried twice before the error reaches the screen. Writes
// are never repeated: the first one may have landed. Every request gives up
// after REQUEST_TIMEOUT_MS so a hung request ends in an error with a Retry,
// never in a spinner that turns forever.
const REQUEST_TIMEOUT_MS = 120_000;
const READ_RETRY_DELAYS_MS = [800, 2500];

export class RequestTimeoutError extends Error {
  constructor() {
    super('The server took too long to answer. Try again in a moment.');
    this.name = 'RequestTimeoutError';
  }
}

/** No answer reached the browser, even after retrying a read. */
export class ServerUnreachableError extends Error {
  constructor(isRead: boolean) {
    super(
      isRead
        ? 'Could not reach the server. Check your internet connection and try again in a moment.'
        : 'Could not reach the server, so this may not have been saved. Keep a copy of your changes, check your connection and try again in a moment.',
    );
    this.name = 'ServerUnreachableError';
  }
}

async function fetchOnce(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const outer = init.signal;
  outer?.addEventListener('abort', () => controller.abort(), { once: true });
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted && !outer?.aborted) throw new RequestTimeoutError();
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWithRecovery(url: string, init: RequestInit = {}): Promise<Response> {
  const isRead = (init.method ?? 'GET').toUpperCase() === 'GET';
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchOnce(url, init);
    } catch (err) {
      const networkFailure = err instanceof TypeError;
      if (!networkFailure || init.signal?.aborted) throw err;
      if (!isRead || attempt >= READ_RETRY_DELAYS_MS.length) throw new ServerUnreachableError(isRead);
      await new Promise((r) => setTimeout(r, READ_RETRY_DELAYS_MS[attempt]));
    }
  }
}
