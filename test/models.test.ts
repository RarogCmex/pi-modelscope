import assert from "node:assert/strict";
import test, { describe, afterEach } from "node:test";
import {
  clampThinkingLevel,
  getSupportedThinkingLevels,
  type ModelThinkingLevel,
  type OpenAICompletionsCompat,
} from "@earendil-works/pi-ai";
import { CATALOG, CATALOG_BY_ID } from "../catalog.ts";
import {
  buildModels,
  CHAT_COMPAT,
  DEFAULT_BASE_URL,
  entryToModel,
  guessApi,
  guessThinking,
  guessWindows,
  PROVIDER_ID,
  resolveSurface,
  RESPONSES_COMPAT,
  SURFACE_ENV_VAR,
  UNKNOWN_MODEL_DEFAULTS,
  unknownModelToModel,
} from "../models.ts";

const realSurface = process.env[SURFACE_ENV_VAR];
afterEach(() => {
  if (realSurface === undefined) delete process.env[SURFACE_ENV_VAR];
  else process.env[SURFACE_ENV_VAR] = realSurface;
});

/** Narrow a chat model's compat block (pi unions it with the responses shape). */
function chatCompat(id: string): OpenAICompletionsCompat {
  const model = entryToModel(CATALOG_BY_ID.get(id)!, DEFAULT_BASE_URL, "openai-completions");
  assert.equal(model.api, "openai-completions");
  return model.compat as OpenAICompletionsCompat;
}

describe("currency / cost", () => {
  test("every model publishes zero cost — Magicube has no FX rate", () => {
    for (const model of buildModels(DEFAULT_BASE_URL)) {
      assert.deepEqual(model.cost, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
      assert.equal(model.promptCache, undefined, `${model.id}: promptCache must stay undeclared`);
    }
  });
});

describe("catalog -> Model", () => {
  test("registers the live roster under modelscope on the injected base url", () => {
    const models = buildModels(DEFAULT_BASE_URL);
    assert.equal(models.length, CATALOG.filter((e) => !e.pickerExclude).length);
    for (const model of models) {
      assert.equal(model.provider, PROVIDER_ID);
      assert.equal(model.baseUrl, DEFAULT_BASE_URL);
      assert.equal(model.id.includes("/"), true, "full repo ids are kept verbatim");
      const entry = CATALOG.find((e) => e.id === model.id)!;
      assert.equal(model.reasoning, entry.thinking.kind !== "none");
    }
  });

  test("pins the chat compat flags the gateway measured", () => {
    const compat = chatCompat("Qwen/Qwen3.5-27B");
    assert.equal(compat.maxTokensField, "max_tokens");
    assert.equal(compat.thinkingFormat, "qwen");
    assert.equal(compat.supportsReasoningEffort, false);
    assert.equal(compat.supportsDeveloperRole, false);
    assert.equal(compat.supportsStore, false);
    assert.equal(compat.supportsStrictMode, false);
    assert.equal(compat.supportsLongCacheRetention, false);
    // Not disabled: pi-ai's resolved defaults keep token accounting and stop reasons.
    assert.notEqual(compat.supportsUsageInStreaming, false);
    assert.notEqual(compat.supportsFinishReason, false);
  });

  test("an unmeasured family gets no thinking control at all", () => {
    const model = entryToModel(CATALOG_BY_ID.get("MiniMax/MiniMax-M3")!, DEFAULT_BASE_URL, "openai-completions");
    assert.equal(model.reasoning, false);
    assert.equal(model.thinkingLevelMap, undefined);
    assert.equal(chatCompat("MiniMax/MiniMax-M3").supportsReasoningEffort, false);
  });

  test("DeepSeek/GLM carry the full legal effort ladder", () => {
    for (const id of ["deepseek-ai/DeepSeek-V4-Pro-0813", "ZhipuAI/GLM-5.2"]) {
      const model = entryToModel(CATALOG_BY_ID.get(id)!, DEFAULT_BASE_URL, "openai-completions");
      assert.equal(model.reasoning, true);
      assert.equal(chatCompat(id).supportsReasoningEffort, true);
      assert.equal(model.thinkingLevelMap?.off, "none");
      assert.equal(model.thinkingLevelMap?.max, "max");
    }
  });

  test("Qwen3.5 / 3.8 / 4 are routed to Responses by default, with the effort ladder as vocabulary", () => {
    for (const id of ["Qwen/Qwen3.5-27B", "Qwen/Qwen3.8-27B", "Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-V4-Pro-0813"]) {
      const model = entryToModel(CATALOG_BY_ID.get(id)!, DEFAULT_BASE_URL);
      assert.equal(model.api, "openai-responses", id);
      assert.equal(model.reasoning, true, id);
      assert.equal(model.thinkingLevelMap?.off, "none", id);
      assert.equal(model.compat && "supportsReasoningEffort" in model.compat, false, id);
      assert.deepEqual({ ...model.compat }, { ...RESPONSES_COMPAT }, id);
    }
  });

  test("MODELSCOPE_SURFACE=chat forces the universal floor for every id", () => {
    const models = buildModels(DEFAULT_BASE_URL, "openai-completions");
    for (const model of models) {
      assert.equal(model.api, "openai-completions");
    }
    const qwen = models.find((m) => m.id === "Qwen/Qwen3.5-27B")!;
    assert.equal(qwen.api, "openai-completions");
    assert.equal(chatCompat("Qwen/Qwen3.5-27B").thinkingFormat, "qwen");
    assert.equal(chatCompat("Qwen/Qwen3.5-27B").supportsReasoningEffort, false);
  });
});

describe("resolveSurface", () => {
  test("defaults to auto and accepts chat/openai-completions", () => {
    assert.equal(resolveSurface(() => undefined), "auto");
    assert.equal(resolveSurface(() => ""), "auto");
    assert.equal(resolveSurface(() => "  AUTO "), "auto");
    assert.equal(resolveSurface(() => "chat"), "openai-completions");
    assert.equal(resolveSurface(() => " openai-completions "), "openai-completions");
  });

  test("rejects /v1/messages explicitly and any typo", () => {
    assert.throws(() => resolveSurface(() => "messages"), /not registered/);
    assert.throws(() => resolveSurface(() => "respones"), /not registered/);
  });

  test("reads the documented environment variable", () => {
    process.env[SURFACE_ENV_VAR] = "chat";
    assert.equal(resolveSurface(), "openai-completions");
    delete process.env[SURFACE_ENV_VAR];
    assert.equal(resolveSurface(), "auto");
  });
});

describe("unknown ids from discovery", () => {
  test("inherit a sourced family's windows and thinking", () => {
    const qwen = unknownModelToModel("Qwen/Qwen3.5-Next", DEFAULT_BASE_URL);
    assert.equal(qwen.api, "openai-responses");
    assert.equal(qwen.contextWindow, 262_144);
    assert.equal(qwen.maxTokens, 65_536);
    assert.equal(qwen.reasoning, true);

    const ds = unknownModelToModel("deepseek-ai/DeepSeek-V4.2", DEFAULT_BASE_URL);
    assert.equal(ds.contextWindow, 1_048_576);
    assert.equal(ds.thinkingLevelMap?.off, "none");

    const glm = unknownModelToModel("ZhipuAI/GLM-5.2-Flash", DEFAULT_BASE_URL);
    assert.equal(glm.maxTokens, 131_072);
  });

  test("fall back conservatively for an unrecognised family", () => {
    const model = unknownModelToModel("someone/Mystery-7B", DEFAULT_BASE_URL);
    assert.equal(model.contextWindow, UNKNOWN_MODEL_DEFAULTS.contextWindow);
    assert.equal(model.maxTokens, UNKNOWN_MODEL_DEFAULTS.maxTokens);
    assert.equal(model.reasoning, false);
    assert.equal(model.thinkingLevelMap, undefined);
    assert.deepEqual(model.cost, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
  });

  test("guess helpers agree with the conversion", () => {
    assert.equal(guessApi("Qwen/Qwen3.5-X"), "openai-responses");
    assert.equal(guessApi("Qwen/Qwen3.5-X", "openai-completions"), "openai-completions");
    assert.equal(guessApi("deepseek-ai/DeepSeek-V4-X"), "openai-responses");
    assert.equal(guessApi("deepseek-ai/DeepSeek-V4-X", "openai-completions"), "openai-completions");
    assert.deepEqual(guessThinking("Qwen/Qwen3.8-X"), { kind: "toggle" });
    assert.equal(guessWindows("Qwen/Qwen3.8-X").contextWindow, 262_144);
    assert.equal(guessWindows("Qwen/Qwen3.8-X").maxTokens, 131_072);
    assert.deepEqual(guessThinking("Qwen/Qwen4-Next"), { kind: "toggle" });
    assert.equal(guessApi("Qwen/Qwen3.8-X"), "openai-responses");
    assert.equal(guessApi("Qwen/Qwen4-Next"), "openai-responses");
    assert.equal(guessApi("Qwen/Qwen4-Next", "openai-completions"), "openai-completions");
    assert.equal(guessWindows("Qwen/Qwen4-Next").contextWindow, 1_048_576);
  });
});

describe("pi thinking-level plumbing", () => {
  test("the effort ladder keeps every pi level selectable and clamps nothing", () => {
    const model = entryToModel(
      CATALOG_BY_ID.get("deepseek-ai/DeepSeek-V4-Pro-0813")!,
      DEFAULT_BASE_URL,
      "openai-completions",
    );
    const levels = getSupportedThinkingLevels(model);
    for (const level of ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as ModelThinkingLevel[]) {
      assert.ok(levels.includes(level), level);
      assert.equal(clampThinkingLevel(model, level), level);
    }
  });

  test("a Qwen toggle stays off at off and is never up-clamped onto an effort token", () => {
    const model = entryToModel(CATALOG_BY_ID.get("Qwen/Qwen3.5-27B")!, DEFAULT_BASE_URL, "openai-completions");
    assert.equal(clampThinkingLevel(model, "off"), "off");
    // With no map, the toggle collapses positive levels onto enable_thinking
    // (asserted on the wire in wire-format.test.ts).
    assert.equal(chatCompat("Qwen/Qwen3.5-27B").thinkingFormat, "qwen");
  });
});
