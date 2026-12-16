/**
 * Curated ModelScope API-Inference catalog for the CN endpoint
 * (https://api-inference.modelscope.cn/v1).
 *
 * Provenance — this file separates three kinds of numbers, and every row says
 * which kind it is. Nothing here is invented.
 *
 *   ids                 GET /v1/models, anonymous, live 2026-12-16 → 43 ids
 *                       (was 38 on 2026-11-26; five ids landed since then).
 *                       The listing is still unscoped: no credential required.
 *   contextWindow       MEASURED/DOCUMENTED where a card or sibling says so:
 *                         Qwen/Qwen3.5-27B, Qwen/Qwen3.8-27B → 262,144 native
 *                           ("extensible up to ~1M", model cards 2026-11-26)
 *                         Qwen/Qwen4-35B-A3B           → 1,048,576 native
 *                           (card 2026-12-08)
 *                         XingChen-AGI/Xing4.0-29B-A4B → 262,144 native
 *                           (card: 256K, extensible to 512K)
 *                         XingChen-AGI/Xing4.1-Preview → 1,048,576 native
 *                           (card: 1M)
 *                         ZhipuAI/GLM-5.2              → 1,048,576 ("solid 1M")
 *                         deepseek-ai/DeepSeek-V4-*    → 1,048,576 family-informed
 *                           (the card carries no context phrase; a sibling
 *                           integration publishes 1,048,576 — NOT measured here)
 *                       Every other row is UNVERIFIED and deliberately
 *                       conservative (32,768) so pi compacts early instead of
 *                       overflowing a window nobody measured.
 *   maxTokens           MEASURED chat ceilings:
 *                         Qwen3.5-27B          65,536   (2026-11-26; id now
 *                           answers `has no provider supported`)
 *                         Qwen3.8-27B / Flash-Next 131,072 (2026-12-16)
 *                         GLM-5.2              131,072  (2026-11-26; same
 *                           no-provider state as Qwen3.5-27B on 2026-12-16)
 *                       DeepSeek-V4-Pro-0813 and Qwen4-35B-A3B accepted
 *                       max_tokens=99,999,999 — those cap oracles are DEAD,
 *                       so 65,536 is a conservative UI clamp, not a measurement.
 *                       Unknown rows get 4,096 for the same reason.
 *   magicube            third-party rate sweep (magpie Modelscope Hub,
 *                       2026-11-19, 17 ids), NOT independently verified; the
 *                       docs publish only the three per-call tiers
 *                       0.5/1/2. `undefined` = no tier published anywhere.
 *   prices              ZERO for pi, always. API-Inference bills Magicube
 *                       credits per call and publishes no FX rate; feeding
 *                       Magicube into `ModelCost` would print a plausible
 *                       dollar figure that means nothing.
 *
 * Deliberately still registered despite a measured failure on 2026-11-26
 * (listed by GET /v1/models, so the gateway serves the id; entitlement is
 * per-model and changes over time — see README § Known failures):
 *   deepseek-ai/DeepSeek-V4.1-Flash      400 "has no provider supported"
 *   moonshotai/Kimi-K3.1-Pro             400 "has no provider supported"
 *   meituan-longcat/LongCat-Flash-Lite   400 "Unsupported model (…)"
 *   Qwen/Qwen3.5-27B                     400 "has no provider supported" (2026-12-16)
 *   ZhipuAI/GLM-5.2                      400 "has no provider supported" (2026-12-16)
 * They are kept so the picker mirrors the listing; the README names them.
 *
 * Excluded from the *overlay* (never re-added by discovery): non-chat
 * modalities and judge/rerank ids. See `discovery.ts`.
 */

import type { ThinkingLevelMap } from "@earendil-works/pi-ai";

/** ModelScope speaks OpenAI chat completions and (Qwen3.5 only) Responses. */
export type GatewayApi = "openai-completions" | "openai-responses";

/**
 * How a model exposes reasoning on this gateway. Measured 2026-11-26:
 *
 *   Qwen/Qwen3.5-27B        `enable_thinking` boolean, type-checked
 *                           ("bogus" → 400). Behaviourally honoured:
 *                           false → empty reasoning_content, zero reasoning
 *                           tokens; thinking_budget=8 → 8 reasoning tokens.
 *   DeepSeek-V4-Pro-0813    `reasoning_effort` enum
 *                           none|minimal|low|medium|high|xhigh|max;
 *                           `none` honoured (empty reasoning, 1 token).
 *                           `enable_thinking` is also parsed as a boolean.
 *   ZhipuAI/GLM-5.2         same `reasoning_effort` enum incl. max.
 *   Qwen4-35B-A3B /         `enable_thinking` boolean, type-checked 2026-12-16;
 *   Xing4.0-29B-A4B /         not behaviourally honoured. Xing4.1 card is on/off.
 *   Xing4.1-Preview
 *   Xing4.0-29B-Intent      `reasoning_effort` enum type-checked 2026-12-16;
 *                           `enable_thinking` ignored (bogus → 200).
 *
 * Families that were NOT probed get `{ kind: "none" }`: `reasoning: false`
 * and no `thinkingLevelMap`, because a map next to `reasoning: false` is a
 * claim that contradicts itself (see models.ts).
 */
export type ThinkingControl =
  /** Not measured as a reasoner: send no thinking parameters at all. */
  | { kind: "none" }
  /** Boolean toggle: pi's "qwen" thinking format sends `enable_thinking`. */
  | { kind: "toggle" }
  /** Effort ladder: pi sends the mapped `reasoning_effort` token. */
  | { kind: "effort"; levels: ThinkingLevelMap };

export interface CatalogEntry {
  /** Exact ModelScope repo id (`Owner/Name`); a bare name is invalid. */
  id: string;
  /** Display name: the repo name, without the owner prefix. */
  name: string;
  /**
   * Request surface. Omitted ⇒ `openai-completions` (the documented default
   * and the universal floor). `openai-responses` only on Qwen3.5 / Qwen3.8 /
   * Qwen4, where Create Responses was measured or family-inferred.
   */
  api?: GatewayApi;
  /** Total window shared by prompt + reasoning + answer. */
  contextWindow: number;
  /**
   * `max_tokens` pi sends / clamps to. NOT a measured model ceiling except
   * where the row says so; see the header.
   */
  maxTokens: number;
  input: ("text" | "image")[];
  thinking: ThinkingControl;
  /** Magicube credits per call, when a dated third-party tier is known. */
  magicube?: number;
  /** Free-text caveat; pi's Model has no notes field, so this feeds the README. */
  priceNote?: string;
  /**
   * When true the id stays in the curated baseline (listing parity — the
   * `GET /v1/models` response still contains it) but is excluded from the
   * picker that `buildModels` returns to pi. Used for non-chat modalities
   * and judge/rerank ids that a coding agent cannot use.
   */
  pickerExclude?: true;
  /**
   * Whether Create Responses acceptance was behaviourally probed (true) or
   * merely inferred from docs scope (false / absent). Only meaningful for
   * ids with `api: "openai-responses"`.
   */
  responsesVerified?: boolean;
}

/**
 * Zero by construction: the unit is 魔粒 (Magicube) per call, there is no
 * published exchange rate, and `ModelCost` is USD per million tokens. Publishing
 * zeros keeps pi's cost readout at $0.00 instead of inventing a number.
 */
export const PRICE_NOTE =
  "bills 魔粒 (Magicube) credits per call, not per token; no FX rate published — cost shown as $0.00 by design";

/** Qwen toggle: on/off is the only control measured; no budget field declared. */
export const QWEN_TOGGLE: ThinkingControl = { kind: "toggle" };

/**
 * DeepSeek V4 / GLM-5.2 effort ladder. Both gateways enumerate exactly these
 * seven tokens (measured 400s name them verbatim); `off` is `"none"`, which the
 * DeepSeek behavioural probe confirmed actually disables reasoning.
 */
export const EFFORT_WITH_MAX: ThinkingLevelMap = {
  off: "none",
  minimal: "minimal",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
  max: "max",
};

const NO_THINKING: ThinkingControl = { kind: "none" };

// Short provenance tags used in the rows below (kept inline so a diff shows
// exactly which rows changed when a measurement lands).
const CTX_1M = 1_048_576;
const CTX_256K = 262_144;
const CTX_128K = 131_072;
const OUT_131K = 131_072;
const OUT_64K = 65_536;
/** Unverified-conservative window for a family nobody measured. */
const CTX_UNVERIFIED = 32_768;
const OUT_UNVERIFIED = 4_096;

export const CATALOG: readonly CatalogEntry[] = [
  // ── DeepSeek V4 family ────────────────────────────────────────────────
  // 1,048,576 is family-informed (sibling integration); the model card has no
  // context phrase. 65,536 is a conservative clamp — the cap oracle is dead on
  // -0813 (99999999 accepted, 200). Effort ladder measured on -0813.
  {
    id: "deepseek-ai/DeepSeek-V4-Flash-0731",
    name: "DeepSeek-V4-Flash-0731",
    contextWindow: CTX_1M,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: { kind: "effort", levels: EFFORT_WITH_MAX },
    priceNote: PRICE_NOTE,
  },
  {
    id: "deepseek-ai/DeepSeek-V4-Pro",
    name: "DeepSeek-V4-Pro",
    contextWindow: CTX_1M,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: { kind: "effort", levels: EFFORT_WITH_MAX },
    priceNote: PRICE_NOTE,
  },
  {
    id: "deepseek-ai/DeepSeek-V4-Pro-0813",
    name: "DeepSeek-V4-Pro-0813",
    api: "openai-responses",
    contextWindow: CTX_1M,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: { kind: "effort", levels: EFFORT_WITH_MAX },
    priceNote: PRICE_NOTE,
    // Generated on chat (cap oracle dead) and on /responses (2026-12-16):
    // integer max_output_tokens → real object:"response"; string → envelope.
    responsesVerified: true,
  },
  {
    // Listed but measured failing 2026-11-26: 400 "has no provider supported".
    id: "deepseek-ai/DeepSeek-V4.1-Flash",
    name: "DeepSeek-V4.1-Flash",
    contextWindow: CTX_1M,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: { kind: "effort", levels: EFFORT_WITH_MAX },
    priceNote: PRICE_NOTE,
  },
  {
    id: "deepseek-ai/DeepSeek-V4.1-Flash-1017",
    name: "DeepSeek-V4.1-Flash-1017",
    api: "openai-responses",
    contextWindow: CTX_1M,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: { kind: "effort", levels: EFFORT_WITH_MAX },
    magicube: 2, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
    // /responses 2026-12-16: real object:"response" with max_output_tokens=8.
    responsesVerified: true,
  },
  {
    // Listed 2026-12-16. /responses accepts the id (string max_output_tokens
    // → InvalidParameter). Generation was Throttling.ServiceOverloaded —
    // early-launch overload, not a missing provider. Pinned with the working
    // V4.1-Flash siblings; not responsesVerified.
    id: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    name: "DeepSeek-V4.1-Flash-1214",
    api: "openai-responses",
    contextWindow: CTX_1M,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: { kind: "effort", levels: EFFORT_WITH_MAX },
    priceNote: PRICE_NOTE,
  },

  // ── early-access / medical / longcat aliases ─────────────────────────
  {
    // rows.csv history: 429 insufficient balance while other ids worked.
    id: "early-access/EA-29B-A4B",
    name: "EA-29B-A4B",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    id: "MedAIBase/AntAngelMed",
    name: "AntAngelMed",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    // Listed but measured failing 2026-11-26: 400 "Unsupported model
    // (model=LongCat-Flash-Chat)" — the -Lite alias is not directly servable.
    id: "meituan-longcat/LongCat-Flash-Lite",
    name: "LongCat-Flash-Lite",
    contextWindow: CTX_128K, // family-informed, UNVERIFIED
    maxTokens: 32_768,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },

  // ── MiniMax ──────────────────────────────────────────────────────────
  {
    // The id itself carries the window ("80k"); treat as an estimate, not a
    // gateway measurement.
    id: "MiniMax/MiniMax-M1-80k",
    name: "MiniMax-M1-80k",
    contextWindow: 81_920,
    maxTokens: 32_768,
    input: ["text"],
    thinking: NO_THINKING,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },
  {
    id: "MiniMax/MiniMax-M3",
    name: "MiniMax-M3",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },

  // ── Mistral ──────────────────────────────────────────────────────────
  {
    id: "mistralai/Mistral-Large-Instruct-2407",
    name: "Mistral-Large-Instruct-2407",
    contextWindow: CTX_128K, // family-informed, UNVERIFIED
    maxTokens: 32_768,
    input: ["text"],
    thinking: NO_THINKING,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },

  // ── Kimi ─────────────────────────────────────────────────────────────
  {
    // Listed but measured failing 2026-11-26: 400 "has no provider supported".
    id: "moonshotai/Kimi-K3.1-Pro",
    name: "Kimi-K3.1-Pro",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },

  {
    // Image-edit model — listed by GET /v1/models but not usable by a coding
    // agent; kept in the baseline for listing parity, excluded from the picker.
    id: "MusePublic/Qwen-Image-Edit",
    name: "Qwen-Image-Edit",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
    pickerExclude: true,
  },

  // ── Nex ──────────────────────────────────────────────────────────────
  {
    id: "nex-agi/Nex-N2.5-mini",
    name: "Nex-N2.5-mini",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    magicube: 0.5, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },
  {
    id: "nex-agi/Nex-N2.5-Pro",
    name: "Nex-N2.5-Pro",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },

  // ── Judge (non-chat role, served by the listing) ─────────────────────
  {
    // Judge model — listed by GET /v1/models but not a chat model; kept in
    // the baseline for listing parity, excluded from the picker.
    id: "opencompass/CompassJudger-1-32B-Instruct",
    name: "CompassJudger-1-32B-Instruct",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
    pickerExclude: true,
  },

  // ── InternVL / Intern ────────────────────────────────────────────────
  {
    // Vision-capable in principle, but image input was never probed on this
    // gateway, so `input` stays text-only.
    id: "OpenGVLab/InternVL3_5-241B-A28B",
    name: "InternVL3_5-241B-A28B",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },

  // ── ERNIE ────────────────────────────────────────────────────────────
  {
    id: "PaddlePaddle/ERNIE-4.5-0.3B-PT",
    name: "ERNIE-4.5-0.3B-PT",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    id: "PaddlePaddle/ERNIE-4.5-21B-A3B-PT",
    name: "ERNIE-4.5-21B-A3B-PT",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    id: "PaddlePaddle/ERNIE-4.5-300B-A47B-PT",
    name: "ERNIE-4.5-300B-A47B-PT",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    id: "PaddlePaddle/ERNIE-4.5-VL-28B-A3B-PT",
    name: "ERNIE-4.5-VL-28B-A3B-PT",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    // Image-edit model — listed by GET /v1/models but not usable by a coding
    // agent; kept in the baseline for listing parity, excluded from the picker.
    id: "Qwen/Qwen-Image-Edit",
    name: "Qwen-Image-Edit",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
    pickerExclude: true,
  },

  // ── Qwen3.5 / Qwen3.8 / Qwen4 ────────────────────────────────────────
  // Create Responses: Qwen3.5-27B measured 2026-11-26 (real 200; the id now
  // answers `has no provider supported`). Qwen3.8-27B and Qwen4-35B-A3B
  // measured 2026-12-16 (real 200). Family siblings inherit the pin.
  // Docs still say "Qwen3.5 only"; the live 200s override that for these
  // series. Non-Qwen ids stay on chat even if /responses answers an envelope.
  {
    // Responses surface: docs-inferred from the Qwen3.5 series scope, NOT
    // behaviourally probed (only Qwen3.5-27B returned a real 200).
    id: "Qwen/Qwen3.5-122B-A10B",
    name: "Qwen3.5-122B-A10B",
    api: "openai-responses",
    contextWindow: CTX_256K,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: QWEN_TOGGLE,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },
  {
    // MEASURED: context 262,144 advertised; max_tokens ceiling 65,536 from the
    // free rejection "Range of max_tokens should be [1, 65536]";
    // enable_thinking=false honoured; thinking_budget=8 honoured.
    // Responses surface: behaviourally probed — real 200 on 2026-11-26.
    id: "Qwen/Qwen3.5-27B",
    name: "Qwen3.5-27B",
    api: "openai-responses",
    contextWindow: CTX_256K,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: QWEN_TOGGLE,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
    responsesVerified: true,
  },
  {
    // Responses surface: docs-inferred from the Qwen3.5 series scope, NOT
    // behaviourally probed (only Qwen3.5-27B returned a real 200).
    id: "Qwen/Qwen3.5-35B-A3B",
    name: "Qwen3.5-35B-A3B",
    api: "openai-responses",
    contextWindow: CTX_256K,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: QWEN_TOGGLE,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },
  {
    // Responses surface: docs-inferred from the Qwen3.5 series scope, NOT
    // behaviourally probed (only Qwen3.5-27B returned a real 200).
    id: "Qwen/Qwen3.5-397B-A17B",
    name: "Qwen3.5-397B-A17B",
    api: "openai-responses",
    contextWindow: CTX_256K,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: QWEN_TOGGLE,
    magicube: 2, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },
  {
    // Documented 262,144 native ("extensible up to ~1M"). Chat cap MEASURED
    // 2026-12-16: `Range of max_tokens should be [1, 131072]`. Responses
    // surface: behaviourally probed — real 200 on 2026-12-16. Note: the
    // Responses cap oracle is dead (`max_output_tokens=99999999` accepted);
    // 131,072 remains the chat-measured UI clamp. MODELSCOPE_SURFACE=chat
    // restores the range-checked completions floor.
    id: "Qwen/Qwen3.8-27B",
    name: "Qwen3.8-27B",
    api: "openai-responses",
    contextWindow: CTX_256K,
    maxTokens: OUT_131K,
    input: ["text"],
    thinking: QWEN_TOGGLE,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
    responsesVerified: true,
  },
  {
    // Chat cap MEASURED 2026-12-16: same `[1, 131072]` wording as Qwen3.8-27B.
    // Responses surface: family-inferred from Qwen3.8-27B, not probed here.
    id: "Qwen/Qwen3.8-Flash-Next",
    name: "Qwen3.8-Flash-Next",
    api: "openai-responses",
    contextWindow: CTX_256K, // family-informed, UNVERIFIED as a card phrase
    maxTokens: OUT_131K,
    input: ["text"],
    thinking: QWEN_TOGGLE,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },
  {
    // Card 2026-12-08: "Context Length: 1,048,576 natively." Cap oracle is
    // DEAD on both surfaces (99999999 accepted, HTTP 200 on 2026-12-16) —
    // 65,536 is a conservative UI clamp. enable_thinking type-checked as
    // boolean; reasoning_effort enumerates none|off|minimal|low|medium|high|
    // xhigh|max. Responses surface: behaviourally probed — real 200 on
    // 2026-12-16. Vision encoder exists on the card; image input was never
    // probed here.
    id: "Qwen/Qwen4-35B-A3B",
    name: "Qwen4-35B-A3B",
    api: "openai-responses",
    contextWindow: CTX_1M,
    maxTokens: OUT_64K,
    input: ["text"],
    thinking: QWEN_TOGGLE,
    priceNote: PRICE_NOTE,
    responsesVerified: true,
  },

  // ── Shanghai AI Laboratory Intern ────────────────────────────────────
  {
    id: "Shanghai_AI_Laboratory/Intern-S1",
    name: "Intern-S1",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    id: "Shanghai_AI_Laboratory/Intern-S1-mini",
    name: "Intern-S1-mini",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    id: "Shanghai_AI_Laboratory/Intern-S2-Preview",
    name: "Intern-S2-Preview",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },

  // ── StepFun ──────────────────────────────────────────────────────────
  {
    id: "stepfun-ai/Step-3.5-Flash",
    name: "Step-3.5-Flash",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    id: "stepfun-ai/Step-3.7-Flash",
    name: "Step-3.7-Flash",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    id: "stepfun-ai/Step-5-Preview",
    name: "Step-5-Preview",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },

  // ── XiYanSQL (QwenCoder-derived) ─────────────────────────────────────
  {
    id: "XGenerationLab/XiYanSQL-QwenCoder-32B-2412",
    name: "XiYanSQL-QwenCoder-32B-2412",
    contextWindow: CTX_128K, // family-informed, UNVERIFIED
    maxTokens: 32_768,
    input: ["text"],
    thinking: NO_THINKING,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },
  {
    id: "XGenerationLab/XiYanSQL-QwenCoder-32B-2504",
    name: "XiYanSQL-QwenCoder-32B-2504",
    contextWindow: CTX_128K, // family-informed, UNVERIFIED
    maxTokens: 32_768,
    input: ["text"],
    thinking: NO_THINKING,
    magicube: 1, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },

  // ── XingChen / TeleAI ────────────────────────────────────
  {
    // Card: 256K native, extensible to 512K. enable_thinking type-checked
    // boolean on 2026-12-16 (“必须为布尔值true/false”); not behaviourally honoured.
    id: "XingChen-AGI/Xing4.0-29B-A4B",
    name: "Xing4.0-29B-A4B",
    contextWindow: CTX_256K,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: QWEN_TOGGLE,
    priceNote: PRICE_NOTE,
  },
  {
    // enable_thinking is ignored (bogus → HTTP 200). reasoning_effort
    // type-checked 2026-12-16 to none|minimal|low|medium|high|xhigh|max.
    // Not behaviourally honoured.
    id: "XingChen-AGI/Xing4.0-29B-Intent",
    name: "Xing4.0-29B-Intent",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: { kind: "effort", levels: EFFORT_WITH_MAX },
    priceNote: PRICE_NOTE,
  },
  {
    // Card: native 1M; thinking on/off, no tiers. enable_thinking type-checked
    // boolean 2026-12-16. Not behaviourally honoured.
    id: "XingChen-AGI/Xing4.1-Preview",
    name: "Xing4.1-Preview",
    contextWindow: CTX_1M,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: QWEN_TOGGLE,
    priceNote: PRICE_NOTE,
  },

  // ── ZhipuAI GLM ──────────────────────────────────────────────────────
  {
    id: "ZhipuAI/GLM-4.7-Flash",
    name: "GLM-4.7-Flash",
    contextWindow: CTX_UNVERIFIED,
    maxTokens: OUT_UNVERIFIED,
    input: ["text"],
    thinking: NO_THINKING,
    priceNote: PRICE_NOTE,
  },
  {
    // MEASURED: max_tokens ceiling 131,072 from the free rejection
    // "Range of max_tokens should be [1, 131072]"; 1M context advertised.
    id: "ZhipuAI/GLM-5.2",
    name: "GLM-5.2",
    contextWindow: CTX_1M,
    maxTokens: OUT_131K,
    input: ["text"],
    thinking: { kind: "effort", levels: EFFORT_WITH_MAX },
    magicube: 2, // third-party sweep 2026-11-19, not re-measured
    priceNote: PRICE_NOTE,
  },
];

export const CATALOG_BY_ID: ReadonlyMap<string, CatalogEntry> = new Map(
  CATALOG.map((entry) => [entry.id, entry]),
);
