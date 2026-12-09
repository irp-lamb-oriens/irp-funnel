#!/usr/bin/env node
/**
 * Fails the build when src/ gains a catch that swallows its error.
 *
 * A swallowed error turns a failure into a wrong value on screen: the posts
 * composer showed "0 / 0" and disabled Send Now while the audience request
 * was returning 500. Show the error, retry, or rethrow instead.
 *
 * Existing cases are frozen in scripts/silent-catch-baseline.json, per file.
 * A file may only go down. After removing some, run with --write-baseline.
 *
 * Run: npm run check:catch
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SRC_DIR = 'src';
const BASELINE_PATH = 'scripts/silent-catch-baseline.json';
const EXTENSIONS = ['.ts', '.js', '.svelte'];

/** An empty block, or one holding only a comment. */
const EMPTY_BODY = String.raw`\{\s*(?:\/\*[\s\S]*?\*\/|\/\/[^\n]*)?\s*\}`;
const SILENT_CATCH_PATTERNS = [
	new RegExp(String.raw`\bcatch\s*(?:\([^)]*\))?\s*${EMPTY_BODY}`, 'g'),
	new RegExp(String.raw`\.catch\(\s*(?:\(\s*\w*\s*\)|\w+)\s*=>\s*${EMPTY_BODY}\s*\)`, 'g')
];

function sourceFiles(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(path);
		return EXTENSIONS.some((ext) => entry.name.endsWith(ext)) ? [path] : [];
	});
}

function countSilentCatches(text) {
	return SILENT_CATCH_PATTERNS.reduce((n, re) => n + (text.match(re)?.length ?? 0), 0);
}

function currentCounts() {
	const counts = {};
	for (const path of sourceFiles(SRC_DIR)) {
		const n = countSilentCatches(readFileSync(path, 'utf8'));
		if (n > 0) counts[relative('.', path).split(sep).join('/')] = n;
	}
	return counts;
}

function readBaseline() {
	try {
		return JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
	} catch {
		throw new Error(`Missing ${BASELINE_PATH}. Create it with: node scripts/check-silent-catch.mjs --write-baseline`);
	}
}

const counts = currentCounts();

if (process.argv.includes('--write-baseline')) {
	const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
	writeFileSync(BASELINE_PATH, JSON.stringify(sorted, null, '\t') + '\n');
	console.log(`Wrote ${BASELINE_PATH}: ${Object.values(counts).reduce((a, b) => a + b, 0)} existing silent catches.`);
	process.exit(0);
}

const baseline = readBaseline();
const offenders = Object.entries(counts).filter(([file, n]) => n > (baseline[file] ?? 0));

if (offenders.length > 0) {
	console.error('\nNew catch blocks that swallow their error:\n');
	for (const [file, n] of offenders) {
		console.error(`  ${file}: ${n} (allowed ${baseline[file] ?? 0})`);
	}
	console.error('\nShow the error to the user, retry, or rethrow. Do not leave the catch empty.\n');
	process.exit(1);
}

console.log('No new silent catches.');
