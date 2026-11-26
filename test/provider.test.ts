import assert from "node:assert/strict";
import test, { describe, afterEach } from "node:test";
import type {
  AuthContext,
  ProviderAuthInteraction,
  ProviderStreams,
} from "@earendil-works/pi-ai";
import { normalizeContext } from "@earendil-works/pi-ai";
import { DEFAULT_BASE_URL, PROVIDER_ID } from "../models.ts";
import {
  API_KEY_AUTH_NAME,
  API_KEYS_URL,
  API_KEY_ENV_VAR,
  BASE_URL_ENV_VAR,
  buildModelScopeProvider,
  modelScopeApiKeyAuth,
  resolveBaseUrl,
} from "../provider.ts";

const unused: ProviderStreams = {
  stream: () => {
    throw new Error("not used");
  },
  streamSimple: () => {
    throw new Error("not used");
  },
};

function authContext(env: Record<string, string>): AuthContext {
  return {
    env: async (name: string) => env[name],
    fileExists: async () => false,
  };
}

function interaction(entered: string): ProviderAuthInteraction & {
  notifications: { message: string; links?: readonly { url: string; label?: string }[] }[];
} {
  const notifications: { message: string; links?: readonly { url: string; label?: string }[] }[] = [];
  return {
    signal: new AbortController().signal,
    notifications,
    notify: (event) => {
      if (event.type === "info") notifications.push({ message: event.message, links: event.links });
    },
    prompt: async () => entered,
  };
}

describe("resolveBaseUrl", () => {
  const realEnv = process.env[BASE_URL_ENV_VAR];
  afterEach(() => {
    if (realEnv === undefined) delete process.env[BASE_URL_ENV_VAR];
    else process.env[BASE_URL_ENV_VAR] = realEnv;
  });

  test("defaults to the CN v1 endpoint", () => {
    assert.equal(resolveBaseUrl(() => undefined), DEFAULT_BASE_URL);
    assert.equal(DEFAULT_BASE_URL, "https://api-inference.modelscope.cn/v1");
  });

  test("honours an override, trimmed and without a trailing slash", () => {
    assert.equal(
      resolveBaseUrl(() => "  https://api-inference.modelscope.ai/v1///  "),
      "https://api-inference.modelscope.ai/v1",
    );
  });

  test("ignores a blank override", () => {
    assert.equal(resolveBaseUrl(() => "   "), DEFAULT_BASE_URL);
  });
});

describe("api key auth", () => {
  const auth = modelScopeApiKeyAuth();

  test("is named for the /login list", () => {
    assert.equal(auth.name, API_KEY_AUTH_NAME);
  });

  test("login points at the token page before prompting", async () => {
    const ui = interaction("ms-00000000-0000-0000-0000-000000000000");
    const credential = await auth.login!(ui);
    assert.deepEqual(credential, {
      type: "api_key",
      key: "ms-00000000-0000-0000-0000-000000000000",
    });
    assert.equal(ui.notifications.length, 1);
    assert.deepEqual(ui.notifications[0].links, [
      { url: API_KEYS_URL, label: "ModelScope access tokens" },
    ]);
  });

  test("login trims whitespace from a pasted key", async () => {
    const credential = await auth.login!(interaction("  ms-00000000-0000-0000-0000-000000000000\n"));
    assert.match(credential.key!, /^ms-[0-9a-f-]{36}$/);
  });

  test("login refuses an empty key", async () => {
    await assert.rejects(() => auth.login!(interaction("   \n")), /No API key entered/);
  });

  test("login warns about an unexpected shape but still saves it", async () => {
    const ui = interaction("not-a-token");
    const credential = await auth.login!(ui);
    assert.equal(credential.key, "not-a-token");
    assert.equal(ui.notifications.length, 2, "token-page link plus the shape warning");
    assert.match(ui.notifications[1].message, /does not look like a ModelScope token/);
  });

  test("resolve prefers the stored credential and trims it", async () => {
    const result = await auth.resolve({
      ctx: authContext({ [API_KEY_ENV_VAR]: "ms_env" }),
      credential: { type: "api_key", key: "  ms_stored \n" },
      signal: new AbortController().signal,
    });
    assert.equal(result?.auth.apiKey, "ms_stored");
  });

  test("resolve falls back to the environment variable and names it", async () => {
    const result = await auth.resolve({
      ctx: authContext({ [API_KEY_ENV_VAR]: "  ms_from_env\n" }),
      signal: new AbortController().signal,
    });
    assert.equal(result?.auth.apiKey, "ms_from_env");
    assert.equal(result?.source, API_KEY_ENV_VAR);
  });

  test("resolve reports unconfigured when neither source has a key", async () => {
    assert.equal(
      await auth.resolve({ ctx: authContext({}), signal: new AbortController().signal }),
      undefined,
    );
    assert.equal(
      await auth.resolve({
        ctx: authContext({}),
        credential: { type: "api_key", key: "   " },
        signal: new AbortController().signal,
      }),
      undefined,
    );
  });
});

describe("buildModelScopeProvider", () => {
  const api = {
    "openai-completions": unused,
    "openai-responses": unused,
  };

  test("registers under the expected identity with api-key auth", () => {
    const provider = buildModelScopeProvider(api);
    assert.equal(provider.id, PROVIDER_ID);
    assert.equal(provider.name, "ModelScope");
    assert.equal(provider.baseUrl, DEFAULT_BASE_URL);
    assert.ok(provider.auth.apiKey, "api-key auth must be present");
    assert.equal(provider.auth.oauth, undefined);
    assert.equal(typeof provider.auth.apiKey!.login, "function");
    assert.equal(typeof provider.auth.apiKey!.resolve, "function");
  });

  test("serves the curated catalog synchronously on both surfaces", () => {
    const provider = buildModelScopeProvider(api);
    const models = provider.getModels();
    // 38 in CATALOG, but 3 are pickerExclude (image/judge) — picker sees 35.
    assert.equal(models.length, 35);
    const apis = new Set(models.map((m) => m.api));
    assert.deepEqual([...apis].sort(), ["openai-completions", "openai-responses"]);
  });

  test("opts into dynamic refresh so new listing ids appear", () => {
    assert.equal(typeof buildModelScopeProvider(api).refreshModels, "function");
  });

  test("propagates a custom base url to every model", () => {
    const provider = buildModelScopeProvider(api, "https://proxy.example.com/ms/v1");
    assert.equal(provider.baseUrl, "https://proxy.example.com/ms/v1");
    for (const model of provider.getModels()) {
      assert.equal(model.baseUrl, "https://proxy.example.com/ms/v1");
    }
  });

  test("sends chat models through the injected completions adapter", () => {
    let calls = 0;
    const counting: ProviderStreams = {
      stream: () => {
        calls++;
        throw new Error("completions");
      },
      streamSimple: unused.streamSimple,
    };
    const provider = buildModelScopeProvider({ "openai-completions": counting, "openai-responses": unused });
    const model = provider.getModels().find((m) => m.api === "openai-completions")!;
    assert.throws(
      () => provider.stream(model, normalizeContext({ messages: [] })),
      /completions/,
    );
    assert.equal(calls, 1);
  });

  test("sends Responses-pinned models through the responses adapter", () => {
    let calls = 0;
    const counting: ProviderStreams = {
      stream: () => {
        calls++;
        throw new Error("responses");
      },
      streamSimple: unused.streamSimple,
    };
    const provider = buildModelScopeProvider({ "openai-completions": unused, "openai-responses": counting });
    const model = provider.getModels().find((m) => m.api === "openai-responses")!;
    assert.equal(model.id, "Qwen/Qwen3.5-122B-A10B");
    assert.throws(
      () => provider.stream(model, normalizeContext({ messages: [] })),
      /responses/,
    );
    assert.equal(calls, 1);
  });
});
