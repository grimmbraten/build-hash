#!/usr/bin/env node
import { execSync } from "child_process";
import { loadManifest, currentSrcSnapshot, writeStoredSnapshot } from "./build-hash-lib.js";

const manifest = loadManifest();

for (const { src, out, name } of manifest) {
  const label = name || src;

  console.log(`\n[${label}] generating models from ${src}/asyncapi.yaml -> ${out}`);
  execSync(
    `npx --no-install asyncapi generate models typescript ${src}/asyncapi.yaml -o ${out} --tsModelType class`,
    { stdio: "inherit" }
  );

  const snapshot = currentSrcSnapshot(src, out);
  writeStoredSnapshot(out, snapshot);
  console.log(`[${label}] wrote build hash: ${snapshot.combinedHash.slice(0, 12)}...`);
}