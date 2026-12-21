# Changelog

## 0.2.0 (2026-12-20)

This maintenance release moves the package to `@notionhq/client` 5.35 and Notion API version `2026-12-01`, keeping ORM row selection, search, status filters, and user/people codecs aligned with the December 2026 API changes while preserving public API compatibility where practical. The minor version goes up because `2026-12-01` changes default Notion API behavior for callers and `ComparisonOperator` gains status group operators.

### Breaking and caller changes

- Clients made by `createNotionClient` and `getNotionClient` now send `Notion-Version: 2026-12-01` (`NOTION_API_VERSION`). Pass `notionVersion: "2026-03-11"` to `createNotionClient` to pin the previous version.
- On `2026-12-01`, low-level `queryDataSource`, `queryDatabase`, and `searchPages` return only each page's title property unless you pass `filter_properties` (or `filterProperties` on `searchPages`). ORM `table.select` and `table.selectAll` automatically request all declared table columns via `filter_properties` so typed row decoding continues to work on both `2026-03-11` and `2026-12-01`.
- On `2026-12-01`, `eq` and `neq` on `status` columns match only status option names and stop falling back to status group names (a group name returns a `validation_error`). Switch status group filters to `groupEq` / `groupNeq`.
- `ComparisonOperator` now includes `"groupEq"` and `"groupNeq"`, so exhaustive switches over it need new cases.
- On `2026-12-01`, Markdown endpoints default to Notion-flavored Markdown (`v2`) and reject `markdown_version: "v1"` with a `validation_error`. This applies to `createComment` and `updateComment` as well as direct SDK calls to `pages.retrieveMarkdown`, `pages.updateMarkdown`, and `pages.create` with `markdown`. For direct SDK page Markdown edits, replace `replace_content_range` with `update_content` and replace ellipsis-based `insert_content.after` with `position: { type: "after_content" | "before_content", anchor }`.
- On `2026-12-01`, a person's `name` is `null` when no name is configured instead of falling back to their email or `"Anonymous"`. Callers reading `getUser`, `getSelf`, `listUsers`, or raw page properties should treat `name` as nullable and fall back to `person.email` or a custom string.
- On `2026-12-01`, writing more than one entry to a `files` or `people` property configured with a single-entry limit in Notion returns a `400 validation_error` on both `insert` and `update`. Send at most one entry for single-entry properties.
- Requires Node.js 22 or later (matching `@notionhq/client` 5.30+).

### Added

- `groupEq` and `groupNeq` query predicates for `status` group filters (`group_equals` and `group_does_not_equal`), plus support for non-empty arrays of option or group names on `status` predicates.
- `filterProperties` and `betas` options on `SelectOptions` (`table.select` and `table.selectAll`), and `betas` support via `QueryDataSourceOptions` on `queryDataSource` and `queryDatabase` (for opting into `status-group-filters-2026-10-06` when pinning `2026-03-11`).
- `SearchPagesOptions` overload on `searchPages(query, options?, client?)` supporting `filterProperties`, `sort`, `startCursor`, `pageSize`, and `inTrash`, while keeping `searchPages(query, client?)` compatible.
- Optional `filterProperties` overload on `getDatabasePage(pageId, filterProperties?, client?)`, keeping `getDatabasePage(pageId, client?)` compatible.
- Optional `missingProperties` (`"add" | "omit"`) option on `movePage`.
- `PeoplePropertyResponse` accepts permission group entries (`object: "group"`, added Dec 10, 2026) and nullable person names (`name?: string | null`).

### Changed

- Predicate-based `table.update`, `table.archive`, and `table.restore` omit `filter_properties` during their internal ID lookup query unless `filterProperties` is explicitly passed, avoiding unnecessary property computation on `2026-12-01`.
- Upgraded `@notionhq/client` to `^5.35.0` (bringing `2026-12-01` types, `filter_properties` on search, `betas`, `GroupObjectResponse` in `people`, `missing_properties` on `pages.move`, and `oauth.exchangeToken`; compatible with `5.35.2` path-parameter safety) and `zod` to `^4.6.7` (patching `GHSA-mrhx-c7xc-m3w5`).

### Out of scope (use the underlying Notion SDK)

- Page Markdown wrappers (`pages.retrieveMarkdown`, `pages.updateMarkdown`), internal connection token rotation (`oauth.exchangeToken`), table `merged_cells` transform fields, client-side enforcement of Notion single-entry `files`/`people` limits, views, file uploads, custom emojis, meeting-note queries, and agents remain unwrapped. Use `createNotionClient` and call the `@notionhq/client` methods directly.

## 0.1.0 (2026-10-10)

This release moves the package to `@notionhq/client` 5.27 and Notion API version `2026-03-11`, adds missing API and ORM features, and fixes several type bugs. The minor version goes up because of the breaking changes listed below.

### Breaking changes

- Clients made by `createNotionClient` and `getNotionClient` send `Notion-Version: 2026-03-11`. Pass `notionVersion` to `createNotionClient` to pin another version.
- Trash updates send `in_trash`. API version 2026-03-11 rejects `archived`. The `archived` option on `updatePage` and `updateDatabasePage` still works and is deprecated in favor of `inTrash`.
- Append requests send `position`. The `after` option still works and is sent as `position: { type: "after_block" }`.
- Media block factories take `{ type: "external", url }` or `{ type: "file_upload", id }`. The old `{ type: "file", url }` source built payloads that the API rejects.
- `RelationLinkConfig` is no longer generic. Relation maps take any table handle through the new `AnyTableHandle` type.
- `ComparisonOperator` includes the new operators, so exhaustive switches over it need new cases.

### Added

- `NOTION_API_VERSION` export and a `notionVersion` option on `createNotionClient`.
- Data source helpers: `getDataSource`, `createDataSource`, `updateDataSource`. `createDatabasePage` accepts `dataSourceId`.
- `defineTable` accepts `dataSourceId` to attach to one data source of a multi-source database. ORM inserts use the data source as the page parent, and `linkRelations` patches the table's own data source.
- `archiveDatabase` and `restoreDatabase`.
- `movePage`.
- `updateComment` and `deleteComment`.
- `getUser`, `getSelf`, and `listUsers`.
- `table.selectAll()` follows pagination cursors and returns every matching row. It throws when Notion reports that the query hit its result limit, and `select` results carry an `incomplete` flag for the same case.
- Query predicates `notContains`, `startsWith`, and `endsWith`. `contains` works for URL, email, phone number, and relation columns.
- Read-only `formula` and `rollup` column builders. `defineTable` can create a formula column from an expression.
- `buildHeadingBlock` supports level 4.
- Block transforms handle `heading_4`, `tab`, and `meeting_notes` blocks. The older `transcription` type maps to `meeting_notes`.
- `examples/` with runnable scripts. The test suite runs each one against mocked API responses.

### Fixed

- Standalone block conversion preserves nested children without a custom callback.
- The data-source example no longer requires user-list access, so it works with personal access tokens.
- `.default()` on column builders makes the column optional in the insert type. The runtime already filled in the default.
- `rel(table, "column")` compiles for tables made by `defineTable`. Relation keys used to resolve to `never`, and `addRelations` accepted any key.
- `updateBlock` accepts block content such as `paragraph` without a cast.
- `buildHeadingBlock` returns a type keyed by level, so the SDK request types accept it.
- Factories that take `children` infer the child block types, so nested factory blocks need no casts.
- Published type declarations resolve under `moduleResolution: "nodenext"`. They used to import SDK types through an extensionless deep path, which Node ESM resolution rejects.
- Documentation examples import from `simple-notion-orm` instead of internal path aliases, and several examples that did not type-check are corrected.

### Tooling

- TypeScript 7 (native compiler) for type checks and builds. The `typescript` package name points at `@typescript/typescript6` for typescript-eslint, which does not support TypeScript 7 yet.
- ESLint 10 with `eslint-plugin-import-x` and `@eslint-community/eslint-plugin-eslint-comments`, Vitest 5, MSW 3, Prettier 3.9, zod 4.6, dotenv 18, and pnpm 12.
- CI runs on Node 24 and adds a separate type check step.
- `release:check` runs lint, formatting, types, tests, and a clean build. Packing builds fresh output, and publishing runs the full check.
- Test discovery only includes source tests, so stale compiled tests in `dist` cannot break validation.
