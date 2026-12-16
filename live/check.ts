/**
 * Live checks against the real ModelScope API-Inference gateway — the items the
 * offline suite cannot cover. Run explicitly with `npm run live`; never part of
 * `npm test`.
 *
 * Cost discipline, stated per class (the provider bills 魔粒 per call and
 * publishes no FX rate, so no USD figure exists to print):
 *
 *   FREE BY CONSTRUCTION (always run):
 *     A. GET /v1/models                      anonymous listing
 *     B. impossible-id oracle                400 "Invalid model id" proves the
 *                                            token was parsed; 401 proves it bad
 *     C. cap oracle                          max_tokens=99999999 → 400 naming
 *                                            the ceiling (Qwen3.8-27B 131072,
 *                                            GLM-4.7-Flash 131072)
 *     D. garbage-key auth path               401, no generation
 *   PAID (--paid opt-in only): real inference on metered ids. Each call is
 *     itemized below with the catalog's dated third-party Magicube tier; the
 *     total credits are printed at the end. Nothing here generates output to
 *     "find a limit": caps come from free rejections.
 *
 * The harness drives the same adapters and compat flags production uses.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { openAIResponsesApi } from "@earendil-works/pi-ai/api/openai-responses.lazy";
import {
  normalizeContext,
  type AssistantMessage,
  type Model,
  type ThinkingLevel,
  type Usage,
} from "@earendil-works/pi-ai";
import { CATALOG_BY_ID } from "../catalog.ts";
import { DEFAULT_BASE_URL, entryToModel } from "../models.ts";

const PAID = process.argv.includes("--paid");
const api = openAICompletionsApi();
const responsesApi = openAIResponsesApi();

let failures = 0;
/** Itemized paid calls: [model, surface, requested cap, spent tokens, credit tier]. */
const ledger: string[] = [];
let creditsSpent = 0;

function report(name: string, ok: boolean, detail: string): void {
  const tag = ok ? "PASS" : "FAIL";
  if (!ok) failures++;
  console.log(`\n[${tag}] ${name}\n${detail.replace(/^/gm, "  ")}`);
}

function reportSkip(name: string, why: string): void {
  console.log(`\n[SKIP] ${name}\n  ${why}`);
}

function loadKey(): string {
  if (process.env.MODELSCOPE_API_KEY?.trim()) return process.env.MODELSCOPE_API_KEY.trim();
  const authJsonPath = join(getAgentDir(), "auth.json");
  const auth = JSON.parse(readFileSync(authJsonPath, "utf8")) as Record<
    string,
    { type?: string; key?: string }
  >;
  const key = auth["modelscope"]?.key?.trim();
  if (!key) throw new Error(`no modelscope key in MODELSCOPE_API_KEY or ${authJsonPath}`);
  return key;
}

const KEY = loadKey();

function chatModel(id: string): Model<"openai-completions"> {
  const entry = CATALOG_BY_ID.get(id);
  if (!entry) throw new Error(`${id} not in catalog`);
  return entryToModel(entry, DEFAULT_BASE_URL, "openai-completions") as Model<"openai-completions">;
}

function responsesModel(id: string): Model<"openai-responses"> {
  const entry = CATALOG_BY_ID.get(id);
  if (!entry) throw new Error(`${id} not in catalog`);
  return entryToModel(entry, DEFAULT_BASE_URL, "auto") as Model<"openai-responses">;
}

const ZERO_USAGE: Usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

interface LiveResult {
  status: number;
  text: string;
  reasoning: string;
  errorMessage: string | undefined;
  stopReason: string | undefined;
  usage: Usage;
  sent: Record<string, any>;
}

async function runChat(
  target: Model<"openai-completions">,
  options: { prompt: string; reasoning?: ThinkingLevel; maxTokens?: number; apiKey?: string },
): Promise<LiveResult> {
  let status = 0;
  let text = "";
  let reasoning = "";
  let errorMessage: string | undefined;
  let stopReason: string | undefined;
  let final: AssistantMessage | undefined;
  let sent: Record<string, any> = {};

  const ctx = normalizeContext({
    systemPrompt: "You are concise. Answer briefly.",
    messages: [{ role: "user", content: options.prompt, timestamp: Date.now() }],
  });

  const tee: typeof fetch = (async (input: any, init: any) => {
    const res = await fetch(input, init);
    status = res.status;
    return res;
  }) as typeof fetch;

  const stream = api.streamSimple(target, ctx, {
    apiKey: options.apiKey ?? KEY,
    reasoning: options.reasoning,
    maxTokens: options.maxTokens ?? 8,
    onPayload: (body) => {
      sent = body as Record<string, any>;
      return undefined;
    },
    fetch: tee,
  });

  for await (const event of stream) {
    if (event.type === "done") {
      final = event.message;
      stopReason = `done:${event.reason}`;
    }
    if (event.type === "error") {
      errorMessage = event.error.errorMessage;
      final = event.error;
      stopReason = `error:${event.reason}`;
    }
    if (event.type === "text_delta") text += event.delta;
    if (event.type === "thinking_delta") reasoning += event.delta;
  }

  return {
    status,
    text,
    reasoning,
    errorMessage,
    stopReason,
    usage: final?.usage ?? ZERO_USAGE,
    sent,
  };
}

async function runResponses(
  target: Model<"openai-responses">,
  options: { input: string; maxOutputTokens: number; reasoning?: ThinkingLevel; apiKey?: string },
): Promise<LiveResult> {
  let status = 0;
  let text = "";
  let reasoning = "";
  let errorMessage: string | undefined;
  let stopReason: string | undefined;
  let final: AssistantMessage | undefined;
  let sent: Record<string, any> = {};

  const ctx = normalizeContext({
    systemPrompt: "You are concise. Answer briefly.",
    messages: [{ role: "user", content: options.input, timestamp: Date.now() }],
  });

  const tee: typeof fetch = (async (input: any, init: any) => {
    const res = await fetch(input, init);
    status = res.status;
    return res;
  }) as typeof fetch;

  const stream = responsesApi.streamSimple(target, ctx, {
    apiKey: options.apiKey ?? KEY,
    reasoning: options.reasoning,
    maxTokens: options.maxOutputTokens,
    onPayload: (body) => {
      sent = body as Record<string, any>;
      return undefined;
    },
    fetch: tee,
  });

  for await (const event of stream) {
    if (event.type === "done") {
      final = event.message;
      stopReason = `done:${event.reason}`;
    }
    if (event.type === "error") {
      errorMessage = event.error.errorMessage;
      final = event.error;
      stopReason = `error:${event.reason}`;
    }
    if (event.type === "text_delta") text += event.delta;
    if (event.type === "thinking_delta") reasoning += event.delta;
  }

  return {
    status,
    text,
    reasoning,
    errorMessage,
    stopReason,
    usage: final?.usage ?? ZERO_USAGE,
    sent,
  };
}

/** Raw POST used for the free rejection probes (never through pi's adapter). */
async function postChat(body: Record<string, unknown>, apiKey: string): Promise<{ status: number; raw: string }> {
  const res = await fetch(`${DEFAULT_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, raw: await res.text() };
}

async function main(): Promise<void> {
  // ── A. listing (free) ────────────────────────────────────────────────
  {
    const res = await fetch(`${DEFAULT_BASE_URL}/models`);
    const payload = (await res.json()) as { data?: { id?: string }[] };
    const listed = new Set(
      (payload.data ?? [])
        .map((row) => row.id)
        .filter((id): id is string => typeof id === "string"),
    );
    const known = new Set(CATALOG_BY_ID.keys());
    const stale = [...known].filter((id) => !listed.has(id));
    const overlayCandidates = [...listed].filter((id) => !known.has(id));
    report(
      "A: GET /v1/models matches the curated roster (free)",
      res.status === 200 && stale.length === 0,
      [
        `listed: ${listed.size}; catalog: ${known.size}`,
        `catalog ids no longer served (stale): ${stale.join(", ") || "none"}`,
        `gateway ids not in catalog (overlay candidates): ${overlayCandidates.join(", ") || "none"}`,
      ].join("\n"),
    );
  }

  // ── B. credential oracle (free) ─────────────────────────────────────
  {
    const { status, raw } = await postChat(
      { model: "probe-nonexistent-0000/nope", messages: [{ role: "user", content: "hi" }], max_tokens: 1, stream: false },
      KEY,
    );
    const parsed = /Invalid model id/i.test(raw);
    report(
      "B: impossible-id oracle (free rejection)",
      status === 400 && parsed,
      [`http ${status}; body: ${raw.slice(0, 180)}`, `verdict: ${parsed ? "credential parsed pre-inference" : "unexpected"}`].join("\n"),
    );
  }

  // ── C. cap oracle (free rejections) ──────────────────────────────────
  for (const [id, expected] of [
    ["Qwen/Qwen3.8-27B", 131_072],
    ["ZhipuAI/GLM-4.7-Flash", 131_072],
  ] as const) {
    const { status, raw } = await postChat(
      { model: id, messages: [{ role: "user", content: "hi" }], max_tokens: 99_999_999, stream: false },
      KEY,
    );
    report(
      `C: cap oracle ${id} (free rejection)`,
      status === 400 && raw.includes(`[1, ${expected}]`),
      [`http ${status}; body: ${raw.slice(0, 220)}`, `expected ceiling ${expected}`].join("\n"),
    );
  }

  // ── D. garbage key (free rejection) ──────────────────────────────────
  {
    const r = await runChat(chatModel("deepseek-ai/DeepSeek-V4-Pro-0813"), {
      prompt: "hi",
      apiKey: "ms_invalid_key_for_the_live_auth_check",
      maxTokens: 1,
    });
    report(
      "D: garbage key rejected without generation (free)",
      r.status === 401 && !r.errorMessage?.includes("InternalError"),
      [`http ${r.status}; raw error: ${(r.errorMessage ?? "").slice(0, 180)}`].join("\n"),
    );
  }

  // ── E. paid inference (opt-in) ───────────────────────────────────────
  if (!PAID) {
    reportSkip(
      "E–G: inference readouts",
      "pass --paid to run the metered checks (one tiny chat turn, one Responses " +
        "turn, one tool round-trip); they are billed in 魔粒, not free",
    );
  } else {
    const dsEntry = CATALOG_BY_ID.get("deepseek-ai/DeepSeek-V4-Pro-0813")!;
    const dsTier = dsEntry.magicube ?? 0;
    const e = await runChat(chatModel("deepseek-ai/DeepSeek-V4-Pro-0813"), {
      prompt: "Say ok and nothing else.",
      reasoning: undefined, // off → reasoning_effort=none
      maxTokens: 8,
    });
    creditsSpent += dsTier;
    ledger.push(
      `${dsEntry.id} chat max_tokens=8 (off) → status ${e.status}, ` +
        `in=${e.usage.input} out=${e.usage.output}, tier=${dsTier} 魔粒`,
    );
    report(
      "E: chat generation + usage (PAID)",
      e.status === 200 && !e.errorMessage && e.usage.output > 0,
      [
        `sent reasoning_effort=${JSON.stringify(e.sent.reasoning_effort)} max_tokens=${e.sent.max_tokens}`,
        `usage: input=${e.usage.input} output=${e.usage.output} reasoning=${(e.usage as any).reasoning ?? "n/a"}`,
        `answer: ${JSON.stringify(e.text.slice(0, 40))}; finish: ${e.stopReason}`,
        `spent tier ${dsTier} 魔粒 (per-call credit, no FX)`,
      ].join("\n"),
    );

    const qwenEntry = CATALOG_BY_ID.get("Qwen/Qwen3.8-27B")!;
    const qwenTier = qwenEntry.magicube ?? 0;
    const f = await runResponses(responsesModel("Qwen/Qwen3.8-27B"), {
      input: "Say OK",
      maxOutputTokens: 16,
      reasoning: "high",
    });
    creditsSpent += qwenTier;
    ledger.push(
      `${qwenEntry.id} responses max_output_tokens=16 (high) → status ${f.status}, ` +
        `in=${f.usage.input} out=${f.usage.output}, tier=${qwenTier} 魔粒`,
    );
    report(
      "F: Create Responses acceptance (PAID)",
      f.status === 200 && !f.errorMessage && (f.text.length > 0 || f.reasoning.length > 0),
      [
        `sent reasoning=${JSON.stringify(f.sent.reasoning)} max_output_tokens=${f.sent.max_output_tokens}`,
        `answer chars: ${f.text.length}; reasoning chars: ${f.reasoning.length}`,
        `finish: ${f.stopReason}; spent tier ${qwenTier} 魔粒`,
      ].join("\n"),
    );
  }

  console.log(`\nPaid ledger (${ledger.length} metered calls):\n${ledger.map((row) => `  ${row}`).join("\n")}`);
  console.log(`Total Magicube credits this run: ${creditsSpent} (no FX published; no USD figure exists)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
