# Build Hash

## The problem

This repo generates TypeScript models from AsyncAPI schemas using `@asyncapi/cli`, and the generated code is **committed to source control** alongside the schemas that produced it (common when downstream consumers need the types without running codegen themselves).

That creates one easy-to-make mistake: a developer edits a schema, forgets to re-run `pnpm run build`, and commits — leaving `generated/` silently out of sync with its source. Nothing about `git status` or a normal review flags this; the stale files just sit there until something downstream breaks in a confusing way.

We want a PR check that catches this. But we specifically **don't** want that check to run codegen itself — for real schemas, codegen can be slow, and a check that exists purely to catch a *forgotten* build shouldn't force every PR to pay that cost.

## The approach

Whenever `pnpm run build` runs, it also writes a snapshot into the corresponding `generated/` dir, as `generated/.build-hash`. That file is committed like any other generated artifact.

The snapshot is a per-file hash map (not just one combined hash), which matters for two reasons:

1. A cheap equality check ("does anything under this source dir differ
   from what was last built?") without running codegen.
2. When it *does* differ, the checker can name the exact file that
   changed, instead of only "something in this directory changed."

```json
{
  "combinedHash": "9cae0f7e5c2c...",
  "files": {
    "asyncapi.yaml": "df258bc3f4d6..."
  }
}
```

Worth calling out: the *resolution* for a mismatch is always the same regardless of which file changed — rebuild the whole source path and commit the result. The per-file diff doesn't change that action, it only makes the warning easier to read. That means it's genuinely optional: if per-file hashing ever becomes a performance concern (e.g. very large source dirs), it can be dropped in favor of a single combined hash per path with no loss of correctness — you'd lose the "changed `external/asyncapi.yaml`" detail in the warning, but the stale/fresh verdict and the fix required stay identical.

This repo has **two independent build paths**, checked separately:

| Path | Source | Generated | Represents |
| --- | --- | --- | --- |
| `core` | `core/*.yaml` | `core/generated/` | schemas we own |
| `external` | `external/*.yaml` | `external/generated/` | schemas an upstream service owns |

Each path's `src` dir can hold multiple top-level `*.yaml`/`*.yml` files (not just `asyncapi.yaml`) — every one of them gets generated into that path's `out` dir. Editing only `external/asyncapi.yaml` and forgetting to rebuild only flags the `external` path — `core` stays untouched and still passes. This scales to as many source/output pairs as needed by adding a line to `build-manifest.json`.

## How the hash is computed

`scripts/build-hash-lib.js` walks a source directory, sorts its files, and hashes each file's contents individually (SHA-256), keyed by its path relative to the source dir. It deliberately does **not** use `git write-tree`, even though that's git's built-in equivalent for this kind of thing — `write-tree` only reflects what's staged in the git *index*, not the actual working directory, so using it would mean silently `git add`-ing files as a side effect of what's supposed to be a read-only check. Hashing the filesystem directly avoids touching git state entirely, so this is safe to call at any point in a dev's workflow.

A source dir's own output dir (e.g. `core/generated`) is explicitly excluded from its snapshot — otherwise a directory's hash would include its own previously-written hash file, which is circular and would never stabilize.

The snapshot also folds in a hash of the root `pnpm-lock.yaml`. A dependency bump (e.g. a new `@asyncapi/cli` version) can change generated output even with unchanged schemas, so a lockfile change is treated like a change to every yaml file in every path — it forces a full rebuild of each path rather than being silently missed. A schema-only change, by contrast, only rebuilds the yaml file(s) that actually changed, keeping incremental builds cheap.

### If the custom hashing ever gets too slow

Since this reads every file's full bytes on every check, a large source dir could eventually make it worth switching to git's own tree hashing instead. The trade-off (see above) is that `write-tree` reads the index, so it requires staging first:

```bash
git add -A -- core          # stage current state of the path (index-only, no commit)
git write-tree --prefix=core  # hash of what's now staged under that path
```

That one command replaces the entire file-walk-and-hash loop in `currentSrcSnapshot`. The cost: it stages files as a side effect (fine in CI, worth knowing locally), and you'd lose the per-file diff — `write-tree` gives one hash for the whole tree, not a per-file breakdown, so the warning would go back to naming only the source dir, not the exact file that changed.

## What's in this repo

```bash
build-manifest.json          # the list of {src, out} pairs to track
core/asyncapi.yaml            # "we own this schema" build path
core/generated/                 # committed output + core/generated/.build-hash
external/asyncapi.yaml        # "upstream owns this schema" build path
external/generated/             # committed output + external/generated/.build-hash
scripts/build-hash-lib.js     # snapshotting, diffing, and staleness logic
scripts/write-build-hashes.js  # runs codegen (per pair, per changed yaml file) + writes fresh hashes
scripts/check-build-hashes.js # compares current vs stored snapshot, no codegen
.github/workflows/build-freshness.yml  # hard-fails a PR if anything is stale
.husky/post-commit             # warns locally after a commit, never blocks
```

## Try it yourself

```bash
git init   # husky's "prepare" step needs a real git repo to attach hooks to
pnpm install

# Generates TS models for both paths and writes their .build-hash files
pnpm run build

# Passes -- everything is fresh
pnpm run check:build

# Simulate forgetting to rebuild after a schema edit
echo "  # a change" >> external/asyncapi.yaml
pnpm run check:build
```

`pnpm run build` skips any path whose hash already matches, so re-running it after nothing changed does no codegen at all. Pass `--force`/`-f` to rebuild every path regardless of hash state:

```bash
pnpm run build --force
```

Expected output for the simulated case above:

```bash
⚠️  Out of date:

  external/generated (source: external)
    changed  external/asyncapi.yaml

  Run pnpm run build to refresh it.
```

Only `external` is reported — `core` is untouched and still passes. Fix it, and the check passes again:

```bash
pnpm run build
pnpm run check:build
# ✅ Generated output is up to date.
```

## The two checks, and why they differ

- **CI (`.github/workflows/build-freshness.yml`)** is the actual gate. It hard-fails the PR if any path is stale — this is non-negotiable, since it's the last line of defense before stale generated code merges.
- **Local (`.husky/post-commit`)** runs the identical check with `--warn-only`, so it prints the same warning but always exits `0`. It runs *after* the commit is created (a post-commit hook can't reject a commit that already exists), so it's purely an early nudge — if it warns, the fix is to rebuild and `git commit --amend` (or a follow-up commit) before pushing.

## Husky setup note

`pnpm install` only wires up the post-commit hook because `package.json` has a `"prepare": "husky"` script — that's what tells git to actually use `.husky/` as its hooks directory (`git config core.hooksPath`). Without running `pnpm install` at least once in a real git repo, the hook file exists on disk but git will never call it. This only matters the first time you set up the repo locally; it's a one-time step, not something each developer configures manually.
