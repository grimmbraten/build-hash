# Build Hash

## The problem

This repo generates TypeScript models from AsyncAPI schemas using `@asyncapi/cli`, and the generated code is **committed to source control** alongside the schemas that produced it (common when downstream consumers need the types without running codegen themselves).

That creates one easy-to-make mistake: a developer edits a schema, forgets to re-run `pnpm run build`, and commits — leaving `generated/` silently out of sync with its source. We call this **build drift**: the generated output no longer reflects what the source (or the toolchain that builds it) says it should be. Nothing about `git status` or a normal review flags this; the drifted files just sit there until something downstream breaks in a confusing way.

We want a PR check that catches build drift. But we specifically **don't** want that check to run codegen itself — for real schemas, codegen can be slow, and a check that exists purely to catch a *forgotten* build shouldn't force every PR to pay that cost.

## The approach

Whenever `pnpm run build` runs (and only rebuilds a path if it detects drift), it writes a single hash into the corresponding `generated/` dir, as `generated/.build-hash`. That file is committed like any other generated artifact.

The hash is computed over three things combined:

1. Every file under the source dir (e.g. `core/*.yaml`).
2. Every file already sitting in the generated `out` dir.
3. The root `pnpm-lock.yaml`.

Folding in the `out` dir itself (not just `src`) means drift is detected whether it was *caused* by an unbuilt schema change or by someone hand-editing generated code directly — either way, `out` no longer matches what building `src` would actually produce, which is exactly the condition we're calling drift.

```
generated/.build-hash
9cae0f7e5c2c157e0e7f57a2c33f56e0b6b7f8b3d9d2ed6c6b0b2e2f9a1c9c1e
```

This repo has **two independent build paths**, checked separately for drift:

| Path | Source | Generated | Represents |
| --- | --- | --- | --- |
| `core` | `core/*.yaml` | `core/generated/` | schemas we own |
| `external` | `external/*.yaml` | `external/generated/` | schemas an upstream service owns |

Each path's `src` dir can hold multiple top-level `*.yaml`/`*.yml` files (not just `asyncapi.yaml`) — every one of them gets generated into that path's `out` dir. Drift in `external/asyncapi.yaml` only flags the `external` path — `core` stays untouched and still passes. This scales to as many source/output pairs as needed by adding a line to `build-manifest.json`.

## How drift is detected

`scripts/build-hash-lib.js` exposes `detectDrift(src, out)`, which recomputes the combined hash described above and compares it against the `.build-hash` stored from the last successful build. It deliberately does **not** use `git write-tree`, even though that's git's built-in equivalent for this kind of thing — `write-tree` only reflects what's staged in the git *index*, not the actual working directory, so using it would mean silently `git add`-ing files as a side effect of what's supposed to be a read-only check. Hashing the filesystem directly avoids touching git state entirely, so this is safe to call at any point in a dev's workflow.

The `generated/.build-hash` file itself is excluded when hashing the `out` dir — otherwise a path's hash would include its own previously-written hash file, which is circular and would never stabilize.

A dependency bump (e.g. a new `@asyncapi/cli` version) can change generated output even with unchanged schemas, so the lockfile is folded into the same hash — a lockfile change reads as drift for every path, not just a coincidence to ignore.

Because it's a single combined hash (not a per-file map), drift is reported per build path, not per file — the fix is always the same regardless of what changed: rebuild that path and commit the result.

## What's in this repo

```bash
build-manifest.json          # the list of {src, out} pairs to track
core/asyncapi.yaml            # "we own this schema" build path
core/generated/                 # committed output + core/generated/.build-hash
external/asyncapi.yaml        # "upstream owns this schema" build path
external/generated/             # committed output + external/generated/.build-hash
scripts/build-hash-lib.js     # hashing and drift-detection logic
scripts/write-build-hashes.js  # rebuilds any path with drift (per pair) + writes fresh hashes
scripts/check-build-drift.js  # reports build drift, no codegen
.github/workflows/build-freshness.yml  # hard-fails a PR if any path has drift
.husky/post-commit             # warns locally after a commit, never blocks
```

## Try it yourself

```bash
git init   # husky's "prepare" step needs a real git repo to attach hooks to
pnpm install

# Generates TS models for both paths and writes their .build-hash files
pnpm run build

# Passes -- no build drift
pnpm run check:drift

# Simulate forgetting to rebuild after a schema edit
echo "  # a change" >> external/asyncapi.yaml
pnpm run check:drift
```

`pnpm run build` skips any path without drift, so re-running it after nothing changed does no codegen at all. Before rebuilding a drifted path, it cleans out that path's `generated/` dir first, so stale files left over from a previous schema shape can't linger. Pass `--force`/`-f` to rebuild every path regardless of drift state:

```bash
pnpm run build --force
```

Expected output for the simulated case above:

```bash
⚠️  Build drift detected:

  external/generated (source: external)
    source, output, or lockfile changed since the last build

  Run pnpm build to resolve the drift.
```

Only `external` is reported — `core` is untouched and still passes. Fix it, and the check passes again:

```bash
pnpm run build
pnpm run check:drift
# ✅ No build drift detected.
```

## The two checks, and why they differ

- **CI (`.github/workflows/build-freshness.yml`)** is the actual gate. It hard-fails the PR if any path has drift — this is non-negotiable, since it's the last line of defense before drifted generated code merges.
- **Local (`.husky/post-commit`)** runs the identical check with `--warn-only`, so it prints the same warning but always exits `0`. It runs *after* the commit is created (a post-commit hook can't reject a commit that already exists), so it's purely an early nudge — if it warns, the fix is to rebuild and `git commit --amend` (or a follow-up commit) before pushing.

## Husky setup note

`pnpm install` only wires up the post-commit hook because `package.json` has a `"prepare": "husky"` script — that's what tells git to actually use `.husky/` as its hooks directory (`git config core.hooksPath`). Without running `pnpm install` at least once in a real git repo, the hook file exists on disk but git will never call it. This only matters the first time you set up the repo locally; it's a one-time step, not something each developer configures manually.
