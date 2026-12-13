#!/usr/bin/env node
/**
 * Fails the build when a component under the status page reads the project id
 * from the address bar.
 *
 * The page resolves `/status/:ref` to the project's document id and then
 * rewrites the address to the client's short reference. A child that reads
 * `$page.params.id` gets that short reference and its API calls answer
 * "Project not found." (the charges card did exactly that). Children take
 * `projectId` as a prop from the page instead.
 *
 * Run: npm run check:route-id
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROUTE_DIR = join('src', 'routes', 'status', '[id]');
const ALLOWED = new Set(['+page.svelte', '+page.ts']);
const EXTENSIONS = ['.ts', '.js', '.svelte'];
const READS_PARAM_ID = /\bpage\.params\.id\b/;

function sourceFiles(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(path);
		return EXTENSIONS.some((ext) => entry.name.endsWith(ext)) ? [path] : [];
	});
}

const offenders = sourceFiles(ROUTE_DIR).filter((path) => {
	const isPageItself = ALLOWED.has(relative(ROUTE_DIR, path));
	return !isPageItself && READS_PARAM_ID.test(readFileSync(path, 'utf8'));
});

if (offenders.length > 0) {
	console.error('\nThese files read the project id from the address bar:\n');
	for (const path of offenders) console.error(`  ${relative('.', path).split(sep).join('/')}`);
	console.error('\nThe address may hold the short reference, not the id. Take `projectId` as a prop from +page.svelte.\n');
	process.exit(1);
}

console.log('No status-page component reads the id from the address bar.');
