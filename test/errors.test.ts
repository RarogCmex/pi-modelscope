import assert from "node:assert/strict";
import test, { describe } from "node:test";
import { isContextOverflow, isRetryableAssistantError } from "@earendil-works/pi-ai";
import {
  clarifyAccountLockMessage,
  clarifyAuthErrorMessage,
  clarifyBalanceErrorMessage,
  clarifyErrorMessage,
  shouldClarify,
} from "../errors.ts";

/**
 * The exact strings pi composes from the recorded 2026-11-26 gateway bodies.
 * They were produced by driving pi-ai's real completions adapter against each
 * recorded body (the OpenAI SDK unwraps the `error` envelope), not typed by
 * hand. Source: research/providers/modelscope/raw/probe-results.json.
 */
const AUTH_401 =
  '401: {"message":"Authentication failed, please make sure that a valid ModelScope token is supplied.","request_id":"00000000-0000-4000-8000-000000000023"}';
const ACCOUNT_LOCK_403 =
  '403: {"message":"For account security, please complete your profile via email verification. ModelScope Magicubes is only available to verified accounts. Please refer to https://modelscope.cn/my/settings/account","request_id":"63e09b25-22f8-4c86-a0d1-bcb983"}';
const BALANCE_429 =
  '429: {"message":"insufficient balance","request_id":"00000000-0000-4000-8000-000000000022"}';
const QUOTA_429 =
  '429: {"message":"You exceeded your current quota, please check your plan and billing details. For details, see: https://help.aliyun.com/zh/model-studio/error-code#token-limit","type":"insufficient_quota","param":null,"code":"insufficient_quota"}';
const THROTTLE_429 =
  '429: {"code":"1305","message":"该模型当前访问量过大，请您稍后再试"}';
const CAP_400 =
  '400: {"message":"<400> InternalError.Algo.InvalidParameter: Range of max_tokens should be [1, 65536]","type":"invalid_request_error","param":null,"code":"invalid_parameter_error"}';

function assistant(errorMessage: string) {
  return {
    role: "assistant" as const,
    stopReason: "error" as const,
    provider: "modelscope",
    errorMessage,
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    content: [],
    timestamp: 0,
  } as any;
}

describe("balance/quota clarification (the load-bearing rewrite)", () => {
  test("raw `insufficient balance` IS retryable — the control that proves the rewrite is needed", () => {
    // pi's deny-list knows insufficient_quota/billing/quota exceeded, but not
    // this gateway's literal "insufficient balance"; the generic 429 allow-list
    // then retries a permanent billing failure for the whole budget.
    assert.equal(isRetryableAssistantError(assistant(BALANCE_429)), true);
  });

  test("the rewrite makes a permanent billing state non-retryable", () => {
    const rewritten = clarifyBalanceErrorMessage(BALANCE_429)!;
    assert.ok(rewritten.includes("billing"));
    assert.equal(isRetryableAssistantError(assistant(rewritten)), false);
    assert.equal(isContextOverflow(assistant(rewritten)), false);
    // Keep the original for debugging.
    assert.ok(rewritten.includes("insufficient balance"));
  });

  test("already-non-retryable `insufficient_quota` stays non-retryable and gets readable", () => {
    assert.equal(isRetryableAssistantError(assistant(QUOTA_429)), false);
    const rewritten = clarifyBalanceErrorMessage(QUOTA_429)!;
    assert.equal(isRetryableAssistantError(assistant(rewritten)), false);
    assert.equal(isContextOverflow(assistant(rewritten)), false);
  });

  test("the two balance shapes are disjoint from the auth/account rewrites", () => {
    assert.equal(clarifyBalanceErrorMessage(AUTH_401), undefined);
    assert.equal(clarifyBalanceErrorMessage(ACCOUNT_LOCK_403), undefined);
    assert.equal(clarifyAuthErrorMessage(BALANCE_429), undefined);
    assert.equal(clarifyAccountLockMessage(BALANCE_429), undefined);
  });
});

describe("auth and account-lock clarification", () => {
  test("the 401 becomes an actionable credential sentence", () => {
    const clarified = clarifyAuthErrorMessage(AUTH_401)!;
    assert.ok(clarified.includes("401"));
    assert.ok(clarified.includes("https://modelscope.cn/my/myaccesstoken"));
    assert.ok(clarified.includes("/login modelscope"));
    assert.ok(clarified.includes("MODELSCOPE_API_KEY"));
    assert.equal(isRetryableAssistantError(assistant(clarified)), false);
    assert.equal(isContextOverflow(assistant(clarified)), false);
  });

  test("the 403 email-verification lock names a different fix from the 401", () => {
    const clarified = clarifyAccountLockMessage(ACCOUNT_LOCK_403)!;
    assert.ok(clarified.includes("email verification"));
    assert.ok(clarified.includes("https://modelscope.cn/my/settings/account"));
    assert.equal(clarifyAuthErrorMessage(ACCOUNT_LOCK_403), undefined);
    assert.equal(clarifyAccountLockMessage(AUTH_401), undefined);
    assert.equal(isRetryableAssistantError(assistant(clarified)), false);
  });
});

describe("ordered chain and guards", () => {
  test("clarifyErrorMessage applies balance before auth/account, and leaves everything else alone", () => {
    assert.match(clarifyErrorMessage(BALANCE_429)!, /billing/);
    assert.match(clarifyErrorMessage(ACCOUNT_LOCK_403)!, /email verification/);
    assert.match(clarifyErrorMessage(AUTH_401)!, /authentication failed/);
    assert.equal(clarifyErrorMessage(CAP_400), undefined);
    assert.equal(clarifyErrorMessage("500 internal error"), undefined);
  });

  test("a transient throttle is never clarified, so pi keeps retrying it", () => {
    assert.equal(clarifyErrorMessage(THROTTLE_429), undefined);
    assert.equal(shouldClarify(assistant(THROTTLE_429)), false);
    assert.equal(isRetryableAssistantError(assistant(THROTTLE_429)), true);
  });

  test("shouldClarify is guarded to this provider and error stops", () => {
    assert.equal(shouldClarify(assistant(BALANCE_429)), true);
    assert.equal(
      shouldClarify({ ...assistant(BALANCE_429), provider: "openai" }),
      false,
    );
    assert.equal(
      shouldClarify({ ...assistant(BALANCE_429), stopReason: "stop" }),
      false,
    );
    assert.equal(
      shouldClarify({ ...assistant(BALANCE_429), role: "user" }),
      false,
    );
    assert.equal(shouldClarify(assistant(CAP_400)), false);
  });
});
