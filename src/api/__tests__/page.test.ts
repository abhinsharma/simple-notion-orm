import { buildParagraphBlock } from "@/factories/blocks";
import { buildTitleProperty } from "@/factories/properties/page";
import { textToRichText } from "@/utils/richtext";
import type { AppendBlockChildrenParameters } from "@notionhq/client/build/src/api-endpoints.js";
import { describe, it, expect } from "vitest";
import { server } from "../../../tests/setup-msw";
import { captureNextRequest } from "../../../tests/request-capture";
import { getPage, createPage, updatePage, archivePage, restorePage, searchPages, movePage } from "../page";

type RecordedRequest = {
  url: string;
  method: string;
  body: unknown;
};

function recordRequests(predicate: (request: Request) => boolean) {
  const captured: Array<Promise<RecordedRequest>> = [];

  const listener = ({ request }: { request: Request }) => {
    if (!predicate(request)) {
      return;
    }

    const clone = request.clone();
    captured.push(
      clone
        .json()
        .catch(() => undefined)
        .then((body) => ({ url: request.url, method: request.method, body }))
    );
  };

  server.events.on("request:start", listener);

  return async () => {
    server.events.removeListener("request:start", listener);
    return Promise.all(captured);
  };
}

describe("getPage", () => {
  it("should successfully retrieve a page by ID", async () => {
    const pageId = "obf_id_46";

    const result = await getPage(pageId);

    expect(result.object).toBe("page");
    expect(result.id).toBeDefined();
    expect(result.properties.title).toBeDefined();
  });
});

describe("createPage", () => {
  it("should successfully create a page", async () => {
    const result = await createPage({
      parentId: "obf_id_46",
      properties: {
        title: buildTitleProperty("Playground example 2025-10-19T22:52:39.286Z"),
      },
    });

    expect(result.object).toBe("page");
    expect(result.id).toBeDefined();
    expect(result.parent.type).toBe("page_id");
  });
});

describe("updatePage", () => {
  it("should successfully update a page", async () => {
    const pageId = "obf_id_74";

    const result = await updatePage({
      pageId,
      properties: {
        title: buildTitleProperty("Updated playground 2025-10-19T22:52:39.621Z"),
      },
    });

    expect(result.object).toBe("page");
    expect(result.id).toBeDefined();
  });

  it("should append content when requested", async () => {
    const pageId = "obf_id_74";
    const children: AppendBlockChildrenParameters["children"] = [buildParagraphBlock(textToRichText("Append content"))];
    const stopRecording = recordRequests((request) => request.url.includes("/v1/blocks/") || request.url.includes("/v1/pages/"));

    const result = await updatePage({
      pageId,
      append: {
        children,
      },
    });

    const requests = await stopRecording();
    const appendRequest = requests.find((request) => request.url.includes("/v1/blocks/") && request.url.includes("/children"));
    const fetchRequest = requests.find((request) => request.method === "GET" && request.url.includes(`/v1/pages/${pageId}`));

    expect(result.object).toBe("page");
    expect(appendRequest).toBeDefined();
    expect(fetchRequest).toBeDefined();
    expect(appendRequest!.method).toBe("PATCH");
    expect(new URL(appendRequest!.url).pathname).toBe(`/v1/blocks/${pageId}/children`);
  });
});

describe("archivePage", () => {
  it("should successfully archive a page", async () => {
    const pageId = "obf_id_74";

    const result = await archivePage(pageId);

    expect(result.object).toBe("page");
    expect(result.in_trash).toBe(true);
  });

  it("maps the deprecated archived flag to in_trash", async () => {
    const pageId = "obf_id_74";

    const result = await updatePage({ pageId, archived: true });

    expect(result.in_trash).toBe(true);
  });
});

describe("restorePage", () => {
  it("should successfully restore a page", async () => {
    const pageId = "obf_id_74";

    const result = await restorePage(pageId);

    expect(result.object).toBe("page");
    expect(result.in_trash).toBe(false);
  });
});

describe("searchPages", () => {
  it("should successfully search for pages", async () => {
    const query = "Playground";

    const result = await searchPages(query);

    expect(result.object).toBe("list");
    expect(result.results).toBeInstanceOf(Array);
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.results[0].object).toBe("page");
  });

  it("forwards filterProperties and pagination options", async () => {
    const captured = captureNextRequest((request) => request.method === "POST" && request.url.includes("/v1/search"));

    await searchPages("Playground", { filterProperties: ["title", "Status"], pageSize: 5, inTrash: false });

    const { url, body } = await captured;
    expect(new URL(url).searchParams.getAll("filter_properties")).toEqual(["title", "Status"]);
    expect(body).toEqual({
      query: "Playground",
      filter: { property: "object", value: "page", in_trash: false },
      page_size: 5,
    });
  });
});

describe("movePage", () => {
  it("moves a page into a data source", async () => {
    const captured = captureNextRequest((request) => request.method === "POST" && request.url.endsWith("/move"));

    const result = await movePage({ pageId: "obf_id_74", parent: { dataSourceId: "obf_id_3" } });

    const { url, body } = await captured;
    expect(url).toContain("/v1/pages/obf_id_74/move");
    expect(body).toEqual({ parent: { type: "data_source_id", data_source_id: "obf_id_3" } });
    expect(result.object).toBe("page");
  });

  it("moves a page under another page", async () => {
    const captured = captureNextRequest((request) => request.method === "POST" && request.url.endsWith("/move"));

    await movePage({ pageId: "obf_id_74", parent: { pageId: "obf_parent" } });

    const { body } = await captured;
    expect(body).toEqual({ parent: { type: "page_id", page_id: "obf_parent" } });
  });

  it("forwards missingProperties when moving into a data source", async () => {
    const captured = captureNextRequest((request) => request.method === "POST" && request.url.endsWith("/move"));

    await movePage({ pageId: "obf_id_74", parent: { dataSourceId: "obf_id_3" }, missingProperties: "omit" });

    const { body } = await captured;
    expect(body).toEqual({ parent: { type: "data_source_id", data_source_id: "obf_id_3" }, missing_properties: "omit" });
  });
});
