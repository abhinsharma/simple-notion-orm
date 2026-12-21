import {
  NOTION_API_VERSION,
  createComment,
  createNotionClient,
  createdBy,
  defineTable,
  eq,
  files,
  getDatabasePage,
  getUser,
  groupEq,
  groupNeq,
  people,
  queryDataSource,
  searchPages,
  select,
  status,
  text,
  updateComment,
} from "simple-notion-orm";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import databaseQuery202612Fixture from "./fixtures/database-query-2026-12.json";
import pageSearchFixture from "./fixtures/page-search.json";
import { captureNextRequest } from "./request-capture";
import { server } from "./setup-msw";

const OLD_VERSION = "2026-03-11";
const TARGET_VERSION = "2026-12-01";
const DATA_SOURCE_ID = databaseQuery202612Fixture.dataSource.id;
const STATUS_GROUPS = new Set(["To-do", "In progress", "Complete"]);
const STATUS_OPTIONS = new Set(["Not started", "In review", "Done"]);
const ALL_PROPERTY_NAMES = new Set(Object.keys(databaseQuery202612Fixture.dataSource.properties));

function projectPageProperties(
  page: Record<string, unknown>,
  notionVersion: string | null,
  filterProperties: string[],
  strictSchema: boolean
): { status: number; body: Record<string, unknown> } {
  const properties = page.properties as Record<string, Record<string, unknown>>;

  if (filterProperties.length > 0) {
    const selected: Record<string, unknown> = {};
    for (const key of filterProperties) {
      if (key === "title") {
        const titleEntry = Object.entries(properties).find(([, value]) => value.type === "title");
        if (titleEntry) {
          selected[titleEntry[0]] = titleEntry[1];
        }
        continue;
      }

      if (key in properties) {
        selected[key] = properties[key];
      } else if (strictSchema && !ALL_PROPERTY_NAMES.has(key)) {
        return {
          status: 400,
          body: {
            object: "error",
            status: 400,
            code: "validation_error",
            message: `Property "${key}" does not exist in data source schema.`,
          },
        };
      }
    }
    return { status: 200, body: { ...page, properties: selected } };
  }

  if (notionVersion === TARGET_VERSION) {
    const titleOnly = Object.fromEntries(Object.entries(properties).filter(([, value]) => value.type === "title"));
    return { status: 200, body: { ...page, properties: titleOnly } };
  }

  return { status: 200, body: page };
}

function installVersionAwareHandlers() {
  server.use(
    http.get(`https://api.notion.com/v1/data_sources/${DATA_SOURCE_ID}`, () => HttpResponse.json(databaseQuery202612Fixture.dataSource)),

    http.post(`https://api.notion.com/v1/data_sources/${DATA_SOURCE_ID}/query`, async ({ request }) => {
      const version = request.headers.get("notion-version");
      const betaHeader = request.headers.get("notion-beta") ?? "";
      const hasGroupBeta = betaHeader.includes("status-group-filters-2026-10-06");
      const filterProperties = new URL(request.url).searchParams.getAll("filter_properties");
      const body = (await request.json()) as {
        filter?: {
          property?: string;
          status?: {
            equals?: string | string[];
            does_not_equal?: string | string[];
            group_equals?: string | string[];
            group_does_not_equal?: string | string[];
          };
        };
      };

      const statusFilter = body.filter?.status;
      if (statusFilter) {
        const usesGroupOperator = statusFilter.group_equals !== undefined || statusFilter.group_does_not_equal !== undefined;
        if (usesGroupOperator && version !== TARGET_VERSION && !hasGroupBeta) {
          return HttpResponse.json(
            {
              object: "error",
              status: 400,
              code: "validation_error",
              message: "Status group operators require Notion-Version 2026-12-01 or Notion-Beta: status-group-filters-2026-10-06.",
            },
            { status: 400 }
          );
        }

        let equalsValues: string[] = [];
        if (statusFilter.equals) {
          equalsValues = Array.isArray(statusFilter.equals) ? statusFilter.equals : [statusFilter.equals];
        }
        if ((version === TARGET_VERSION || hasGroupBeta) && equalsValues.some((v) => !STATUS_OPTIONS.has(v) && STATUS_GROUPS.has(v))) {
          return HttpResponse.json(
            {
              object: "error",
              status: 400,
              code: "validation_error",
              message: "Status equals matches option names only. Use group_equals for status groups.",
            },
            { status: 400 }
          );
        }
      }

      const projected = projectPageProperties(databaseQuery202612Fixture.page, version, filterProperties, true);
      if (projected.status !== 200) {
        return HttpResponse.json(projected.body, { status: projected.status });
      }

      return HttpResponse.json({
        object: "list",
        results: [projected.body],
        next_cursor: null,
        has_more: false,
        type: "page_or_database",
        page_or_database: {},
      });
    }),

    http.get(`https://api.notion.com/v1/pages/${databaseQuery202612Fixture.page.id}`, ({ request }) => {
      const filterProperties = new URL(request.url).searchParams.getAll("filter_properties");
      if (!filterProperties.length) {
        return HttpResponse.json(databaseQuery202612Fixture.page);
      }
      const projected = projectPageProperties(databaseQuery202612Fixture.page, request.headers.get("notion-version"), filterProperties, false);
      return HttpResponse.json(projected.body, { status: projected.status });
    }),

    http.patch(`https://api.notion.com/v1/pages/${databaseQuery202612Fixture.page.id}`, () => HttpResponse.json(databaseQuery202612Fixture.page)),

    http.post("https://api.notion.com/v1/search", ({ request }) => {
      const version = request.headers.get("notion-version");
      const filterProperties = new URL(request.url).searchParams.getAll("filter_properties");
      const results = pageSearchFixture.results.map(
        (page) => projectPageProperties(page as unknown as Record<string, unknown>, version, filterProperties, false).body
      );

      return HttpResponse.json({
        ...pageSearchFixture,
        results,
      });
    })
  );
}

async function createRichTable(notionVersion?: string) {
  const client = createNotionClient({ auth: "test-api-key", ...(notionVersion ? { notionVersion } : {}) });
  const table = await defineTable(
    "Tasks 2026-12-01",
    {
      name: text("Name").title(),
      stage: select("Stage").optional(),
      status: status("Status").optional(),
      owners: people("Owners").optional(),
      createdBy: createdBy("Created by").optional(),
      attachments: files("Files").optional(),
    },
    { dataSourceId: DATA_SOURCE_ID, client }
  );
  return { client, table };
}

describe("Notion API 2026-03-11 and 2026-12-01 compatibility", () => {
  it("exports 2026-12-01 as the target Notion API version and allows pinning 2026-03-11", async () => {
    installVersionAwareHandlers();
    expect(NOTION_API_VERSION).toBe(TARGET_VERSION);

    const defaultClient = createNotionClient({ auth: "test-api-key" });
    const pinnedClient = createNotionClient({ auth: "test-api-key", notionVersion: OLD_VERSION });

    const defaultReq = captureNextRequest((r) => r.url.includes(`/v1/data_sources/${DATA_SOURCE_ID}/query`));
    await queryDataSource(DATA_SOURCE_ID, { filter_properties: ["Name"] }, defaultClient);
    expect((await defaultReq).headers.get("notion-version")).toBe(TARGET_VERSION);

    const pinnedReq = captureNextRequest((r) => r.url.includes(`/v1/data_sources/${DATA_SOURCE_ID}/query`));
    await queryDataSource(DATA_SOURCE_ID, undefined, pinnedClient);
    expect((await pinnedReq).headers.get("notion-version")).toBe(OLD_VERSION);
  });

  it.each([OLD_VERSION, TARGET_VERSION])("select() requests declared columns and decodes full typed rows on %s", async (version) => {
    installVersionAwareHandlers();
    const { table } = await createRichTable(version);

    const captured = captureNextRequest((r) => r.url.includes(`/v1/data_sources/${DATA_SOURCE_ID}/query`));
    const result = await table.select();
    const req = await captured;

    expect(req.headers.get("notion-version")).toBe(version);
    expect(new URL(req.url).searchParams.getAll("filter_properties")).toEqual(["Name", "Stage", "Status", "Owners", "Created by", "Files"]);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.data).toEqual({
      name: "Upgrade to 2026-12-01",
      stage: { id: "obf_opt_todo", name: "Todo", color: "default" },
      status: { id: "obf_st_in_review", name: "In review", color: "blue" },
      // Decodes both a 2026-12-01 person with name: null and a permission group object.
      owners: [{ id: "obf_user_unnamed" }, { id: "obf_group_eng" }],
      createdBy: { id: "obf_user_unnamed" },
      attachments: [{ type: "external", name: "spec.pdf", url: "https://example.com/obf/spec.pdf" }],
    });
  });

  it("supports explicit filterProperties overrides and empty array opt-out on select()", async () => {
    installVersionAwareHandlers();
    const { table } = await createRichTable(TARGET_VERSION);

    const subsetReq = captureNextRequest((r) => r.url.includes(`/v1/data_sources/${DATA_SOURCE_ID}/query`));
    const subset = await table.select({ filterProperties: ["Name", "Status"] });
    expect(new URL((await subsetReq).url).searchParams.getAll("filter_properties")).toEqual(["Name", "Status"]);
    expect(subset.rows[0]?.data.name).toBe("Upgrade to 2026-12-01");
    expect(subset.rows[0]?.data.status).toEqual({ id: "obf_st_in_review", name: "In review", color: "blue" });
    expect(subset.rows[0]?.data.stage).toBeUndefined();

    const defaultTitleOnlyReq = captureNextRequest((r) => r.url.includes(`/v1/data_sources/${DATA_SOURCE_ID}/query`));
    const titleOnly = await table.select({ filterProperties: [] });
    expect(new URL((await defaultTitleOnlyReq).url).searchParams.getAll("filter_properties")).toEqual([]);
    expect(Object.keys(titleOnly.rows[0]!.page.properties)).toEqual(["Name"]);
    expect(titleOnly.rows[0]?.data.name).toBe("Upgrade to 2026-12-01");
    expect(titleOnly.rows[0]?.data.status).toBeUndefined();
  });

  it("omits filter_properties during internal ID lookup in predicate-based update() and archive()", async () => {
    installVersionAwareHandlers();
    const { table } = await createRichTable(TARGET_VERSION);

    const updateQuery = captureNextRequest((r) => r.url.includes(`/v1/data_sources/${DATA_SOURCE_ID}/query`));
    const updated = await table.update({ stage: { name: "Done" } }, { where: eq(table.columns.name, "Upgrade to 2026-12-01") });
    expect(new URL((await updateQuery).url).searchParams.getAll("filter_properties")).toEqual([]);
    expect(updated.data.status).toEqual({ id: "obf_st_in_review", name: "In review", color: "blue" });

    const archiveQuery = captureNextRequest((r) => r.url.includes(`/v1/data_sources/${DATA_SOURCE_ID}/query`));
    const archivedCount = await table.archive({ where: eq(table.columns.name, "Upgrade to 2026-12-01") });
    expect(new URL((await archiveQuery).url).searchParams.getAll("filter_properties")).toEqual([]);
    expect(archivedCount).toBe(1);
  });

  it("demonstrates low-level queryDataSource title-only default on 2026-12-01 vs full properties on 2026-03-11", async () => {
    installVersionAwareHandlers();
    const clientOld = createNotionClient({ auth: "test-api-key", notionVersion: OLD_VERSION });
    const clientNew = createNotionClient({ auth: "test-api-key", notionVersion: TARGET_VERSION });

    const oldRes = await queryDataSource(DATA_SOURCE_ID, undefined, clientOld);
    const oldPage = oldRes.results[0] as { properties: Record<string, unknown> };
    expect(Object.keys(oldPage.properties)).toContain("Status");

    const newDefaultRes = await queryDataSource(DATA_SOURCE_ID, undefined, clientNew);
    const newDefaultPage = newDefaultRes.results[0] as { properties: Record<string, unknown> };
    expect(Object.keys(newDefaultPage.properties)).toEqual(["Name"]);

    const newFilteredRes = await queryDataSource(DATA_SOURCE_ID, { filter_properties: ["Name", "Status"] }, clientNew);
    const newFilteredPage = newFilteredRes.results[0] as { properties: Record<string, unknown> };
    expect(Object.keys(newFilteredPage.properties).sort()).toEqual(["Name", "Status"]);
  });

  it("handles searchPages with filterProperties on 2026-12-01 and preserves the legacy client signature", async () => {
    installVersionAwareHandlers();
    const clientOld = createNotionClient({ auth: "test-api-key", notionVersion: OLD_VERSION });
    const clientNew = createNotionClient({ auth: "test-api-key", notionVersion: TARGET_VERSION });

    // Legacy 2-arg call on 2026-03-11 gets all properties.
    const oldSearch = await searchPages("Playground", clientOld);
    const oldDbPage = oldSearch.results[1] as { properties: Record<string, unknown> };
    expect(Object.keys(oldDbPage.properties)).toContain("PRD features");

    // Without filterProperties on 2026-12-01, pages contain only their title property.
    const newTitleOnly = await searchPages("Playground", clientNew);
    const newDbPage = newTitleOnly.results[1] as { properties: Record<string, unknown> };
    expect(Object.keys(newDbPage.properties)).toEqual(["Name"]);

    // With filterProperties on 2026-12-01, requested properties are returned.
    const captured = captureNextRequest((r) => r.method === "POST" && r.url.includes("/v1/search"));
    const newFiltered = await searchPages("Playground", { filterProperties: ["Name", "PRD features"], pageSize: 10, inTrash: false }, clientNew);
    const req = await captured;
    expect(new URL(req.url).searchParams.getAll("filter_properties")).toEqual(["Name", "PRD features"]);
    expect(req.body).toEqual({
      query: "Playground",
      filter: { property: "object", value: "page", in_trash: false },
      page_size: 10,
    });
    const filteredDbPage = newFiltered.results[1] as { properties: Record<string, unknown> };
    expect(Object.keys(filteredDbPage.properties).sort()).toEqual(["Name", "PRD features"]);
  });

  it("supports status group filters natively on 2026-12-01 and with beta header on 2026-03-11", async () => {
    installVersionAwareHandlers();
    const { table: tableNew } = await createRichTable(TARGET_VERSION);
    const { table: tableOld } = await createRichTable(OLD_VERSION);

    // On 2026-12-01, groupEq / groupNeq work without a beta header.
    const capturedNew = captureNextRequest((r) => r.url.includes(`/v1/data_sources/${DATA_SOURCE_ID}/query`));
    const groupRes = await tableNew.select({ where: groupEq(tableNew.columns.status, "In progress") });
    const reqNew = await capturedNew;
    expect(reqNew.headers.get("notion-beta")).toBeNull();
    expect((reqNew.body as { filter?: unknown }).filter).toEqual({
      property: "Status",
      status: { group_equals: "In progress" },
    });
    expect(groupRes.rows[0]?.data.status?.name).toBe("In review");

    // On 2026-12-01, passing a status group name to eq() is rejected by Notion.
    await expect(tableNew.select({ where: eq(tableNew.columns.status, "In progress") })).rejects.toThrow(/group_equals/);

    // On 2026-03-11 without the beta header, group_equals is rejected; with betas it succeeds.
    await expect(tableOld.select({ where: groupEq(tableOld.columns.status, "In progress") })).rejects.toThrow(/status-group-filters-2026-10-06/);

    const capturedOldBeta = captureNextRequest((r) => r.url.includes(`/v1/data_sources/${DATA_SOURCE_ID}/query`));
    await tableOld.select({
      where: groupNeq(tableOld.columns.status, ["Complete", "To-do"]),
      betas: ["status-group-filters-2026-10-06"],
    });
    const reqOldBeta = await capturedOldBeta;
    expect(reqOldBeta.headers.get("notion-beta")).toContain("status-group-filters-2026-10-06");
    expect((reqOldBeta.body as { filter?: unknown }).filter).toEqual({
      property: "Status",
      status: { group_does_not_equal: ["Complete", "To-do"] },
    });
  });

  it("supports v2 Markdown on comments across both versions and surfaces v1 rejection on 2026-12-01", async () => {
    server.use(
      http.post("https://api.notion.com/v1/comments", async ({ request }) => {
        const version = request.headers.get("notion-version");
        const body = (await request.json()) as { markdown?: string; markdown_version?: string };
        if (version === TARGET_VERSION && body.markdown_version === "v1") {
          return HttpResponse.json(
            { object: "error", status: 400, code: "validation_error", message: 'markdown_version "v1" is not supported on 2026-12-01.' },
            { status: 400 }
          );
        }
        return HttpResponse.json({
          object: "comment",
          id: "obf_comment_md",
          parent: { type: "page_id", page_id: "obf_page_1" },
          discussion_id: "obf_disc_1",
          created_time: "2026-12-01T00:00:00.000Z",
          last_edited_time: "2026-12-01T00:00:00.000Z",
          created_by: { object: "user", id: "obf_user_1" },
          rich_text: [],
        });
      }),
      http.patch("https://api.notion.com/v1/comments/:commentId", async ({ request }) => {
        const version = request.headers.get("notion-version");
        const body = (await request.json()) as { markdown?: string; markdown_version?: string };
        if (version === TARGET_VERSION && body.markdown_version === "v1") {
          return HttpResponse.json(
            { object: "error", status: 400, code: "validation_error", message: 'markdown_version "v1" is not supported on 2026-12-01.' },
            { status: 400 }
          );
        }
        return HttpResponse.json({
          object: "comment",
          id: "obf_comment_md",
          parent: { type: "page_id", page_id: "obf_page_1" },
          discussion_id: "obf_disc_1",
          created_time: "2026-12-01T00:00:00.000Z",
          last_edited_time: "2026-12-01T00:00:00.000Z",
          created_by: { object: "user", id: "obf_user_1" },
          rich_text: [],
        });
      }),
      http.patch("https://api.notion.com/v1/pages/:pageId/markdown", async ({ request }) => {
        const body = (await request.json()) as { type?: string };
        if (body.type === "replace_content_range") {
          return HttpResponse.json(
            { object: "error", status: 400, code: "validation_error", message: "replace_content_range is not supported on 2026-12-01." },
            { status: 400 }
          );
        }
        return HttpResponse.json({ object: "page_markdown", id: "obf_page_1", markdown: "## Action items\n- [ ] Ship 0.2.0", truncated: false });
      })
    );

    const clientOld = createNotionClient({ auth: "test-api-key", notionVersion: OLD_VERSION });
    const clientNew = createNotionClient({ auth: "test-api-key", notionVersion: TARGET_VERSION });

    // On 2026-03-11, explicit markdown_version: "v2" works.
    const oldCommentReq = captureNextRequest((r) => r.method === "POST" && r.url.includes("/v1/comments"));
    await createComment({ parent: { page_id: "obf_page_1" }, markdown: "Hello **v2**", markdown_version: "v2" }, clientOld);
    expect((await oldCommentReq).body).toMatchObject({ markdown: "Hello **v2**", markdown_version: "v2" });

    // On 2026-12-01, v2 is default when markdown_version is omitted; explicit v1 fails.
    const newCommentReq = captureNextRequest((r) => r.method === "PATCH" && r.url.includes("/v1/comments/"));
    await updateComment({ comment_id: "obf_comment_md", markdown: "Updated **v2**" }, clientNew);
    expect((await newCommentReq).body).toEqual({ markdown: "Updated **v2**" });

    await expect(updateComment({ comment_id: "obf_comment_md", markdown: "Legacy", markdown_version: "v1" }, clientNew)).rejects.toThrow(
      /markdown_version "v1"/
    );

    // Underlying client supports 2026-12-01 page markdown update_content and anchored insert_content positions.
    const updateMdReq = captureNextRequest((r) => r.method === "PATCH" && r.url.endsWith("/markdown"));
    await clientNew.pages.updateMarkdown({
      page_id: "obf_page_1",
      type: "insert_content",
      insert_content: {
        content: "- [ ] Ship 0.2.0",
        position: { type: "after_content", anchor: "## Action items" },
      },
    });
    expect((await updateMdReq).body).toEqual({
      type: "insert_content",
      insert_content: {
        content: "- [ ] Ship 0.2.0",
        position: { type: "after_content", anchor: "## Action items" },
      },
    });
  });

  it("handles null person names in user API and filterProperties in getDatabasePage", async () => {
    installVersionAwareHandlers();
    server.use(
      http.get("https://api.notion.com/v1/users/obf_user_unnamed", () =>
        HttpResponse.json({
          object: "user",
          id: "obf_user_unnamed",
          type: "person",
          name: null,
          avatar_url: null,
          person: { email: "unnamed@example.com" },
        })
      )
    );

    const clientNew = createNotionClient({ auth: "test-api-key", notionVersion: TARGET_VERSION });
    const user = await getUser("obf_user_unnamed", clientNew);
    expect(user.name).toBeNull();
    expect(user.type === "person" ? user.person.email : null).toBe("unnamed@example.com");

    const filteredPage = (await getDatabasePage(databaseQuery202612Fixture.page.id, ["Status"], clientNew)) as {
      properties: Record<string, unknown>;
    };
    expect(Object.keys(filteredPage.properties)).toEqual(["Status"]);
  });
});
