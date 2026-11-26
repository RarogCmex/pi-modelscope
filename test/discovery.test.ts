import assert from "node:assert/strict";
import test, { describe, afterEach } from "node:test";
import type { RefreshModelsContext } from "@earendil-works/pi-ai";
import { CATALOG_BY_ID } from "../catalog.ts";
import { buildOverlay, fetchModelScopeModels, parseModelIds } from "../discovery.ts";
import { DEFAULT_BASE_URL } from "../models.ts";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

function makeContext(overrides: Partial<RefreshModelsContext> = {}): RefreshModelsContext {
  return {
    allowNetwork: true,
    signal: new AbortController().signal,
    publish: async () => true,
    ...overrides,
  } as RefreshModelsContext;
}

/** The exact live listing shape (anonymous GET /v1/models, 2026-11-26). */
const payload = (...ids: string[]) => ({
  object: "list",
  data: ids.map((id) => ({ id, object: "", owned_by: "system", created: 1785767088 })),
});

describe("parseModelIds", () => {
  test("reads the live 38-id listing verbatim", () => {
    const first = [
      "deepseek-ai/DeepSeek-V4-Flash-0731",
      "deepseek-ai/DeepSeek-V4-Pro",
      "Qwen/Qwen3.5-27B",
      "ZhipuAI/GLM-5.2",
    ];
    assert.deepEqual(parseModelIds(payload(...first)), first);
  });

  test("requires a full Owner/Name repo id", () => {
    assert.deepEqual(parseModelIds(payload("Qwen3.5-27B", "Owner/Name")), ["Owner/Name"]);
  });

  test("dedupes and trims", () => {
    assert.deepEqual(parseModelIds(payload("Owner/A", " Owner/A ", "Owner/A")), ["Owner/A"]);
  });

  test("drops future non-chat modalities", () => {
    assert.deepEqual(
      parseModelIds(
        payload(
          "Owner/Chat",
          "Owner/Qwen-Image-Edit",
          "Owner/whisper-v3",
          "Owner/bge-reranker",
          "Owner/CompassJudger-1",
        ),
      ),
      ["Owner/Chat"],
    );
  });

  test("keeps vision-language chat ids (text-only gating is a catalog decision)", () => {
    assert.deepEqual(parseModelIds(payload("Owner/InternVL3_5", "Owner/ERNIE-4.5-VL-28B")), [
      "Owner/InternVL3_5",
      "Owner/ERNIE-4.5-VL-28B",
    ]);
  });

  test("survives malformed payloads", () => {
    assert.deepEqual(parseModelIds(null), []);
    assert.deepEqual(parseModelIds({}), []);
    assert.deepEqual(parseModelIds({ data: "nope" }), []);
    assert.deepEqual(parseModelIds({ data: [null, 1, {}, { id: "" }] }), []);
  });
});

describe("buildOverlay", () => {
  test("keeps known ids out so curated windows/thinking win", () => {
    const known = ["Qwen/Qwen3.5-27B", "ZhipuAI/GLM-5.2"];
    assert.deepEqual(buildOverlay(known, DEFAULT_BASE_URL), []);
  });

  test("adds unknown ids with family-guessed windows and zero cost", () => {
    const overlay = buildOverlay(["Qwen/Qwen3.5-Next"], DEFAULT_BASE_URL);
    assert.equal(overlay.length, 1);
    assert.equal(overlay[0].id, "Qwen/Qwen3.5-Next");
    assert.equal(overlay[0].api, "openai-responses");
    assert.equal(overlay[0].contextWindow, 262_144);
    assert.deepEqual(overlay[0].cost, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
    assert.equal(CATALOG_BY_ID.has("Qwen/Qwen3.5-Next"), false);
  });
});

describe("fetchModelScopeModels", () => {
  test("returns an anonymous overlay from the live listing", async () => {
    let requestedUrl = "";
    let authHeader: string | null = null;
    globalThis.fetch = (async (input: any, init: any) => {
      requestedUrl = String(input);
      authHeader = init?.headers?.Authorization ?? null;
      return new Response(JSON.stringify(payload("Qwen/Qwen3.5-Next")), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;
    const models = await fetchModelScopeModels(DEFAULT_BASE_URL, makeContext());
    assert.deepEqual(models.map((m) => m.id), ["Qwen/Qwen3.5-Next"]);
    // The listing is public and unscoped: no credential is attached.
    assert.equal(requestedUrl, `${DEFAULT_BASE_URL}/models`);
    assert.equal(authHeader, null);
  });

  test("never throws — a failed listing degrades to the curated baseline", async () => {
    globalThis.fetch = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    assert.deepEqual(await fetchModelScopeModels(DEFAULT_BASE_URL, makeContext()), []);

    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    assert.deepEqual(await fetchModelScopeModels(DEFAULT_BASE_URL, makeContext()), []);
  });

  test("is inert when network access is disallowed or the signal is aborted", async () => {
    globalThis.fetch = (async () => {
      throw new Error("must not be called");
    }) as unknown as typeof fetch;
    assert.deepEqual(
      await fetchModelScopeModels(DEFAULT_BASE_URL, makeContext({ allowNetwork: false })),
      [],
    );
    const aborted = new AbortController();
    aborted.abort();
    assert.deepEqual(
      await fetchModelScopeModels(DEFAULT_BASE_URL, makeContext({ signal: aborted.signal })),
      [],
    );
  });
});
