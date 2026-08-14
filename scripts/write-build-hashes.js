#!/usr/bin/env node
import { execSync } from "child_process";
import {
	loadManifest,
	computeBuildHash,
	writeStoredHash,
	detectDrift,
	listYamlFiles,
	cleanOutDir,
} from "./build-hash-lib.js";

const force = process.argv.includes("--force") || process.argv.includes("-f");
const manifest = loadManifest();
const total = manifest.length;
let rebuilt = 0;

manifest.forEach(({ src, out, name }, i) => {
	const label = name || src;
	const progress = `${i + 1}/${total}`;

	const yamlFiles = listYamlFiles(src);
	if (yamlFiles.length === 0) {
		console.log(
			`[${progress}] ⚠️  no yaml files found in ${src}, skipping ${label}`,
		);
		return;
	}

	const drifted = force || detectDrift(src, out).drifted;
	if (!drifted) {
		console.log(`[${progress}] ⏭️  skipping ${label} (no build drift)`);
		return;
	}

	rebuilt++;
	console.log(
		`[${progress}] 🔨 rebuilding ${label} to resolve drift (${yamlFiles.length} yaml file(s) in ${src} -> ${out})`,
	);

	cleanOutDir(out);
	for (const yamlFile of yamlFiles) {
		execSync(
			`npx --no-install asyncapi generate models typescript ${yamlFile} -o ${out} --tsModelType class`,
			{ stdio: "inherit" },
		);
	}

	const newHash = computeBuildHash(src, out);
	writeStoredHash(out, newHash);
	console.log(
		`[${progress}] ✅ drift resolved for ${label}: ${newHash.slice(0, 12)}...`,
	);
});

console.log(
	`\n📦 rebuilt ${rebuilt}/${total} dirs${force ? " (forced)" : ""}, skipped ${total - rebuilt}`,
);
