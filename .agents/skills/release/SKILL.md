---
name: Release
description: Use when preparing or publishing a new Prefilo version - bumping the version, tagging, and checking the GitHub Release and its Chrome zip. Only maintainers can publish; ask before pushing a tag.
---

# Release a new version

Releases are published on GitHub Releases. Pushing a `v*` tag runs `.github/workflows/release.yml`, which builds
`prefilo-<version>-chrome.zip` and attaches it to a Release. The Chrome Web Store is not used.

A tag publishes a public release. Do not push one unless the maintainer asked for a release.

## Steps

1. **Pick the version.** Patch for fixes, minor for features, major for a change that breaks stored data or removes
   a feature.
2. **Bump it** in `extension/`:
   ```bash
   npm version <x.y.z> --no-git-tag-version
   ```
   This updates `package.json` and `package-lock.json`. The manifest version comes from `package.json`.
3. **Check everything locally:**
   ```bash
   npm run verify
   npm run test:e2e
   ```
4. **Update the docs** if behaviour, permissions or data handling changed: `README.md`, `PRIVACY.md`, `docs/`.
5. **Commit and push to `main`,** then wait for the CI workflow to pass on that commit.
6. **Tag and push the tag:**
   ```bash
   git tag -a v<x.y.z> -m "Prefilo <x.y.z>"
   git push origin v<x.y.z>
   ```
   The workflow fails if the tag and the `package.json` version differ.
7. **Confirm the release:**
   ```bash
   gh release view v<x.y.z> --json isDraft,assets -q '"draft=\(.isDraft) \(.assets[].name)"'
   ```
   Expect `draft=false` and `prefilo-<x.y.z>-chrome.zip`.

## Things that must hold

- Users update by replacing the unpacked folder, so their IndexedDB data carries over. A release must read data
  written by every earlier version. See rule 6 in `AGENTS.md`.
- The opt-in update check reads `releases/latest` from the GitHub API and compares versions numerically
  (`services/update-check.ts`). Tags must stay in the `vX.Y.Z` form.
- Do not delete or move a published tag. Fix mistakes with a new version.
