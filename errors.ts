/**
 * Error-message clarification for the ModelScope API-Inference gateway.
 *
 * Step 0 of the house recipe is "print what pi composes before writing a
 * rewrite". Driving pi-ai's real completions adapter against the recorded
 * 2026-11-26 bodies produces exactly `<status>: <JSON body>` (the OpenAI SDK
 * keeps `error.error` and pi's `formatProviderError` flattens it), so the
 * vendor's own message and code survive into `errorMessage` and pi's
 * classifiers already see them. That makes most rewrites readability only —
 * and one rewrite load-bearing:
 *
 *  - HTTP 429 `{"message":"insufficient balance"}` is a *billing* state, but
 *    pi's retry classifier only deny-lists `insufficient_quota` / `billing` /
 *    `quota exceeded`; the literal string `insufficient balance` matches none,
 *    so the generic `429` allow-list makes pi retry a permanent failure for
 *    its whole retry budget. The rewrite says "billing" explicitly and is
 *    asserted against pi's real `isRetryableAssistantError` (raw = retryable,
 *    rewritten = not).
 *  - HTTP 401 invalid token and HTTP 403 email-verification lock are two
 *    different account problems collapsed into opaque status lines. They get
 *    distinct sentences naming the fix (token page vs account settings).
 *  - HTTP 429 `insufficient_quota` / "exceeded your current quota" is already
 *    non-retryable in pi; the balance rewrite still gives it a readable form.
 *
 * Deliberately NOT here: an overflow rewrite. No context-overflow wording was
 * recorded (the oversized-prompt probe was intentionally never run — an
 * accepted overshoot is billed in full). The gateway is DashScope-backed and
 * answers quota failures with Alibaba Model Studio's exact text; pi's own
 * overflow catalog already carries the DashScope/Qwen wording
 * (`Range of input length should be [1, X]`). Treat that as a hypothesis and
 * measure it live before adding a regex (README § What to verify with a live
 * key).
 */

import {
  ACCOUNT_SETTINGS_URL,
  API_KEYS_URL,
  LIMITS_URL,
  PROVIDER_ID,
} from "./models.ts";

/** Measured verbatim: the 401 body for a missing/invalid/revoked token. */
const AUTH_FAILURE_RE =
  /Authentication failed, please make sure that a valid ModelScope token is supplied/i;

/** Measured verbatim: the 403 email-verification lock (19 of 35 keys). */
const ACCOUNT_LOCK_RE = /complete your profile via email verification/i;

/**
 * Measured balance/quota shapes: HTTP 429 `insufficient balance` (3 of 35
 * keys) and HTTP 429 `insufficient_quota` with the Alibaba help link.
 */
const BALANCE_RE = /insufficient balance|insufficient_quota|exceeded your current quota/i;

/** True for the two transient throttles this gateway uses — never clarify them. */
const THROTTLE_RE = /limit_burst_rate|该模型当前访问量过大|rate increased too quickly/i;

/**
 * Readability + retry semantics for a balance/quota exhaustion. Keeps the
 * original text, names the billing nature (so pi's deny-list fires) and says
 * plainly that the key itself was accepted — rotating it cannot help on one
 * shared account.
 */
export function clarifyBalanceErrorMessage(errorMessage: string): string | undefined {
  const trimmed = errorMessage.trim();
  if (!BALANCE_RE.test(trimmed)) return undefined;
  return (
    `${PROVIDER_ID}: account balance/quota exhausted (HTTP 429) — this is a billing ` +
    "state, not a transient throttle and not a bad key. The key was accepted; rotating " +
    "keys on the same account will not help because the account shares one balance. " +
    `Per-call credit policy: ${LIMITS_URL}. Original message: ` +
    errorMessage
  );
}

/** Readability for the 401 invalid-token shape. */
export function clarifyAuthErrorMessage(errorMessage: string): string | undefined {
  const trimmed = errorMessage.trim();
  if (!AUTH_FAILURE_RE.test(trimmed)) return undefined;
  return (
    `${PROVIDER_ID}: authentication failed (HTTP 401) — the API key is missing, invalid ` +
    `or revoked. Create one at ${API_KEYS_URL}, then run /login ${PROVIDER_ID} or update ` +
    "MODELSCOPE_API_KEY. (An exhausted credit balance is a different failure, handled " +
    "separately — this status means the credential itself was rejected.) " +
    "Original message: " +
    errorMessage
  );
}

/** Readability for the 403 email-verification lock — a different fix from 401. */
export function clarifyAccountLockMessage(errorMessage: string): string | undefined {
  const trimmed = errorMessage.trim();
  if (!ACCOUNT_LOCK_RE.test(trimmed)) return undefined;
  return (
    `${PROVIDER_ID}: the account is locked pending email verification (HTTP 403). ` +
    `Magicubes are only available to verified accounts — complete the profile at ` +
    `${ACCOUNT_SETTINGS_URL}, then retry. (Not an invalid key: a bad token answers 401.) ` +
    "Original message: " +
    errorMessage
  );
}

export interface ClarifiableMessage {
  role: string;
  stopReason?: string;
  provider?: string;
  errorMessage?: string;
}

/**
 * True when an assistant error belongs to this provider and matches one of the
 * three clarified shapes. Transient throttles are excluded so pi keeps its
 * normal retry behaviour on them.
 */
export function shouldClarify(message: ClarifiableMessage): boolean {
  if (message.role !== "assistant" || message.stopReason !== "error") return false;
  if (message.provider !== PROVIDER_ID) return false;
  const text = message.errorMessage?.trim();
  if (!text) return false;
  if (THROTTLE_RE.test(text)) return false;
  return (
    AUTH_FAILURE_RE.test(text) ||
    ACCOUNT_LOCK_RE.test(text) ||
    BALANCE_RE.test(text)
  );
}

/**
 * Ordered, first-match-wins rewrite used by the `message_end` hook. Balance is
 * checked before auth because an exhausted-account 429 must never be turned
 * into a credential hint; the account lock is more specific than the generic
 * auth sentence.
 */
export function clarifyErrorMessage(errorMessage: string): string | undefined {
  if (THROTTLE_RE.test(errorMessage.trim())) return undefined;
  return (
    clarifyBalanceErrorMessage(errorMessage) ??
    clarifyAccountLockMessage(errorMessage) ??
    clarifyAuthErrorMessage(errorMessage)
  );
}
