# Preparing a release

Use this checklist when the owner requests a release. Preparing or merging the version bump does not publish it; the owner cuts the GitHub release.

## Determining the Version

If the owner specifies a version number (e.g., "bump to 0.4.0") or bump type (major/minor/patch), use that. Otherwise:

1. Find the current version in `package.json`
2. Fetch tags from remote: `git fetch origin --tags`
3. Get commits since last release: `git log v<current>..HEAD --oneline`
4. **Read the actual diffs** - don't rely solely on commit messages:
   - `git diff v<current>..HEAD -- src/ assets/` for source and packaged-guidance changes
5. Apply semver:
   - **patch** (0.0.x): Bug fixes, dependency updates, and compatibility updates with no breaking changes
   - **minor** (0.x.0): New features, new commands, non-breaking enhancements
   - **major** (x.0.0): Breaking changes to plugin API or behavior

## Files to Update

1. **`package.json`** - Update `"version"` field
2. **`CHANGELOG.md`**:
   - Move content from `## [Unreleased]` to new version section
   - Add new version heading: `## [X.Y.Z]`
   - Update `[unreleased]` compare link at bottom to compare from new version
   - Add new version release link at the end of the reference links list
3. **`README.md`** - Update version in the installation example JSON (also the options example in `docs/user-guide.md`)

## Qualification evidence retention

Before cutting the release, update [compatibility evidence](compatibility-evidence.md) to list only the original validations needed for the stable release being prepared. Record exact tested configurations and exclusions; replace a receipt only when a newer validation covers the same claim. Keep receipts at immutable Git revisions, not as duplicate reports in the live `docs/` tree. Remove superseded drafts, reviews, and reports from the live tree and repair affected links and docs checks. Keep active runbooks, collector inputs, and actionable upgrade notes.

## Commit Convention

Use this exact format:
```
:bookmark: bump version X.Y.Z -> A.B.C
```

## Checklist

- [ ] Version and installation examples agree
- [ ] Current qualification evidence reconciled and superseded artifacts removed
- [ ] CHANGELOG has actual changes listed (not empty)
- [ ] CHANGELOG links point to correct versions
- [ ] Single commit with all version bump changes
- [ ] The owner cuts the GitHub release after merge
