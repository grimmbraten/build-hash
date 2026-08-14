#!/usr/bin/env node
import { loadManifest, detectDrift } from "./build-hash-lib.js";

const warnOnly = process.argv.includes("--warn-only");
const manifest = loadManifest();

// Only colorize when writing to a real terminal, so CI logs / redirected
// output aren't full of raw escape codes.
const useColor = process.stderr.isTTY;
const paint = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
const bold = (t) => paint("1", t);
const cyan = (t) => paint("36", t);
const dim = (t) => paint("2", t);

const driftedEntries = [];

for (const { src, out, name } of manifest) {
	const label = name || src;
	const drift = detectDrift(src, out);

	if (drift.drifted) {
		driftedEntries.push({ label, out, src, missingHash: drift.missingHash });
	}
}

if (driftedEntries.length > 0) {	
	console.error(`\n⚠️  Build drift detected:`);

	for (const entry of driftedEntries) {
		console.error("");
		console.error(
			`  ${bold(cyan(entry.out))} ${dim(`(source: ${entry.src})`)}`,
		);
		console.error(
			entry.missingHash
				? `    no build hash found yet`
				: `    source, output, or lockfile changed since the last build`,
		);
	}

	console.error("");
	console.error(`  Run ${cyan("pnpm build")} to resolve the drift.`);
	console.error("");

	process.exit(warnOnly ? 0 : 1);
}

console.log("\n✅ No build drift detected.");
process.exit(0);
