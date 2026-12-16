/**
 * ModelScope API-Inference provider for pi.
 *
 * Registers `modelscope` as a first-class pi-ai provider: the live 43-id
 * catalog from `GET /v1/models`, Magicube-credit pricing published as zero +
 * a price note, family-dependent thinking control (Qwen `enable_thinking`
 * toggle, DeepSeek/GLM `reasoning_effort`), a mixed chat/responses surface map
 * with a chat downgrade, and a narrow error layer that separates an invalid
 * token (401) from an email-verification lock (403) from a billing exhaustion
 * (429 `insufficient balance`).
 *
 * Surfaces, decided explicitly (docs + live probes 2026-11-26):
 *   - chat completions — universal floor, documented default, streaming
 *     verified (`chat.completion.chunk` with `delta.reasoning_content`);
 *   - Create Responses — pinned to Qwen3.5 / Qwen3.8 / Qwen4. Measured 200s:
 *     Qwen3.5-27B (2026-11-26; now no-provider), Qwen3.8-27B and Qwen4-35B-A3B
 *     (2026-12-16), DeepSeek-V4-Pro-0813 and DeepSeek-V4.1-Flash-1017
 *     (2026-12-16; the earlier "error envelope" was a string max_output_tokens).
 *     Family siblings inherit the overlay guess; catalog pins stay per-row.
 *   - `/v1/messages` — exists (JSON 405 on GET) but is NOT registered: it
 *     ignores `max_tokens` (measured `0` → 272 output tokens), so no client can
 *     bound spend on it. `MODELSCOPE_SURFACE` does not expose it either.
 *
 * There is deliberately **no `before_provider_request` hook**. Every payload
 * shape pi produces was probed or reasoned about and none needs rewriting:
 * `tools=[{function:{name}}]` without `parameters` is accepted (and ignored)
 * by the gateway, `max_completion_tokens` is silently ignored rather than
 * rejected (fixed by `compat.maxTokensField`), and both thinking vocabularies
 * are emitted by pi-ai's own compat flags. `test/wire-format.test.ts` asserts
 * the absence at the entry seam, so adding one later is a deliberate act.
 */

// NOTE on this import: pi's extension loader aliases the bare
// "@earendil-works/pi-ai" specifier to pi-ai's compat entrypoint, a strict
// superset of the core one that re-exports `openAICompletionsApi` and
// `openAIResponsesApi`. Subpaths other than /compat, /oauth, /models and
// /providers/all are NOT aliased. tsconfig.json mirrors the loader alias so
// `npm run typecheck` sees what pi sees. This is the only pi-runtime-only
// import in the package; everything else lives in modules plain Node can load,
// which is what makes them testable.
import { openAICompletionsApi, openAIResponsesApi } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  clarifyAccountLockMessage,
  clarifyAuthErrorMessage,
  clarifyBalanceErrorMessage,
  shouldClarify,
} from "./errors.ts";
import {
  ACCOUNT_SETTINGS_URL,
  API_KEYS_URL,
  LIMITS_URL,
  PROVIDER_ID,
  resolveSurface,
  SURFACE_ENV_VAR,
} from "./models.ts";
import { buildModelScopeProvider } from "./provider.ts";

export default function (pi: ExtensionAPI) {
  // Transient rewrite, guarded to this provider's error stops. Readability is
  // the goal; the balance rewrite is also load-bearing because pi's retry
  // classifier would otherwise retry a permanent billing 429 for its whole
  // budget. No overflow rewrite exists (no recorded wording — see errors.ts).
  pi.on("message_end", (event) => {
    const message = event.message;
    if (message.role !== "assistant") return;
    if (message.stopReason !== "error") return;
    if (message.provider !== PROVIDER_ID) return;
    if (!shouldClarify(message)) return;

    const errorMessage =
      clarifyBalanceErrorMessage(message.errorMessage ?? "") ??
      clarifyAccountLockMessage(message.errorMessage ?? "") ??
      clarifyAuthErrorMessage(message.errorMessage ?? "");
    if (!errorMessage) return;
    return { message: { ...message, errorMessage } };
  });

  // Persistent help entry so the fix survives scrolling. Gated on `ctx.hasUI`:
  // appending after the errored assistant message makes `pi -p` print nothing
  // at all. Deduped via customType so a re-emit cannot stack entries.
  pi.on("turn_end", (event, ctx) => {
    if (!ctx.hasUI) return;
    if (event.outcome !== "error") return;
    const msg = event.message as unknown as {
      role: string;
      stopReason?: string;
      provider?: string;
      errorMessage?: string;
    };
    if (!shouldClarify(msg)) return;

    const raw = msg.errorMessage ?? "";
    const kind = clarifyBalanceErrorMessage(raw)
      ? "balance"
      : clarifyAccountLockMessage(raw)
        ? "account"
        : "auth";
    const customType = `modelscope-${kind}-help`;
    if (event.entries.some((e) => (e as { customType?: string }).customType === customType))
      return;

    const content =
      kind === "balance"
        ? `ModelScope: account balance/quota exhausted (HTTP 429). The key itself was ` +
          "accepted, so rotating keys on this account will not help — the account shares one " +
          `balance. Per-call credit policy: ${LIMITS_URL}.`
        : kind === "account"
          ? `ModelScope: this account is locked pending email verification (HTTP 403). ` +
            `Complete the profile at ${ACCOUNT_SETTINGS_URL}; Magicubes are only available to ` +
            "verified accounts."
          : `ModelScope: authentication failed (HTTP 401) — the API key is missing, invalid or ` +
            `revoked. Create one at ${API_KEYS_URL}, then run \`/login ${PROVIDER_ID}\` or update ` +
            "MODELSCOPE_API_KEY.";

    return {
      entries: [
        ...event.entries,
        { type: "custom_message", customType, content, display: true },
      ],
    };
  });

  // `resolveSurface()` throws on an unrecognized MODELSCOPE_SURFACE before any
  // provider is registered, so a typo cannot silently change the wire surface.
  pi.registerProvider(
    buildModelScopeProvider(
      {
        "openai-completions": openAICompletionsApi(),
        "openai-responses": openAIResponsesApi(),
      },
      undefined,
      resolveSurface(),
    ),
  );
}

export { SURFACE_ENV_VAR };
