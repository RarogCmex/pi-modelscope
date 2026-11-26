/**
 * Provider assembly.
 *
 * Split out from `index.ts` so it loads under plain Node (and `node --test`):
 * everything here resolves through pi-ai's core entrypoint. The two symbols
 * that do not — `openAICompletionsApi` / `openAIResponsesApi`, which pi's
 * loader serves from the compat entrypoint — are injected by `index.ts`.
 */

import {
  createProvider,
  envApiKeyAuth,
  type ApiKeyAuth,
  type Provider,
  type ProviderStreams,
} from "@earendil-works/pi-ai";
import { fetchModelScopeModels } from "./discovery.ts";
import {
  API_KEYS_URL,
  buildModels,
  DEFAULT_BASE_URL,
  resolveSurface,
  type GatewayApi,
  type Surface,
} from "./models.ts";

export { API_KEYS_URL };
export const API_KEY_AUTH_NAME = "ModelScope API key";
export const API_KEY_ENV_VAR = "MODELSCOPE_API_KEY";
export const BASE_URL_ENV_VAR = "MODELSCOPE_BASE_URL";

type EnvReader = (name: string) => string | undefined;

const processEnv: EnvReader = (name) =>
  typeof process !== "undefined" ? process.env?.[name] : undefined;

/** Endpoint override for a proxy, a mirror, or the `.ai` international host. */
export function resolveBaseUrl(env: EnvReader = processEnv): string {
  const trimmed = env(BASE_URL_ENV_VAR)?.trim().replace(/\/+$/, "");
  return trimmed ? trimmed : DEFAULT_BASE_URL;
}

/** Access-token shape observed in secret.env: `ms-<uuid>` or a bare UUID. */
const TOKEN_SHAPE_RE = /^(ms-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Standard stored-key-then-env resolution with two ModelScope touches: the
 * token-page link during `/login`, and whitespace trimming on both paths (a
 * key pasted with a trailing newline is rejected as if revoked).
 */
export function modelScopeApiKeyAuth(): ApiKeyAuth {
  const base = envApiKeyAuth(API_KEY_AUTH_NAME, [API_KEY_ENV_VAR]);
  return {
    ...base,

    async login(interaction) {
      interaction.signal.throwIfAborted();
      interaction.notify({
        type: "info",
        message: "Create a ModelScope access token:",
        links: [{ url: API_KEYS_URL, label: "ModelScope access tokens" }],
      });
      const entered = await interaction.prompt({
        type: "secret",
        message: API_KEY_AUTH_NAME,
        placeholder: "ms-…",
      });
      interaction.signal.throwIfAborted();
      const key = entered.trim();
      if (!key) throw new Error("No API key entered.");
      if (!TOKEN_SHAPE_RE.test(key)) {
        // Warn, never reject: token formats change and a wrong guess locks
        // users out of a working key.
        interaction.notify({
          type: "info",
          message:
            "That does not look like a ModelScope token (expected ms-<uuid>). Saving it regardless.",
        });
      }
      return { type: "api_key", key };
    },

    async resolve(input) {
      const resolved = await base.resolve(input);
      const key = resolved?.auth.apiKey?.trim();
      if (!resolved || !key) return undefined;
      return { ...resolved, auth: { ...resolved.auth, apiKey: key } };
    },
  };
}

/** Both registered surfaces; per-model routing lives in each model's `api`. */
export interface ModelScopeApis {
  "openai-completions": ProviderStreams;
  "openai-responses": ProviderStreams;
}

/**
 * Build the `modelscope` provider.
 *
 * `models` is the curated baseline (38 live ids), always present and never
 * network-dependent. `fetchModels` layers the anonymous listing on top:
 * additive and unknowns-only, so a new id appears without an edit while a
 * failed listing degrades to the baseline.
 */
export function buildModelScopeProvider(
  api: ModelScopeApis,
  baseUrl: string = resolveBaseUrl(),
  surface: Surface = resolveSurface(),
): Provider<GatewayApi> {
  return createProvider<GatewayApi>({
    id: "modelscope",
    name: "ModelScope",
    baseUrl,
    auth: { apiKey: modelScopeApiKeyAuth() },
    models: buildModels(baseUrl, surface),
    fetchModels: (context) => fetchModelScopeModels(baseUrl, context),
    api: { "openai-completions": api["openai-completions"], "openai-responses": api["openai-responses"] },
  });
}
