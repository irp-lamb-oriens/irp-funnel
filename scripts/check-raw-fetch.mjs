#!/usr/bin/env node
/**
 * Fails the build when the dashboard or the client portal gains a bare fetch().
 *
 * A bare fetch() that gets no answer throws the browser's own text, "Failed to
 * fetch", which staff saw under a quote they could not load or save. Requests
 * go through fetchWithRecovery (src/lib/request.ts) or apiFetch, which retry
 * reads and turn a lost connection into a message a person can act on.
 *
 * Existing cases are frozen in scripts/raw-fetch-baseline.json, per file.
 * A file may only go down. After moving some, run with --write-baseline.
 *
 * Run: npm run check:fetch
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const DIRS = [join('src', 'routes', 'dashboard'), join('src', 'routes', 'status'), join('src', 'lib')];
const ALLOWED = new Set(['src/lib/request.ts']);
const BASELINE_PATH = 'scripts/raw-fetch-baseline.json';
const EXTENSIONS = ['.ts', '.js', '.svelte'];
/** fetch( on its own: not apiFetch(, fetchWithRecovery(, this.fetch(. */
const BARE_FETCH = /(?<![\w.$])fetch\(/g;

function sourceFiles(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(path);
		const isTest = /\.test\.(ts|js)$/.test(entry.name);
		return !isTest && EXTENSIONS.some((ext) => entry.name.endsWith(ext)) ? [path] : [];
	});
}

function currentCounts() {
	const counts = {};
	for (const path of DIRS.flatMap(sourceFiles)) {
		const file = relative('.', path).split(sep).join('/');
		if (ALLOWED.has(file)) continue;
		const n = readFileSync(path, 'utf8').match(BARE_FETCH)?.length ?? 0;
		if (n > 0) counts[file] = n;
	}
	return counts;
}

const counts = currentCounts();

if (process.argv.includes('--write-baseline')) {
	const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
	writeFileSync(BASELINE_PATH, JSON.stringify(sorted, null, '\t') + '\n');
	console.log(`Wrote ${BASELINE_PATH}: ${Object.values(counts).reduce((a, b) => a + b, 0)} existing bare fetch() calls.`);
	process.exit(0);
}

const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
const offenders = Object.entries(counts).filter(([file, n]) => n > (baseline[file] ?? 0));

if (offenders.length > 0) {
	console.error('\nNew bare fetch() calls:\n');
	for (const [file, n] of offenders) console.error(`  ${file}: ${n} (allowed ${baseline[file] ?? 0})`);
	console.error('\nUse apiFetch, or fetchWithRecovery from src/lib/request.ts, so a lost connection shows a clear message.\n');
	process.exit(1);
}

console.log('No new bare fetch() calls.');
