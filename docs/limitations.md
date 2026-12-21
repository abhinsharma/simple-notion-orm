# Capability limits in 0.2.0

These limits describe the current implementation. They do not prevent releasing the supported API.

## Queries and mutations

`selectAll` follows all available cursors. If Notion reports that a query is incomplete, it throws rather than return an apparently complete result. Add a narrower filter before retrying.

Predicate-based `update`, `archive`, and `restore` select a single page, at most 100 rows. `update` changes one row unless `many: true` or multiple explicit `pageIds` are supplied. Use `selectAll` to collect IDs before a larger mutation. Supply explicit IDs to restore trashed pages.

Typed predicates do not cover formula/rollup results or relative date ranges. Use `rawFilter` for those, and `rawSorts` for timestamp sorts without a column.

## Relations and computed properties

Notion page responses can truncate relation and people arrays. The ORM currently decodes the returned values without requesting additional property pages. `populate` fetches related pages only for the references already present.

Relation population changes values at runtime; its TypeScript return type still reflects the declared relation references. Validate populated fields before relying on them.

Formula and rollup values are read-only. Creating a formula needs an expression. Create rollup properties separately after linking their relation, then attach a `rollup` column to the existing schema.

## Files, property limits, and newer APIs

Media block factories accept existing Notion upload IDs. The package does not orchestrate file uploads, and the `files` column cannot write upload IDs.

On Notion API version `2026-12-01`, writing more than one entry to a `files` or `people` property limited to one entry in Notion returns a `400 validation_error` on both `insert` and `update`. The ORM does not validate single-entry limits client-side; callers must pass at most one entry for single-entry properties.

`people` columns decode users and permission groups to `{ id }` without fetching full user profiles. Callers inspecting `user.name` from `getUser`, `getSelf`, `listUsers`, or raw page payloads on `2026-12-01` must handle `null` names (falling back to `person.email` or a custom label).

Place, verification, button, location, and last-visited properties do not have ORM column builders. Several newer SDK endpoints and fields also have no wrapper, including page templates, locking, page markdown (`pages.retrieveMarkdown` / `pages.updateMarkdown`), internal token rotation (`oauth.exchangeToken`), table `merged_cells` metadata, views, custom emojis, meeting-note queries, and agents. Use `createNotionClient` and the underlying `@notionhq/client` SDK for these endpoints. On `2026-12-01`, direct Markdown calls must use `v2` (omit `markdown_version` or pass `"v2"`), use `update_content` instead of `replace_content_range`, and use `position: { type: "after_content" | "before_content", anchor }` for anchored inserts.

## Token permissions

Personal access tokens cannot list workspace users. `getSelf` can retrieve the token's identity. `listUsers` requires an integration token with user information capabilities. See [Notion's user-list documentation](https://developers.notion.com/reference/get-users).
