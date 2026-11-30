import type { Handle, RequestEvent } from '@sveltejs/kit';

/**
 * Keeps scanner traffic cheap.
 *
 * Files that exist are served by the CDN and never reach this code. A request
 * that gets here, matches no route and still looks like a file (/.env,
 * /wp-login.php, /backup.zip) is a probe. It gets a few bytes back instead of
 * the full error page rendered through the layout.
 *
 * A person who mistypes a page address (no file extension) still gets the
 * normal error page.
 */
const FILE_EXTENSION = /\.[a-z0-9]{2,5}$/i;
const HIDDEN_SEGMENT = /\/\./;

const NOT_FOUND = () =>
	new Response('Not found', {
		status: 404,
		headers: { 'content-type': 'text/plain; charset=utf-8' }
	});

function isFileProbe(event: RequestEvent): boolean {
	if (event.route.id !== null) return false;
	const path = event.url.pathname;
	return FILE_EXTENSION.test(path) || HIDDEN_SEGMENT.test(path);
}

export const handle: Handle = ({ event, resolve }) => (isFileProbe(event) ? NOT_FOUND() : resolve(event));
