/**
 * Fake-pi entry test: import the real extension default export with a stubbed
 * `ExtensionAPI` and assert the wiring (provider + two hooks), then drive the
 * hooks with the message shapes pi passes them. The preload aliases
 * "@earendil-works/pi-ai" to the compat entrypoint so `index.ts` imports.
 */

import assert from "node:assert/strict";
import test, { describe } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import modelscopeExtension from "../index.ts";

type Handler = (event: any, context?: any) => any;

function fakePi(): { pi: ExtensionAPI; handlers: Map<string, Handler[]>; providers: any[] } {
  const handlers = new Map<string, Handler[]>();
  const providers: any[] = [];
  const pi = {
    on: (event: string, handler: Handler) => {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
      return () => {};
    },
    registerProvider: (provider: any) => {
      providers.push(provider);
    },
    registerCommand: () => {},
  } as unknown as ExtensionAPI;
  return { pi, handlers, providers };
}

/** pi applies a message_end replacement in place; mirror that for chained asserts. */
function replaceInPlace(target: Record<string, unknown>, replacement: Record<string, unknown>): void {
  for (const key of Object.keys(target)) delete target[key];
  Object.assign(target, replacement);
}

function run(handlers: Map<string, Handler[]>, event: string, payload: any, context?: any): any {
  const list = handlers.get(event) ?? [];
  let result: any;
  for (const handler of list) result = handler(payload, context) ?? result;
  return result;
}

const BALANCE =
  '429: {"message":"insufficient balance","request_id":"00000000-0000-4000-8000-000000000022"}';
const ACCOUNT_LOCK =
  '403: {"message":"For account security, please complete your profile via email verification. ModelScope Magicubes is only available to verified accounts. Please refer to https://modelscope.cn/my/settings/account","request_id":"x"}';
const AUTH =
  '401: {"message":"Authentication failed, please make sure that a valid ModelScope token is supplied.","request_id":"y"}';

describe("extension wiring", () => {
  test("registers the modelscope provider and exactly two hooks (no payload hook)", () => {
    const { pi, handlers, providers } = fakePi();
    modelscopeExtension(pi);
    assert.equal(providers.length, 1);
    assert.equal(providers[0].id, "modelscope");
    assert.equal(providers[0].name, "ModelScope");
    // No before_provider_request handler: every shape pi sends was probed or
    // ruled out, and adding one later must be a deliberate act.
    assert.deepEqual([...handlers.keys()].sort(), ["message_end", "turn_end"]);
    assert.equal(handlers.has("before_provider_request"), false);
  });
});

describe("message_end rewrite", () => {
  test("clarifies a billing 429 and keeps the original text", () => {
    const { pi, handlers } = fakePi();
    modelscopeExtension(pi);
    const result = run(handlers, "message_end", {
      message: { role: "assistant", stopReason: "error", provider: "modelscope", errorMessage: BALANCE },
    });
    assert.match(result.message.errorMessage, /billing/);
    assert.ok(result.message.errorMessage.includes("insufficient balance"));
  });

  test("gives the 403 email lock and the 401 invalid token different sentences", () => {
    const { pi, handlers } = fakePi();
    modelscopeExtension(pi);
    const lock = run(handlers, "message_end", {
      message: { role: "assistant", stopReason: "error", provider: "modelscope", errorMessage: ACCOUNT_LOCK },
    });
    assert.match(lock.message.errorMessage, /email verification/);
    const auth = run(handlers, "message_end", {
      message: { role: "assistant", stopReason: "error", provider: "modelscope", errorMessage: AUTH },
    });
    assert.match(auth.message.errorMessage, /authentication failed/);
  });

  test("leaves other providers and non-matching errors alone", () => {
    const { pi, handlers } = fakePi();
    modelscopeExtension(pi);
    assert.equal(
      run(handlers, "message_end", {
        message: { role: "assistant", stopReason: "error", provider: "openai", errorMessage: BALANCE },
      }),
      undefined,
    );
    assert.equal(
      run(handlers, "message_end", {
        message: { role: "user", stopReason: "error", provider: "modelscope", errorMessage: BALANCE },
      }),
      undefined,
    );
    assert.equal(
      run(handlers, "message_end", {
        message: { role: "assistant", stopReason: "error", provider: "modelscope", errorMessage: "400: {\"message\":\"Range of max_tokens should be [1, 65536]\"}" },
      }),
      undefined,
    );
  });
});

describe("turn_end persistent help", () => {
  function errorStop(errorMessage: string) {
    return { role: "assistant", stopReason: "error", provider: "modelscope", errorMessage };
  }

  test("appends a deduped entry per kind in the TUI", () => {
    const { pi, handlers } = fakePi();
    modelscopeExtension(pi);

    const balanceMessage = errorStop(BALANCE) as unknown as Record<string, unknown>;
    const balance = run(
      handlers,
      "turn_end",
      { outcome: "error", message: balanceMessage, entries: [] },
      { hasUI: true },
    );
    assert.equal(balance.entries.length, 1);
    assert.equal(balance.entries[0].customType, "modelscope-balance-help");

    const deduped = run(
      handlers,
      "turn_end",
      { outcome: "error", message: balanceMessage, entries: [{ customType: "modelscope-balance-help" }] },
      { hasUI: true },
    );
    assert.equal(deduped, undefined);

    // A different kind still gets its own entry.
    const both = run(
      handlers,
      "turn_end",
      { outcome: "error", message: errorStop(AUTH), entries: [{ customType: "modelscope-balance-help" }] },
      { hasUI: true },
    );
    assert.equal(both.entries.length, 2);
    assert.equal(both.entries[1].customType, "modelscope-auth-help");
  });

  test("stays silent in print mode so `pi -p` still prints the error", () => {
    const { pi, handlers } = fakePi();
    modelscopeExtension(pi);
    const result = run(
      handlers,
      "turn_end",
      { outcome: "error", message: errorStop(ACCOUNT_LOCK), entries: [] },
      { hasUI: false },
    );
    assert.equal(result, undefined);
  });

  test("does not fire on a completed turn", () => {
    const { pi, handlers } = fakePi();
    modelscopeExtension(pi);
    const result = run(
      handlers,
      "turn_end",
      { outcome: "completed", message: errorStop(BALANCE), entries: [] },
      { hasUI: true },
    );
    assert.equal(result, undefined);
  });
});
