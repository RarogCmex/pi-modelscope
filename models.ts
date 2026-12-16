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
 * Resolved surface selection. `auto` honours each entry's pin (Qwen3.5 / 3.8 /
 * Qwen4 → Responses, everything else → chat); `openai-completions` is the
 * documented downgrade that forces the universal floor after a Responses quirk.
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

/**
 * Translate a ThinkingControl into the pi-side fields shared by both surfaces.
 * Single source of truth — the old `chatThinking` / `responsesThinkingLevelMap`
 * switches were two views of the same mapping and drifted in lockstep.
 */
function thinkingFields(entry: CatalogEntry): {
  reasoning: boolean;
  chatCompat: Partial<OpenAICompletionsCompat>;
  chatLevelMap?: ModelScopeModel["thinkingLevelMap"];
  responsesLevelMap?: ModelScopeModel["thinkingLevelMap"];
} {
  switch (entry.thinking.kind) {
    case "none":
      return { reasoning: false, chatCompat: { supportsReasoningEffort: false } };
    case "toggle":
      // thinkingFormat "qwen" makes pi-ai emit exactly `enable_thinking: bool`.
      // supportsReasoningEffort stays false so no effort token is added: the
      // toggle is the only control measured for this family.
      return {
        reasoning: true,
        chatCompat: { thinkingFormat: "qwen", supportsReasoningEffort: false },
        chatLevelMap: undefined,
        responsesLevelMap: { ...QWEN_RESPONSES_EFFORT },
      };
    case "effort":
      return {
        reasoning: true,
        chatCompat: { supportsReasoningEffort: true },
        chatLevelMap: entry.thinking.levels,
        responsesLevelMap: entry.thinking.levels,
      };
  }
}

function resolveApi(entry: CatalogEntry, surface: Surface): GatewayApi {
  if (surface === "openai-completions") return "openai-completions";
  return entry.api ?? "openai-completions";
}

/** Fields identical on both surfaces; kept in one place so they cannot drift. */
function sharedFields(entry: CatalogEntry, baseUrl: string) {
  return {
    id: entry.id,
    name: entry.name,
    provider: PROVIDER_ID,
    baseUrl,
    input: entry.input,
    cost: { ...ZERO_COST },
    contextWindow: entry.contextWindow,
    maxTokens: entry.maxTokens,
  };
}

export function entryToModel(
  entry: CatalogEntry,
  baseUrl: string,
  surface: Surface = "auto",
): ModelScopeModel {
  const api = resolveApi(entry, surface);
  const shared = sharedFields(entry, baseUrl);
  const fields = thinkingFields(entry);

  if (api === "openai-responses") {
    const model: Model<"openai-responses"> = {
      ...shared,
      api,
      reasoning: fields.reasoning,
      compat: { ...RESPONSES_COMPAT },
    };
    if (fields.responsesLevelMap) model.thinkingLevelMap = fields.responsesLevelMap;
    return model;
  }

  const model: Model<"openai-completions"> = {
    ...shared,
    api: "openai-completions",
    reasoning: fields.reasoning,
    compat: { ...CHAT_COMPAT, ...fields.chatCompat },
  };
  if (fields.chatLevelMap) model.thinkingLevelMap = fields.chatLevelMap;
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

/**
 * Single source of truth for family detection. Order matters: first match wins.
 * `guessThinking`, `guessWindows`, `isResponsesFamily` and `guessApi` are all
 * derived from this table so adding a family is one edit, not three.
 */
const FAMILIES = [
  {
    regex: /^Qwen3\.5-/i,
    api: "openai-responses" as GatewayApi,
    thinking: { kind: "toggle" } as ThinkingControl,
    windows: { contextWindow: 262_144, maxTokens: 65_536 },
  },
  {
    regex: /^Qwen3\.8/i,
    api: "openai-responses" as GatewayApi,
    thinking: { kind: "toggle" } as ThinkingControl,
    windows: { contextWindow: 262_144, maxTokens: 131_072 },
  },
  {
    regex: /^Qwen4-/i,
    api: "openai-responses" as GatewayApi,
    thinking: { kind: "toggle" } as ThinkingControl,
    windows: { contextWindow: 1_048_576, maxTokens: 65_536 },
  },
  {
    regex: /^DeepSeek-V4/i,
    api: "openai-responses" as GatewayApi,
    thinking: { kind: "effort", levels: EFFORT_WITH_MAX } as ThinkingControl,
    windows: { contextWindow: 1_048_576, maxTokens: 65_536 },
  },
  {
    regex: /^GLM-5\.2/i,
    api: "openai-completions" as GatewayApi,
    thinking: { kind: "effort", levels: EFFORT_WITH_MAX } as ThinkingControl,
    windows: { contextWindow: 1_048_576, maxTokens: 131_072 },
  },
] as const;

function findFamily(id: string) {
  const name = modelName(id);
  return FAMILIES.find((f) => f.regex.test(name));
}

/** True for ids Create Responses serves (Qwen3.5 / 3.8 / 4 and DeepSeek V4
 *  overlay). Catalog pins are per-row; only measured DeepSeek ids are moved. */
export function isResponsesFamily(id: string): boolean {
  return findFamily(id)?.api === "openai-responses";
}

export function guessApi(id: string, surface: Surface = "auto"): GatewayApi {
  if (surface === "openai-completions") return "openai-completions";
  return findFamily(id)?.api ?? "openai-completions";
}

/** Family-guessed thinking for an id this build has never seen. Only families
 *  with a measured vocabulary get a control; everything else gets none. */
export function guessThinking(id: string): ThinkingControl {
  return findFamily(id)?.thinking ?? { kind: "none" };
}

export function guessInput(): ("text" | "image")[] {
  // Image support was never probed on this gateway; advertise text only.
  return ["text"];
}

/** Conservative windows for an unlisted id: sourced families inherit the
 *  catalog values, everything else stays small so compaction fires early. */
export function guessWindows(id: string): { contextWindow: number; maxTokens: number } {
  return findFamily(id)?.windows ?? { ...UNKNOWN_MODEL_DEFAULTS };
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
