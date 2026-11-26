/**
 * Catalog → pi `Model` conversion.
 *
 * Two things pi cannot infer for ModelScope:
 *
 *  1. Currency. API-Inference bills 魔粒 (Magicube) credits **per call** and
 *     publishes no exchange rate. pi's `ModelCost` is USD per million tokens,
 *     so every row publishes zeros and carries `PRICE_NOTE`; the native unit
 *     lives in `catalog.ts` (`magicube`) and in the README ledger. Feeding
 *     Magicube into `ModelCost` would print a plausible dollar figure and fail
 *     silently.
 *
 *  2. Request shape. `api-inference.modelscope.cn` hits none of pi-ai's URL
 *     auto-detection branches, so the detected vanilla-OpenAI defaults are
 *     wrong where it matters: the default `maxTokensField` is
 *     `max_completion_tokens`, which this gateway silently ignores (measured:
 *     `max_completion_tokens:-1` was accepted unnamed), while `max_tokens` is
 *     range-checked. Every flag below is pinned, each backed by a probe or by
 *     the absence of the field from the documented surface.
 */

import type {
  Model,
  ModelCost,
  OpenAICompletionsCompat,
  OpenAIResponsesCompat,
} from "@earendil-works/pi-ai";
import {
  CATALOG,
  EFFORT_WITH_MAX,
  PRICE_NOTE,
  type CatalogEntry,
  type GatewayApi,
  type ThinkingControl,
} from "./catalog.ts";

export type { GatewayApi } from "./catalog.ts";

export const PROVIDER_ID = "modelscope";
export const DEFAULT_BASE_URL = "https://api-inference.modelscope.cn/v1";

/** Where an access token is created (documented). */
export const API_KEYS_URL = "https://modelscope.cn/my/myaccesstoken";
/** Where the per-call credit policy is documented. */
export const LIMITS_URL =
  "https://www.modelscope.cn/docs/model-service/API-Inference/limits";
/** Account page named verbatim by the measured 403 email-verification body. */
export const ACCOUNT_SETTINGS_URL = "https://modelscope.cn/my/settings/account";

export const SURFACE_ENV_VAR = "MODELSCOPE_SURFACE";

const ZERO_COST: ModelCost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

type EnvReader = (name: string) => string | undefined;
const processEnv: EnvReader = (name) =>
  typeof process !== "undefined" ? process.env?.[name] : undefined;

/**
 * Resolved surface selection. `auto` honours each entry's pin (Qwen3.5 →
 * Responses, everything else → chat); `openai-completions` is the documented
 * downgrade that forces the universal floor after a Responses quirk.
 */
export type Surface = "auto" | "openai-completions";

/**
 * Parse `MODELSCOPE_SURFACE`. Unset/blank/`auto` keeps the per-model pins;
 * `chat`/`openai-completions` forces chat completions. Anything else throws:
 * a typo must not silently change the wire surface. `/v1/messages` exists but
 * is deliberately not a value — it ignores `max_tokens` (measured: `0` was
 * accepted and produced 272 output tokens), so no client can bound spend there.
 */
export function resolveSurface(env: EnvReader = processEnv): Surface {
  const raw = env(SURFACE_ENV_VAR)?.trim().toLowerCase() ?? "";
  if (raw === "" || raw === "auto") return "auto";
  if (raw === "chat" || raw === "openai-completions") return "openai-completions";
  throw new Error(
    `${SURFACE_ENV_VAR}=${raw} is not registered. Registered surfaces: auto (default), ` +
      "chat. /v1/messages exists but is not registered: it ignores max_tokens.",
  );
}

/**
 * Compatibility flags for the ModelScope chat-completions gateway.
 *
 * Every line exists because auto-detection classifies this host as vanilla
 * OpenAI and would otherwise send the wrong bytes:
 *
 *  - maxTokensField        measured: `max_tokens` is range-checked
 *                          ("Range of max_tokens should be [1, 65536]"),
 *                          `max_completion_tokens` is silently ignored.
 *  - supportsDeveloperRole the gateway is not OpenAI; system/user/assistant/
 *                          tool are the documented roles.
 *  - supportsStore         `store` is absent from the docs; auto-detect would
 *                          send `store:false`.
 *  - supportsStrictMode    structured-output strict schemas are not documented.
 *  - supportsLongCacheRetention / supportsOpenAIGrammarTools
 *                          neither is documented; declaring either could make
 *                          pi send billed cache-warming traffic.
 *
 * Left at their correct auto-detected defaults: `supportsUsageInStreaming`
 * and `supportsFinishReason` (both needed for token accounting and stop
 * reasons).
 */
export const CHAT_COMPAT: OpenAICompletionsCompat = {
  maxTokensField: "max_tokens",
  supportsDeveloperRole: false,
  supportsStore: false,
  supportsStrictMode: false,
  supportsLongCacheRetention: false,
  supportsOpenAIGrammarTools: false,
  requiresToolResultName: false,
  requiresAssistantAfterToolResult: false,
  requiresThinkingAsText: false,
};

/** Responses flags mirror the chat ones; no Responses-specific field is documented. */
export const RESPONSES_COMPAT: OpenAIResponsesCompat = {
  supportsDeveloperRole: false,
  supportsStrictMode: false,
  supportsLongCacheRetention: false,
  supportsOpenAIGrammarTools: false,
};

/**
 * Chat-effort ladder used for a Qwen toggle on the Responses surface, where
 * `enable_thinking` does not exist. `off` becomes `"none"` (the token the Qwen
 * family enumerates and honours); the positive levels use the same enumerated
 * tokens. On chat, the toggle itself is sent as `enable_thinking`.
 */
export const QWEN_RESPONSES_EFFORT = {
  off: "none",
  minimal: "minimal",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
  max: "max",
} as const;

export type ModelScopeModel = Model<GatewayApi>;

interface ChatThinking {
  reasoning: boolean;
  compat: OpenAICompletionsCompat;
  thinkingLevelMap?: ModelScopeModel["thinkingLevelMap"];
}

/**
 * Per-family chat thinking wiring. Unmeasured families get no control at all:
 * `reasoning: false` with no map, so pi never claims a knob nobody probed.
 */
function chatThinking(entry: CatalogEntry): ChatThinking {
  switch (entry.thinking.kind) {
    case "none":
      return { reasoning: false, compat: { supportsReasoningEffort: false } };
    case "toggle":
      // thinkingFormat "qwen" makes pi-ai emit exactly `enable_thinking: bool`.
      // supportsReasoningEffort stays false so no effort token is added: the
      // toggle is the only control measured for this family.
      return {
        reasoning: true,
        compat: { thinkingFormat: "qwen", supportsReasoningEffort: false },
      };
    case "effort":
      return {
        reasoning: true,
        compat: { supportsReasoningEffort: true },
        thinkingLevelMap: entry.thinking.levels,
      };
  }
}

function responsesThinkingLevelMap(
  entry: CatalogEntry,
): ModelScopeModel["thinkingLevelMap"] | undefined {
  switch (entry.thinking.kind) {
    case "none":
      return undefined;
    case "toggle":
      return { ...QWEN_RESPONSES_EFFORT };
    case "effort":
      return entry.thinking.levels;
  }
}

function resolveApi(entry: CatalogEntry, surface: Surface): GatewayApi {
  if (surface === "openai-completions") return "openai-completions";
  return entry.api ?? "openai-completions";
}

export function entryToModel(
  entry: CatalogEntry,
  baseUrl: string,
  surface: Surface = "auto",
): ModelScopeModel {
  const api = resolveApi(entry, surface);

  if (api === "openai-responses") {
    const reasoning = entry.thinking.kind !== "none";
    const model: Model<"openai-responses"> = {
      id: entry.id,
      name: entry.name,
      api,
      provider: PROVIDER_ID,
      baseUrl,
      reasoning,
      input: entry.input,
      cost: { ...ZERO_COST },
      contextWindow: entry.contextWindow,
      maxTokens: entry.maxTokens,
      compat: { ...RESPONSES_COMPAT },
    };
    const map = responsesThinkingLevelMap(entry);
    if (map) model.thinkingLevelMap = map;
    return model;
  }

  const { reasoning, compat, thinkingLevelMap } = chatThinking(entry);
  const model: Model<"openai-completions"> = {
    id: entry.id,
    name: entry.name,
    api: "openai-completions",
    provider: PROVIDER_ID,
    baseUrl,
    reasoning,
    input: entry.input,
    cost: { ...ZERO_COST },
    contextWindow: entry.contextWindow,
    maxTokens: entry.maxTokens,
    compat: { ...CHAT_COMPAT, ...compat },
  };
  if (thinkingLevelMap) model.thinkingLevelMap = thinkingLevelMap;
  return model;
}

export function buildModels(
  baseUrl: string,
  surface: Surface = resolveSurface(),
): ModelScopeModel[] {
  // Entries with `pickerExclude: true` (image/judge models) remain in CATALOG
  // for listing parity but are filtered out of the picker the agent sees.
  return CATALOG
    .filter((entry) => !entry.pickerExclude)
    .map((entry) => entryToModel(entry, baseUrl, surface));
}

// ── Overlay family heuristics ────────────────────────────────────────────

/** Bare repo name (the part after the last slash). */
export function modelName(id: string): string {
  const slash = id.lastIndexOf("/");
  return slash >= 0 ? id.slice(slash + 1) : id;
}

/** True for ids Create Responses serves (docs scope it to the Qwen3.5 series;
 *  measured live for Qwen3.5-27B). */
export function isResponsesFamily(id: string): boolean {
  return /^Qwen3\.5-/i.test(modelName(id));
}

export function guessApi(id: string, surface: Surface = "auto"): GatewayApi {
  if (surface === "openai-completions") return "openai-completions";
  return isResponsesFamily(id) ? "openai-responses" : "openai-completions";
}

/** Family-guessed thinking for an id this build has never seen. Only families
 *  with a measured vocabulary get a control; everything else gets none. */
export function guessThinking(id: string): ThinkingControl {
  const name = modelName(id);
  if (/^Qwen3\.(5|8)/i.test(name)) return { kind: "toggle" };
  if (/^DeepSeek-V4/i.test(name)) return { kind: "effort", levels: EFFORT_WITH_MAX };
  if (/^GLM-5\.2/i.test(name)) return { kind: "effort", levels: EFFORT_WITH_MAX };
  return { kind: "none" };
}

export function guessInput(): ("text" | "image")[] {
  // Image support was never probed on this gateway; advertise text only.
  return ["text"];
}

/** Conservative windows for an unlisted id: sourced families inherit the
 *  catalog values, everything else stays small so compaction fires early. */
export function guessWindows(id: string): { contextWindow: number; maxTokens: number } {
  const name = modelName(id);
  if (/^DeepSeek-V4/i.test(name)) return { contextWindow: 1_048_576, maxTokens: 65_536 };
  if (/^GLM-5\.2/i.test(name)) return { contextWindow: 1_048_576, maxTokens: 131_072 };
  if (/^Qwen3\.(5|8)/i.test(name)) return { contextWindow: 262_144, maxTokens: 65_536 };
  return { ...UNKNOWN_MODEL_DEFAULTS };
}

export const UNKNOWN_MODEL_DEFAULTS = {
  contextWindow: 32_768,
  maxTokens: 4_096,
} as const;

/**
 * Shape for an unlisted live id. Cost stays zero (never an invented price),
 * and unknown families keep the conservative window. `priceNote` is repeated
 * here so a discovered id carries the same currency caveat.
 */
export function unknownModelToModel(
  id: string,
  baseUrl: string,
  surface: Surface = "auto",
): ModelScopeModel {
  const entry: CatalogEntry = {
    id,
    name: modelName(id),
    api: guessApi(id, surface),
    contextWindow: guessWindows(id).contextWindow,
    maxTokens: guessWindows(id).maxTokens,
    input: guessInput(),
    thinking: guessThinking(id),
    priceNote: PRICE_NOTE,
  };
  return entryToModel(entry, baseUrl, surface);
}
