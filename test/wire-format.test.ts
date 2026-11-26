/**
 * Wire-format tests.
 *
 * These drive pi's real adapters — the same `openAICompletionsApi()` /
 * `openAIResponsesApi()` factories `index.ts` registers — and capture the
 * request body through `onPayload`. Nothing touches the network: `fetch` is
 * replaced with a stub that records the URL and throws.
 *
 * This is the test that matters most, because every compat flag in `models.ts`
 * exists to change these bytes and a wrong guess fails only at runtime against
 * a metered gateway.
 */

import assert from "node:assert/strict";
import test, { describe, afterEach } from "node:test";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { openAIResponsesApi } from "@earendil-works/pi-ai/api/openai-responses.lazy";
import type {
  Context,
  Model,
  ThinkingLevel,
  Tool,
  TranscriptContext,
} from "@earendil-works/pi-ai";
import { normalizeContext } from "@earendil-works/pi-ai";
// pi 1.6.1: pi-ai no longer re-exports TypeBox; the builder comes from the
// host's bundled `typebox` (linked by scripts/link-pi.mjs).
import { Type } from "typebox";
import { CATALOG_BY_ID } from "../catalog.ts";
import {
  buildModels,
  DEFAULT_BASE_URL,
  entryToModel,
  resolveSurface,
  SURFACE_ENV_VAR,
} from "../models.ts";

const api = openAICompletionsApi();
const responsesApi = openAIResponsesApi();

const weatherTool: Tool = {
  name: "get_weather",
  description: "Look up the weather for a city.",
  parameters: Type.Object({ city: Type.String({ description: "City name" }) }),
};

const realSurface = process.env[SURFACE_ENV_VAR];
afterEach(() => {
  requestedUrl = undefined;
  if (realSurface === undefined) delete process.env[SURFACE_ENV_VAR];
  else process.env[SURFACE_ENV_VAR] = realSurface;
});

function context(overrides: Partial<Context> = {}): TranscriptContext {
  return normalizeContext({
    systemPrompt: "You are pi, a coding agent.",
    messages: [{ role: "user", content: "Say hi.", timestamp: Date.now() }],
    ...overrides,
  });
}

let requestedUrl: string | undefined;

/**
 * Run a stream to its (expected) failure and return the body it would have
 * sent. The body is JSON round-tripped on purpose: pi assigns several fields
 * the literal value `undefined`, so a `key in body` check would lie about the
 * wire bytes.
 */
async function captureChat(
  target: Model<"openai-completions">,
  options: { reasoning?: ThinkingLevel; maxTokens?: number; tools?: Tool[] } = {},
): Promise<Record<string, any>> {
  let payload: Record<string, any> | undefined;
  const blocked = new Error("network blocked by test");

  const stream = api.streamSimple(target, context({ tools: options.tools }), {
    apiKey: "ms_test",
    reasoning: options.reasoning,
    maxTokens: options.maxTokens ?? 2048,
    onPayload: (body) => {
      payload = body as Record<string, any>;
      return undefined;
    },
    fetch: ((url: any) => {
      requestedUrl = String(url);
      throw blocked;
    }) as unknown as typeof fetch,
  });

  for await (const event of stream) {
    if (event.type === "error" || event.type === "done") break;
  }

  assert.ok(payload, "adapter never built a request payload");
  return JSON.parse(JSON.stringify(payload));
}

async function captureResponses(
  target: Model<"openai-responses">,
  options: { reasoning?: ThinkingLevel; maxTokens?: number } = {},
): Promise<Record<string, any>> {
  let payload: Record<string, any> | undefined;
  const blocked = new Error("network blocked by test");

  const stream = responsesApi.streamSimple(target, context(), {
    apiKey: "ms_test",
    reasoning: options.reasoning,
    maxTokens: options.maxTokens ?? 2048,
    onPayload: (body) => {
      payload = body as Record<string, any>;
      return undefined;
    },
    fetch: ((url: any) => {
      requestedUrl = String(url);
      throw blocked;
    }) as unknown as typeof fetch,
  });

  for await (const event of stream) {
    if (event.type === "error" || event.type === "done") break;
  }

  assert.ok(payload, "responses adapter never built a request payload");
  return JSON.parse(JSON.stringify(payload));
}

function chatModel(id: string): Model<"openai-completions"> {
  const entry = CATALOG_BY_ID.get(id);
  assert.ok(entry, `${id} missing from catalog`);
  const built = entryToModel(entry, DEFAULT_BASE_URL, "openai-completions");
  assert.equal(built.api, "openai-completions", id);
  return built as Model<"openai-completions">;
}

describe("chat-completions request shape", () => {
  test("posts to the /v1 chat completions endpoint", async () => {
    await captureChat(chatModel("Qwen/Qwen3.5-27B"));
    assert.equal(requestedUrl, "https://api-inference.modelscope.cn/v1/chat/completions");
  });

  test("uses max_tokens, not max_completion_tokens (the ignored field)", async () => {
    const body = await captureChat(chatModel("Qwen/Qwen3.5-27B"), { maxTokens: 4096 });
    assert.equal(body.max_tokens, 4096);
    assert.equal("max_completion_tokens" in body, false);
  });

  test("never sends fields the gateway does not document", async () => {
    const body = await captureChat(chatModel("Qwen/Qwen3.5-27B"), { tools: [weatherTool] });
    for (const field of ["store", "prompt_cache_retention", "prompt_cache_key", "priority"]) {
      assert.equal(field in body, false, `${field} should not be sent`);
    }
  });

  test("asks for streaming usage so token accounting works", async () => {
    const body = await captureChat(chatModel("Qwen/Qwen3.5-27B"));
    assert.equal(body.stream, true);
    assert.deepEqual(body.stream_options, { include_usage: true });
  });

  test("uses the system role, not developer", async () => {
    const body = await captureChat(chatModel("Qwen/Qwen3.5-27B"));
    assert.equal(body.messages[0].role, "system");
    assert.equal(body.messages[0].content, "You are pi, a coding agent.");
    assert.equal(body.messages.some((m: any) => m.role === "developer"), false);
  });

  test("sends plain function tools without the strict flag", async () => {
    const body = await captureChat(chatModel("Qwen/Qwen3.5-27B"), { tools: [weatherTool] });
    assert.equal(body.tools.length, 1);
    const fn = body.tools[0].function;
    assert.equal(fn.name, "get_weather");
    assert.deepEqual(fn.parameters.properties.city, { type: "string", description: "City name" });
    assert.equal("strict" in fn, false);
  });
});

describe("thinking bytes per family", () => {
  test("Qwen toggle: off → enable_thinking=false, every positive level → true and identical", async () => {
    const off = await captureChat(chatModel("Qwen/Qwen3.5-27B"));
    assert.equal(off.enable_thinking, false);
    assert.equal("reasoning_effort" in off, false);

    const positive: Record<string, any>[] = [];
    for (const level of ["minimal", "low", "medium", "high", "xhigh", "max"] as ThinkingLevel[]) {
      const body = await captureChat(chatModel("Qwen/Qwen3.5-27B"), { reasoning: level });
      assert.equal(body.enable_thinking, true, level);
      assert.equal("reasoning_effort" in body, false, `${level} must not leak an effort token`);
      positive.push(body);
    }
    for (const body of positive) assert.deepEqual(body, positive[0]);
  });

  test("DeepSeek/GLM effort: mapped tokens only, off → none, no pi-internal name leaks", async () => {
    const legal = new Set(["none", "minimal", "low", "medium", "high", "xhigh", "max"]);
    for (const id of ["deepseek-ai/DeepSeek-V4-Pro-0813", "ZhipuAI/GLM-5.2"]) {
      const off = await captureChat(chatModel(id));
      assert.equal(off.reasoning_effort, "none", `${id} off`);
      assert.equal("enable_thinking" in off, false, `${id} must not get the Qwen toggle`);
      for (const level of ["minimal", "low", "medium", "high", "xhigh", "max"] as ThinkingLevel[]) {
        const body = await captureChat(chatModel(id), { reasoning: level });
        const effort = body.reasoning_effort as string;
        assert.ok(legal.has(effort), `${id} ${level} sent illegal ${effort}`);
        assert.equal(typeof effort, "string");
      }
    }
  });

  test("unmeasured families send no thinking parameters at all", async () => {
    const body = await captureChat(chatModel("MiniMax/MiniMax-M3"), { reasoning: "high" });
    for (const field of ["enable_thinking", "reasoning_effort", "thinking_budget", "thinking"]) {
      assert.equal(field in body, false, field);
    }
  });
});

describe("Create Responses surface (Qwen3.5)", () => {
  function responsesModel(id: string): Model<"openai-responses"> {
    return entryToModel(CATALOG_BY_ID.get(id)!, DEFAULT_BASE_URL, resolveSurface()) as Model<"openai-responses">;
  }

  test("posts to /v1/responses, not chat/completions", async () => {
    const body = await captureResponses(responsesModel("Qwen/Qwen3.5-27B"));
    assert.match(requestedUrl ?? "", /\/responses$/);
    assert.doesNotMatch(requestedUrl ?? "", /chat\/completions/);
    assert.equal(body.model, "Qwen/Qwen3.5-27B");
    assert.equal("messages" in body, false);
    assert.equal(body.stream, true);
  });

  test("uses max_output_tokens and translates the toggle to the none/high ladder", async () => {
    const off = await captureResponses(responsesModel("Qwen/Qwen3.5-27B"), { maxTokens: 512 });
    assert.equal(off.max_output_tokens, 512);
    assert.equal(off.reasoning.effort, "none");

    const high = await captureResponses(responsesModel("Qwen/Qwen3.5-27B"), {
      reasoning: "high",
      maxTokens: 512,
    });
    assert.equal(high.reasoning.effort, "high");
    // The toggle has no budget knob; pi must not invent one.
    assert.equal("thinking_budget" in high, false);
    assert.equal("enable_thinking" in high, false);
  });
});

describe("catalog-wide chat audit", () => {
  test("every id produces a sendable body with the right model and no leaked level names", async () => {
    const models = buildModels(DEFAULT_BASE_URL, "openai-completions");
    // 38 in CATALOG, but 3 are pickerExclude (image/judge) — picker sees 35.
    assert.equal(models.length, 35);
    for (const model of models) {
      for (const level of [undefined, "low", "high", "max"] as (ThinkingLevel | undefined)[]) {
        const body = await captureChat(model as Model<"openai-completions">, {
          reasoning: level,
          maxTokens: 1024,
          tools: [weatherTool],
        });
        assert.equal(body.model, model.id, "model id must be passed through verbatim");
        assert.equal(body.max_tokens, 1024);
        assert.equal("thinking" in body, false, `${model.id}: no thinking:{type} object`);
        assert.equal("chat_template_kwargs" in body, false, model.id);
        const effort = body.reasoning_effort;
        if (typeof effort === "string") {
          assert.ok(
            ["none", "minimal", "low", "medium", "high", "xhigh", "max"].includes(effort),
            `${model.id} leaked effort ${effort}`,
          );
        }
      }
    }
  });
});
