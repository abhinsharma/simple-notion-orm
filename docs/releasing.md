# Prepare a release

This guide covers validation and publication for version `0.2.0`.

## Validate the checkout

Use Node.js 24 and the pnpm version pinned in `package.json`. Start from a clean `main` checkout after CI passes.

```bash
pnpm install --frozen-lockfile
pnpm release:check
npm pack --dry-run
npm pack
```

`release:check` runs lint, formatting, type checking, tests, and a clean build. `prepack` rebuilds before producing the tarball. Inspect the package listing: it should contain `dist`, `README.md`, `CHANGELOG.md`, `LICENSE`, and `package.json`, with no `.env`, test fixtures, or local output.

Install `simple-notion-orm-0.2.0.tgz` into a separate temporary project. Verify a Node.js ESM import and TypeScript consumers with `moduleResolution: "nodenext"` and `"bundler"`, with `skipLibCheck: false`.

## Live API acceptance

Use disposable Notion pages and databases. Provide `NOTION_API_KEY` through the environment or an ignored `.env` file. Environment variables take precedence. A database for the examples needs `Name` as a title property and `Stage` as a select property.

```bash
TASKS_DATABASE_ID=<test-database-id> pnpm tsx examples/tasks-table.ts
TASKS_DATABASE_ID=<test-database-id> pnpm tsx examples/data-sources.ts
PAGE_ID=<test-page-id> pnpm tsx examples/page-content.ts
```

The page-content example leaves blocks and a comment on its test page. Archive that page afterward. Verify row creation, querying, updates, trash/restore, nested blocks, and relations on the selected data source.

For `0.2.0`, automated dual-version (`2026-03-11` and `2026-12-01`) fixture tests cover data source queries, `filter_properties`, search, status group filters, Markdown v2 comments/updates, nullable person names, and typed row decoding without touching personal Notion data. The [capability limits](./limitations.md) remain applicable.

## Publish

Publishing requires explicit authorization. Before each release, confirm that its version is unused on npm, date the changelog entry, and rerun validation on the exact commit to publish. Review the npm account and package contents, then publish using the repository's required pnpm installation. `prepublishOnly` runs `release:check` before publishing.

Create the `v0.2.0` tag and GitHub release only after npm publication succeeds. Verify installation by version from npm before announcing the release.
