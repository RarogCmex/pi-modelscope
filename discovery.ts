/**
 * Live model discovery — the dynamic half of a curated catalog.
 *
 * `GET /v1/models` is anonymous and unscoped: probed on 2026-11-26 with 35
 * distinct keys, every authenticated response was byte-identical to the
 * anonymous listing (re-confirmed unscoped on 2026-12-16). So discovery needs
 * no credential and must not be used as a key oracle. It is also not an
 * entitlement oracle: several listed ids answer `400 "has no provider
 * supported"` / `"Unsupported model"` (see README).
 *
 * The overlay is deliberately **additive** and **unknowns-only**: known ids
 * keep their curated windows/thinking/currency, and a failed or empty listing
 * leaves the baseline untouched instead of emptying the picker.
 */

import type { RefreshModelsContext } from "@earendil-works/pi-ai";
import { CATALOG_BY_ID } from "./catalog.ts";
import {
  resolveSurface,
  unknownModelToModel,
  type ModelScopeModel,
} from "./models.ts";

/** `GET /v1/models` body: {"object":"list","data":[{"id":"Owner/Name",…}]}. */
interface ModelsResponse {
  object?: string;
  data?: { id?: unknown }[];
}

/**
 * Modalities that must never reach a coding agent's picker if the listing ever
 * grows beyond the chat roster. Independent from the curated set (which is
 * already decided), this is the filter for future ids.
 */
const EXCLUDED =
  /(embed|rerank|bge|vector|whisper|stt|tts|asr|speech|audio|image|video|vision|ocr|translate|transliter|diariz|judge|reranker)/i;

/** Pull model ids out of a `/v1/models` body. Pure so it is testable offline. */
export function parseModelIds(payload: unknown): string[] {
  if (typeof payload !== "object" || payload === null) return [];
  const data = (payload as ModelsResponse).data;
  if (!Array.isArray(data)) return [];
  const ids: string[] = [];
  for (const entry of data) {
    if (typeof entry !== "object" || entry === null) continue;
    const id = (entry as { id?: unknown }).id;
    if (typeof id !== "string" || !id.trim()) continue;
    const trimmed = id.trim();
    // A full ModelScope repo id is `Owner/Name`; anything else is not a model.
    if (!trimmed.includes("/")) continue;
    if (EXCLUDED.test(trimmed)) continue;
    ids.push(trimmed);
  }
  return [...new Set(ids)];
}

/**
 * Overlay for discovered ids the catalog does not know. Known ids are skipped
 * so a plugin update to curated windows/thinking wins without waiting for a
 * refresh; alias-normalised (exact match, since ids are case-sensitive repo
 * paths).
 */
export function buildOverlay(
  ids: readonly string[],
  baseUrl: string,
  surface: ReturnType<typeof resolveSurface> = resolveSurface(),
  known: ReadonlySet<string> = new Set(CATALOG_BY_ID.keys()),
): ModelScopeModel[] {
  return ids
    .filter((id) => !known.has(id))
    .map((id) => unknownModelToModel(id, baseUrl, surface));
}

/**
 * `fetchModels` implementation. Never throws: returning `[]` leaves the
 * curated baseline (and any previously persisted overlay) untouched, so an
 * offline start degrades to "static catalog" instead of "broken provider".
 */
export async function fetchModelScopeModels(
  baseUrl: string,
  context: RefreshModelsContext,
  timeoutMs = 8_000,
): Promise<ModelScopeModel[]> {
  if (!context.allowNetwork || context.signal.aborted) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  context.signal.addEventListener("abort", onAbort, { once: true });

  try {
    const url = `${baseUrl.replace(/\/+$/, "")}/models`;
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return [];
    const ids = parseModelIds(await response.json());
    return buildOverlay(ids, baseUrl);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    context.signal.removeEventListener("abort", onAbort);
  }
}
