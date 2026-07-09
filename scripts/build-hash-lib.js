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

/**
 * Snapshots `src` (excluding `out`): a per-file hash map keyed by path
 * relative to `src`, plus one combined hash for a cheap equality check.
 * Storing per-file hashes (not just a single combined hash) is what lets
 * the checker later report exactly which file changed, instead of only
 * "something in this directory changed."
 */
function currentSrcSnapshot(src, out) {
	const files = {};
	const combined = crypto.createHash("sha256");

	for (const file of listFilesSorted(src, out)) {
		const rel = path.relative(src, file);
		const fileHash = hashFile(file);
		files[rel] = fileHash;
		combined.update(rel);
		combined.update(fileHash);
	}

	// Fold the lockfile hash in too, so a dependency bump (e.g. a new
	// asyncapi generator version) forces a rebuild even with unchanged src.
	const lockHash = lockfileHash();
	combined.update(lockHash || "");

	return { combinedHash: combined.digest("hex"), files, lockHash };
}

function hashFilePath(out) {
	return path.join(out, ".build-hash");
}

function readStoredSnapshot(out) {
	const file = hashFilePath(out);
	if (!fs.existsSync(file)) return null;
	try {
		return JSON.parse(fs.readFileSync(file, "utf8"));
	} catch {
		// Old single-hash-string format, or corrupted file -- treat as missing
		// so the check reports it as needing a rebuild rather than crashing.
		return null;
	}
}

function writeStoredSnapshot(out, snapshot) {
	fs.mkdirSync(out, { recursive: true });
	fs.writeFileSync(hashFilePath(out), JSON.stringify(snapshot, null, 2) + "\n");
}

/** Diffs two snapshots' file maps into added/modified/removed relative paths. */
function diffSnapshots(current, stored) {
	const added = [];
	const modified = [];
	const removed = [];

	const currentFiles = current.files || {};
	const storedFiles = (stored && stored.files) || {};

	for (const [relPath, hash] of Object.entries(currentFiles)) {
		if (!(relPath in storedFiles)) added.push(relPath);
		else if (storedFiles[relPath] !== hash) modified.push(relPath);
	}
	for (const relPath of Object.keys(storedFiles)) {
		if (!(relPath in currentFiles)) removed.push(relPath);
	}

	return { added, modified, removed };
}

export {
	loadManifest,
	currentSrcSnapshot,
	readStoredSnapshot,
	writeStoredSnapshot,
	diffSnapshots,
	hashFilePath,
	listYamlFiles,
	lockfileHash,
};
