#!/usr/bin/env node
import path from "path";
import { execSync } from "child_process";
import {
	loadManifest,
	currentSrcSnapshot,
	readStoredSnapshot,
	writeStoredSnapshot,
	listYamlFiles,
	diffSnapshots,
} from "./build-hash-lib.js";

const force = process.argv.includes("--force") || process.argv.includes("-f");
const manifest = loadManifest();
const total = manifest.length;
let built = 0;

manifest.forEach(({ src, out, name }, i) => {
	const label = name || src;
	const progress = `${i + 1}/${total}`;

	const allYamlFiles = listYamlFiles(src);
	if (allYamlFiles.length === 0) {
		console.log(
			`[${progress}] ⚠️  no yaml files found in ${src}, skipping ${label}`,
		);
		return;
	}

	const stored = force ? null : readStoredSnapshot(out);
	const current = currentSrcSnapshot(src, out);

	if (stored && current.combinedHash === stored.combinedHash) {
		console.log(`[${progress}] ⏭️  skipping ${label} (no changes)`);
		return;
	}

	// A lockfile bump (e.g. a new generator version) can change output for
	// every yaml file, so rebuild them all. Otherwise only regenerate the
	// yaml files that actually changed.
	let yamlFiles = allYamlFiles;
	if (stored && current.lockHash === stored.lockHash) {
		const { added, modified } = diffSnapshots(current, stored);
		const changedRel = new Set([...added, ...modified]);
		yamlFiles = allYamlFiles.filter((f) =>
			changedRel.has(path.relative(src, f)),
		);
	}

	built++;
	if (yamlFiles.length === 0) {
		console.log(
			`[${progress}] 🔨 ${label}: no yaml file changed, refreshing build hash only`,
		);
	} else {
		console.log(
			`[${progress}] 🔨 building ${label} (${yamlFiles.length}/${allYamlFiles.length} yaml file(s) in ${src} -> ${out})`,
		);
		for (const yamlFile of yamlFiles) {
			execSync(
				`npx --no-install asyncapi generate models typescript ${yamlFile} -o ${out} --tsModelType class`,
				{ stdio: "inherit" },
			);
		}
	}

	writeStoredSnapshot(out, current);
	console.log(
		`[${progress}] ✅ wrote build hash for ${label}: ${current.combinedHash.slice(0, 12)}...`,
	);
});

console.log(
	`\n📦 built ${built}/${total} dirs${force ? " (forced)" : ""}, skipped ${total - built}`,
);
