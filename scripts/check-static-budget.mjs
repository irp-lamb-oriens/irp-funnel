#!/usr/bin/env node
/**
 * Fails the build when a file in static/ is heavier than the budget.
 *
 * Every byte in static/ is billed as bandwidth each time it is downloaded, so
 * a 4 MB PNG shown at 40 px is paid for on every visit. Resize or convert the
 * file (WebP for photos, WOFF2 for fonts) instead of raising the budget.
 *
 * A file that must stay large gets an entry in EXCEPTIONS with its own ceiling
 * and the reason, so it cannot grow unnoticed.
 *
 * Run: npm run check:static
 */
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const STATIC_DIR = 'static';
const DEFAULT_BUDGET_KB = 300;

/** path (relative to static/, forward slashes) -> ceiling in KB */
const EXCEPTIONS = {
	// Downloads the visitor asks for.
	'docs/Move-overseas-with-ease-ebook-DeborahDahab-May21.pdf': 5000,
	'docs/Do-It-Yourself-Moving-Checklist.pdf': 450,
	'docs/Hiring-Profesional-Packers-CHECK-LIST.pdf': 450,
	// Home narration, mono 64 kbps. Fetched in full only when the visitor plays it.
	'narration/home.mp3': 900,
	// Old address of the team photo. Quotes created before team-professionals.jpg still load it.
	'1.png': 1500,
	// Shader texture.
	'Texto Latino Negativo.jpg': 850,
	// Not referenced from src/. Kept because outside links may still point here.
	'How-Moving-Overseas-Should-Be/1.png': 4400,
	'ChatGPT Image Aug 31, 2025, 12_10_51 PM.png': 2150,
	'polar-chart.png': 900
};

function filesUnder(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		return entry.isDirectory() ? filesUnder(path) : [path];
	});
}

function budgetFor(name) {
	return EXCEPTIONS[name] ?? DEFAULT_BUDGET_KB;
}

function overBudget(path) {
	const name = relative(STATIC_DIR, path).split(sep).join('/');
	const sizeKb = Math.ceil(statSync(path).size / 1024);
	const budgetKb = budgetFor(name);
	return sizeKb > budgetKb ? [{ name, sizeKb, budgetKb }] : [];
}

const offenders = filesUnder(STATIC_DIR).flatMap(overBudget);

if (offenders.length > 0) {
	console.error(`\nStatic files over budget (default ${DEFAULT_BUDGET_KB} KB):\n`);
	for (const { name, sizeKb, budgetKb } of offenders) {
		console.error(`  ${name}: ${sizeKb} KB (budget ${budgetKb} KB)`);
	}
	console.error('\nResize or convert the file. See scripts/check-static-budget.mjs.\n');
	process.exit(1);
}

console.log(`Static budget OK (${DEFAULT_BUDGET_KB} KB default, ${Object.keys(EXCEPTIONS).length} listed exceptions).`);
