#!/usr/bin/env node
import {
	loadManifest,
	currentSrcSnapshot,
	readStoredSnapshot,
	diffSnapshots,
} from "./build-hash-lib.js";

const warnOnly = process.argv.includes("--warn-only");
const manifest = loadManifest();

// Only colorize when writing to a real terminal, so CI logs / redirected
// output aren't full of raw escape codes.
const useColor = process.stderr.isTTY;
const paint = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
const bold = (t) => paint("1", t);
const cyan = (t) => paint("36", t);
const dim = (t) => paint("2", t);

const staleEntries = [];

for (const { src, out, name } of manifest) {
	const label = name || src;
	const stored = readStoredSnapshot(out);

	if (!stored) {
		staleEntries.push({ label, out, src, changes: null });
		continue;
	}

	const current = currentSrcSnapshot(src, out);
	if (current.combinedHash !== stored.combinedHash) {
		const lockChanged = current.lockHash !== stored.lockHash;
		staleEntries.push({
			label,
			out,
			src,
			changes: diffSnapshots(current, stored),
			lockChanged,
		});
	}
}

if (staleEntries.length > 0) {
	console.error("");
	console.error(`⚠️  Generated output is out of date:`);

	for (const entry of staleEntries) {
		console.error("");
		console.error(
			`  ${bold(cyan(entry.out))} ${dim(`(source: ${entry.src})`)}`,
		);

		if (!entry.changes) {
			console.error(`    no build hash found yet`);
			continue;
		}

		const { added, modified, removed } = entry.changes;
		for (const f of modified) console.error(`    changed  ${entry.src}/${f}`);
		for (const f of added) console.error(`    added    ${entry.src}/${f}`);
		for (const f of removed) console.error(`    removed  ${entry.src}/${f}`);
		if (entry.lockChanged) console.error(`    changed  pnpm-lock.yaml`);
		if (
			added.length + modified.length + removed.length === 0 &&
			!entry.lockChanged
		) {
			console.error(
				`    (contents changed, no individual file diff available)`,
			);
		}
	}

	console.error("");
	console.error(`  Run ${cyan("pnpm build")} to refresh the generated output.`);
	console.error("");

	process.exit(warnOnly ? 0 : 1);
}

console.log("✅ Generated output is up to date.");
process.exit(0);
