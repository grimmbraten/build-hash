import fs from "fs";
import path from "path";
import crypto from "crypto";

function loadManifest(manifestPath = "build-manifest.json") {
	return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}

function listFilesSorted(dir, excludeDir) {
	let results = [];
	if (!fs.existsSync(dir)) return results;

	const excludeAbs = excludeDir ? path.resolve(excludeDir) : null;
	const entries = fs
		.readdirSync(dir, { withFileTypes: true })
		.sort((a, b) => a.name.localeCompare(b.name));

	for (const entry of entries) {
		const full = path.join(dir, entry.name);
		if (excludeAbs && path.resolve(full) === excludeAbs) continue;

		if (entry.isDirectory()) {
			results = results.concat(listFilesSorted(full, excludeDir));
		} else if (entry.isFile()) {
			results.push(full);
		}
	}
	return results;
}

function hashFile(filePath) {
	return crypto
		.createHash("sha256")
		.update(fs.readFileSync(filePath))
		.digest("hex");
}

/** Hash of the lockfile, or null if it doesn't exist (e.g. different package manager). */
function lockfileHash(lockfilePath = "pnpm-lock.yaml") {
	return fs.existsSync(lockfilePath) ? hashFile(lockfilePath) : null;
}

/** Lists top-level *.yaml/*.yml files directly in `src`, sorted by name. */
function listYamlFiles(src) {
	if (!fs.existsSync(src)) return [];
	return fs
		.readdirSync(src, { withFileTypes: true })
		.filter((e) => e.isFile() && /\.ya?ml$/.test(e.name))
		.map((e) => path.join(src, e.name))
		.sort();
}

function hashFilePath(out) {
	return path.join(out, ".build-hash");
}

/**
 * Single combined hash over the build's src files (excluding `out`), the
 * generated `out` files, and the lockfile -- so it changes on a source
 * edit, a manual edit to generated output, or a dependency bump alike.
 */
function computeBuildHash(src, out) {
	const combined = crypto.createHash("sha256");
	const hashFileAbs = path.resolve(hashFilePath(out));

	for (const file of listFilesSorted(src, out)) {
		combined.update(path.relative(src, file));
		combined.update(hashFile(file));
	}
	for (const file of listFilesSorted(out)) {
		if (path.resolve(file) === hashFileAbs) continue;
		combined.update(path.relative(out, file));
		combined.update(hashFile(file));
	}
	combined.update(lockfileHash() || "");

	return combined.digest("hex");
}

function readStoredHash(out) {
	const file = hashFilePath(out);
	if (!fs.existsSync(file)) return null;
	return fs.readFileSync(file, "utf8").trim() || null;
}

function writeStoredHash(out, hash) {
	fs.mkdirSync(out, { recursive: true });
	fs.writeFileSync(hashFilePath(out), hash + "\n");
}

/**
 * Build drift is what we call it when `out` no longer matches what the last
 * build produced for `src` (a schema edit, a manual edit to generated code,
 * or a lockfile bump that nobody rebuilt for yet).
 */
function detectDrift(src, out) {
	const storedHash = readStoredHash(out);
	const currentHash = computeBuildHash(src, out);
	const missingHash = storedHash === null;

	return {
		drifted: missingHash || currentHash !== storedHash,
		missingHash,
		currentHash,
		storedHash,
	};
}

/** Removes everything in `out` (recreating an empty dir) ahead of a rebuild. */
function cleanOutDir(out) {
	fs.rmSync(out, { recursive: true, force: true });
	fs.mkdirSync(out, { recursive: true });
}

export {
	loadManifest,
	computeBuildHash,
	readStoredHash,
	writeStoredHash,
	detectDrift,
	hashFilePath,
	listYamlFiles,
	cleanOutDir,
};
