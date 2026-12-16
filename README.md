# pi-modelscope

A provider plugin for [pi](https://github.com/earendil-works/pi)
(`@earendil-works/pi-coding-agent`) targeting **ModelScope API-Inference**
(`https://api-inference.modelscope.cn/v1`, international `.ai` optional). npm
name: `@rarogcmex/pi-modelscope`. Registers the `modelscope` provider with the
live 43-id roster (40 in the picker; 3 listing-only ids are kept for listing
parity but excluded from the agent — see the catalog table), Magicube-credit pricing published as zero + a price note,
family-dependent thinking control, a mixed chat/responses surface map, `/login`
support, an anonymous listing overlay, and a narrow auth/quota error layer.

Everything a window, cap, price or thinking claim rests on is dated below and
was measured against the live gateway on **2026-11-26**, then refreshed against
the same host on **2026-12-16** (research lane in
`research/providers/modelscope/`; raw bodies in `raw/probe-results.json`). Where
a number was **not** measured it is marked UNVERIFIED and deliberately
conservative — the plugin never invents one.

## Install / use

```
pi install git:github.com/RarogCmex/pi-modelscope@main
# local checkout:  pi install ./
# one-shot:        pi -e ./index.ts
/login modelscope                     # or export MODELSCOPE_API_KEY=ms-...
pi --provider modelscope --model modelscope/Qwen/Qwen3.8-27B -p "hello"
```

Environment:

| Variable | Meaning |
|---|---|
| `MODELSCOPE_API_KEY` | ModelScope access token (`ms-<uuid>` or bare UUID). The stored `/login` credential wins over it. |
| `MODELSCOPE_BASE_URL` | Endpoint override (default `https://api-inference.modelscope.cn/v1`); use `https://api-inference.modelscope.ai/v1` for the intl host. Trailing slash stripped. |
| `MODELSCOPE_SURFACE` | `auto` (default) or `chat`. `chat` forces the completions floor on every id. An unrecognized value throws at load instead of silently changing the wire surface. |

Dev: `node scripts/link-pi.mjs` links the host pi's types into `node_modules/`;
then `npm run check` (typecheck + tests).

## The catalog

`GET /v1/models` is anonymous and unscoped: probed with 35 distinct keys, every
authenticated response was byte-identical to the anonymous listing (38 ids on
2026-11-26; **43 ids on 2026-12-16**). The curated baseline mirrors that roster
exactly; live discovery adds unknown ids on top, never re-emits known ones, and
filters non-chat modalities. Three ids in the baseline are listing-only (†) —
non-chat or judge/rerank — and excluded from the picker (40 ids visible to the
agent).

| Model id | Context | pi `max_tokens` | Surface | Thinking | 魔粒/call |
|---|---:|---:|---|---|---:|
| `deepseek-ai/DeepSeek-V4-Flash-0731` | 1M | 65 536 | openai-completions | effort none…max | — |
| `deepseek-ai/DeepSeek-V4-Pro` | 1M | 65 536 | openai-completions | effort none…max | — |
| `deepseek-ai/DeepSeek-V4-Pro-0813` | 1M | 65 536 | openai-responses | effort none…max | — |
| `deepseek-ai/DeepSeek-V4.1-Flash` | 1M | 65 536 | openai-completions | effort none…max | — |
| `deepseek-ai/DeepSeek-V4.1-Flash-1017` | 1M | 65 536 | openai-responses | effort none…max | 2 |
| `deepseek-ai/DeepSeek-V4.1-Flash-1214` ‡ | 1M | 65 536 | openai-responses | effort none…max | — |
| `early-access/EA-29B-A4B` | 32 768 | 4 096 | openai-completions | none | — |
| `MedAIBase/AntAngelMed` | 32 768 | 4 096 | openai-completions | none | — |
| `meituan-longcat/LongCat-Flash-Lite` | 131 072 | 32 768 | openai-completions | none | — |
| `MiniMax/MiniMax-M1-80k` | 81 920 | 32 768 | openai-completions | none | 1 |
| `MiniMax/MiniMax-M3` | 32 768 | 4 096 | openai-completions | none | — |
| `mistralai/Mistral-Large-Instruct-2407` | 131 072 | 32 768 | openai-completions | none | 1 |
| `moonshotai/Kimi-K3.1-Pro` | 32 768 | 4 096 | openai-completions | none | — |
| `MusePublic/Qwen-Image-Edit` † | 32 768 | 4 096 | openai-completions | none | — |
| `nex-agi/Nex-N2.5-mini` | 32 768 | 4 096 | openai-completions | none | 0.5 |
| `nex-agi/Nex-N2.5-Pro` | 32 768 | 4 096 | openai-completions | none | 1 |
| `opencompass/CompassJudger-1-32B-Instruct` † | 32 768 | 4 096 | openai-completions | none | 1 |
| `OpenGVLab/InternVL3_5-241B-A28B` | 32 768 | 4 096 | openai-completions | none | — |
| `PaddlePaddle/ERNIE-4.5-0.3B-PT` | 32 768 | 4 096 | openai-completions | none | — |
| `PaddlePaddle/ERNIE-4.5-21B-A3B-PT` | 32 768 | 4 096 | openai-completions | none | — |
| `PaddlePaddle/ERNIE-4.5-300B-A47B-PT` | 32 768 | 4 096 | openai-completions | none | — |
| `PaddlePaddle/ERNIE-4.5-VL-28B-A3B-PT` | 32 768 | 4 096 | openai-completions | none | — |
| `Qwen/Qwen-Image-Edit` † | 32 768 | 4 096 | openai-completions | none | — |
| `Qwen/Qwen3.5-122B-A10B` ‡ | 262 144 | 65 536 | openai-responses | toggle (enable_thinking) | 1 |
| `Qwen/Qwen3.5-27B` | 262 144 | 65 536 | openai-responses | toggle (enable_thinking) | 1 |
| `Qwen/Qwen3.5-35B-A3B` ‡ | 262 144 | 65 536 | openai-responses | toggle (enable_thinking) | 1 |
| `Qwen/Qwen3.5-397B-A17B` ‡ | 262 144 | 65 536 | openai-responses | toggle (enable_thinking) | 2 |
| `Qwen/Qwen3.8-27B` | 262 144 | 131 072 | openai-responses | toggle (enable_thinking) | 1 |
| `Qwen/Qwen3.8-Flash-Next` ‡ | 262 144 | 131 072 | openai-responses | toggle (enable_thinking) | 1 |
| `Qwen/Qwen4-35B-A3B` | 1M | 65 536 | openai-responses | toggle (enable_thinking) | — |
| `Shanghai_AI_Laboratory/Intern-S1` | 32 768 | 4 096 | openai-completions | none | — |
| `Shanghai_AI_Laboratory/Intern-S1-mini` | 32 768 | 4 096 | openai-completions | none | — |
| `Shanghai_AI_Laboratory/Intern-S2-Preview` | 32 768 | 4 096 | openai-completions | none | 1 |
| `stepfun-ai/Step-3.5-Flash` | 32 768 | 4 096 | openai-completions | none | — |
| `stepfun-ai/Step-3.7-Flash` | 32 768 | 4 096 | openai-completions | none | — |
| `stepfun-ai/Step-5-Preview` | 32 768 | 4 096 | openai-completions | none | — |
| `XGenerationLab/XiYanSQL-QwenCoder-32B-2412` | 131 072 | 32 768 | openai-completions | none | 1 |
| `XGenerationLab/XiYanSQL-QwenCoder-32B-2504` | 131 072 | 32 768 | openai-completions | none | 1 |
| `XingChen-AGI/Xing4.0-29B-A4B` | 262 144 | 4 096 | openai-completions | toggle (enable_thinking) | — |
| `XingChen-AGI/Xing4.0-29B-Intent` | 32 768 | 4 096 | openai-completions | effort none…max | — |
| `XingChen-AGI/Xing4.1-Preview` | 1M | 4 096 | openai-completions | toggle (enable_thinking) | — |
| `ZhipuAI/GLM-4.7-Flash` | 32 768 | 4 096 | openai-completions | none | — |
| `ZhipuAI/GLM-5.2` | 1M | 131 072 | openai-completions | effort none…max | 2 |

### Provenance legend (read before trusting a number)

- **Context 262 144 / 1M** — advertised by the Qwen3.5/3.8-27B and GLM-5.2 model
  cards (2026-11-26), plus Qwen4-35B-A3B (1,048,576 native, card 2026-12-08),
  Xing4.0-29B-A4B (256K native) and Xing4.1-Preview (1M native). Not enforced
  by a probe. DeepSeek's 1M is **family-informed** from a sibling integration;
  its card carries no context phrase.
- **pi `max_tokens` 65 536 / 131 072** — **measured** chat ceilings, read from
  the free rejection `Range of max_tokens should be [1, N]`. Qwen3.5-27B was
  65,536 on 2026-11-26 (the id now answers `has no provider supported`).
  Qwen3.8-27B and Qwen3.8-Flash-Next measured 131,072 on 2026-12-16. GLM-5.2
  was 131,072 on 2026-11-26 (same no-provider state on 2026-12-16). DeepSeek
  and Qwen4-35B-A3B use a conservative 65,536 clamp because their cap oracles
  are **dead** (`max_tokens=99999999` accepted with HTTP 200).
- **Everything else** — **UNVERIFIED**, set to the conservative 32 768 / 4 096 so
  pi compacts early rather than overflowing a window nobody measured. This is a
  safety choice, not a claim about the model.

**Table markers:**

- **†** — listing-only: the id appears in `GET /v1/models` and stays in the
  curated baseline for parity, but is excluded from the picker that pi's agent
  sees (non-chat modality or judge/rerank role). The 43-id baseline yields a
  40-id picker.
- **‡** — Responses surface is family-inferred, not behaviourally probed.
  Measured 200s: `Qwen/Qwen3.5-27B` (2026-11-26; now no-provider),
  `Qwen/Qwen3.8-27B` and `Qwen/Qwen4-35B-A3B` (2026-12-16). The other Qwen3.5
  ids and `Qwen3.8-Flash-Next` inherit the pin. Docs still say "Qwen3.5 only".
- **魔粒/call** — third-party rate sweep (magpie Modelscope Hub, 2026-11-19),
  **not independently verified**. `—` means no tier was published anywhere.
  The docs publish only the three classes 0.5 / 1 / 2 per call.

### Known failures (kept registered, because the listing serves them)

Entitlement is per model and changes over time; these were listed but measured
failing, and may recover:

| id | measured failure |
|---|---|
| `deepseek-ai/DeepSeek-V4.1-Flash` | `400 "has no provider supported"` (2026-11-26) |
| `moonshotai/Kimi-K3.1-Pro` | `400 "has no provider supported"` (2026-11-26) |
| `meituan-longcat/LongCat-Flash-Lite` | `400 "Unsupported model (model=LongCat-Flash-Chat)"` (2026-11-26) |
| `Qwen/Qwen3.5-27B` | `400 "has no provider supported"` on chat and `/responses` (2026-12-16) |
| `ZhipuAI/GLM-5.2` | `400 "has no provider supported"` (2026-12-16) |

## Design decisions

### Surfaces — three states, each dated

| Surface | State (2026-11-26) | Decision |
|---|---|---|
| `POST /v1/chat/completions` | exists, streaming verified | **Registered**, universal floor; documented default. |
| `POST /v1/responses` | exists; real 200 measured for Qwen3.5-27B (2026-11-26), Qwen3.8-27B and Qwen4-35B-A3B (2026-12-16); error envelope for DeepSeek | **Registered**, pinned per-model to Qwen3.5 / Qwen3.8 / Qwen4. `MODELSCOPE_SURFACE=chat` moves everyone back to completions. |
| `POST /v1/messages` (beta Anthropic) | route exists (JSON 405 on GET), but **`max_tokens` is ignored** — `0` was accepted and produced 272 output tokens | **Deliberately not added**: no client can bound spend there. Not exposed by `MODELSCOPE_SURFACE`. |
| `POST /v1/completions` (legacy) | `404 page not found` | checked and absent; not added. |
| `/v1/images|audios|videos/generations` (AIGC) | routes return `404` to an unauthenticated GET; docs describe them as separate async generation | **Exists but deliberately not added** — non-chat modalities, out of scope for a coding agent. |

The Responses pin follows measured `object:"response"` bodies, not the docs'
stale "Qwen3.5 only" note. DeepSeek's 2026-11-26 `/responses` "envelope" was a
bad parameter (`max_output_tokens` as a string); with an integer it returns a
real response (2026-12-16: `-0813`, `-1017`). On Responses the Qwen toggle becomes the effort
ladder (`off → none`); that is the plus versus chat's boolean
`enable_thinking`. Caveat: the Responses cap oracle is dead on Qwen3.8/Qwen4
(`max_output_tokens=99999999` accepted) — `MODELSCOPE_SURFACE=chat` restores
the range-checked completions floor.

### Thinking — family-dependent, measured

| Family | Control | Evidence |
|---|---|---|
| Qwen3.5 / Qwen3.8 | `enable_thinking` boolean toggle (no budget field declared) | type-checked; `false` → empty reasoning and zero reasoning tokens; `thinking_budget=8` honoured (2026-11-26). Re-type-checked on Qwen3.8-27B 2026-12-16. |
| Qwen4 | same toggle | `enable_thinking` type-checked boolean; `reasoning_effort` enumerates none·off·minimal·low·medium·high·xhigh·max (2026-12-16). Not behaviourally honoured. Card documents effort as the primary control; the plugin still sends the Qwen toggle, which the card says is equivalent to `reasoning_effort=off` when false. |
| DeepSeek V4 / V4.1 | `reasoning_effort` = none·minimal·low·medium·high·xhigh·max | enum named verbatim in a 400; `none` → empty reasoning, 1 completion token (2026-11-26). V4.1-Flash-1214 was throttled, not re-probed. |
| ZhipuAI GLM-5.2 | same effort ladder incl. `max` | enum named verbatim in a 400 (2026-11-26) |
| Xing4.0-29B-A4B / Xing4.1-Preview | `enable_thinking` boolean toggle | type-checked 2026-12-16 (`必须为布尔值` / `valid boolean`). Not behaviourally honoured. Xing4.1 card: on/off, no tiers. |
| Xing4.0-29B-Intent | same effort ladder as DeepSeek | `reasoning_effort` type-checked 2026-12-16; `enable_thinking` is ignored (bogus → 200). Not honoured. |
| every other id | **no thinking control** (`reasoning: false`, no level map) | not probed; publishing a knob nobody measured is worse than none |

On chat, pi-ai's `qwen` thinking format emits `enable_thinking: bool`; positive
pi levels collapse onto `true` (no effort token is sent, asserted byte-for-byte
in `test/wire-format.test.ts`). On Responses, where the toggle does not exist,
the ladder maps `off → "none"` and the positives onto the enumerated effort
tokens. Never let pi's URL auto-detect leak an internal level name: both
`supportsReasoningEffort` and `thinkingFormat` are pinned per family.

### Currency — Magicube credits, no FX

API-Inference bills 魔粒 (Magicube) **per call**, in three documented classes
(0.5 / 1 / 2), and publishes no exchange rate and no balance endpoint
(`/openapi/v1/magicubes/balance` and `/magicubes/balance` both 404, anonymously
and authenticated). pi's `ModelCost` is USD per million tokens, so every model
publishes **zeros** plus `PRICE_NOTE`; the native unit lives in `catalog.ts`
(`magicube`) and in this README. No dollar figure is invented, and an
operator-supplied FX rate is deliberately **not** added: without a source it
would be fiction.

### Request shape — no payload hook

There is no `before_provider_request` handler. The measured shapes pi produces
need no rewrite: `tools=[{function:{name}}]` without `parameters` is accepted
(and ignored) rather than rejected; `max_completion_tokens:-1` is silently
ignored, which is fixed by `compat.maxTokensField: "max_tokens"` instead; and
both thinking vocabularies come from pi-ai's own compat flags. The entry test
asserts the handler set is exactly `{message_end, turn_end}` — adding a payload
hook later must be a deliberate act with new measurements.

### Errors

The gateway returns OpenAI-envelope errors and pi composes `<status>: <body>`,
so the vendor text survives. Three measured shapes are clarified:

| Shape | Rewrite | Why |
|---|---|---|
| `401` invalid token | names the token page and `/login` | readability |
| `403` email-verification lock | names account settings; distinct from 401 | 19/35 keys were in this state |
| `429` `insufficient balance` / `insufficient_quota` | billing sentence containing "billing", keeps the original | **load-bearing**: raw `insufficient balance` is classified retryable by pi (generic 429), so a permanent billing failure would burn the whole retry budget |

Transient throttles (`limit_burst_rate`, code `1305`) are left untouched so pi
keeps retrying them. Tests drive pi's real `isRetryableAssistantError` /
`isContextOverflow` against both the raw and rewritten strings.

**No overflow rewrite ships.** No context-overflow wording was recorded — the
oversized-prompt probe was intentionally never run (an accepted overshoot is
billed in full). The gateway is DashScope-backed and already answers quota
failures with Alibaba Model Studio's exact text; pi's overflow catalog carries
the DashScope/Qwen wording `Range of input length should be [1, X]`. Treat that
as a hypothesis and measure it before adding a regex (next section).

## Verification log

Offline, **2026-11-26**, against installed pi **1.6.1 / pi-ai 1.6.1**:

- `npm run typecheck` — exit 0.
- `npm test` — **81 tests pass**, including the suite-wide no-network preload,
  wire-format captures for both registered surfaces across the whole catalog ×
  levels, negative-safety against pi's real classifiers, and a fake-pi entry
  test. Run result pasted in the build report.

Live, **2026-11-26**, free by construction only (build ledger:
`research/providers/modelscope/raw/build-ledger.json`; key referenced as
`sha256[:12] = a62f8246c95c`, never written):

- `GET /v1/models` → 38 ids, identical to the catalog roster; no stale ids, no
  overlay candidates.
- impossible-id oracle → `400 Invalid model id` (credential parsed pre-inference).
- cap oracle Qwen3.5-27B → `400 Range of max_tokens should be [1, 65536]`.
- cap oracle GLM-5.2 → `400 Range of max_tokens should be [1, 131072]`.
- garbage key through pi's real adapter → `401 Authentication failed…`.
- **Spend: $0 and 0 Magicube.** No generation ran; `live/check.ts --paid` was
  deliberately not used.

Real-pi pass, **2026-11-26**, clean `HOME`, free (no funded key):

- `pi -e index.ts --list-models` with `MODELSCOPE_API_KEY` set → provider
  `modelscope` lists **38/38** catalog ids (4 Qwen3.5 ids on Responses,
  thinking shown for the measured families only).
- `pi -e index.ts --model modelscope/deepseek-ai/DeepSeek-V4-Pro-0813 -p "hi"`
  with a garbage key → exit 1 and the rewritten 401 sentence on stderr, so the
  `message_end` path reaches the user in print mode. Reused request:
  `request_id 00000000-0000-4000-8000-000000000021`.

Reused from the earlier research lane (same date, same raw evidence), not
re-spent: key×model matrix (4 of 35 keys generate), entitlement sweep,
thinking reject/behaviour probes, surface matrix, streaming wire shape, error
vocabulary.

Live catalog refresh, **2026-12-16**, free oracles plus a handful of accidental
metered accepts (some ids honour `max_tokens=99999999` and bill a call):

- `GET /v1/models` → **43 ids**. Five new since 2026-11-26:
  `deepseek-ai/DeepSeek-V4.1-Flash-1214`, `Qwen/Qwen4-35B-A3B`,
  `XingChen-AGI/Xing4.0-29B-A4B`, `XingChen-AGI/Xing4.0-29B-Intent`,
  `XingChen-AGI/Xing4.1-Preview`. No catalog id left the listing.
- Cap oracle `Qwen/Qwen3.8-27B` / `Qwen/Qwen3.8-Flash-Next` →
  `400 Range of max_tokens should be [1, 131072]`.
- Cap oracle `ZhipuAI/GLM-4.7-Flash` → Chinese range `[1, 131072]` (not written
  into the catalog row: context is still the conservative 32 768, and
  `maxTokens` must not exceed `contextWindow`).
- `Qwen/Qwen3.5-27B` and `ZhipuAI/GLM-5.2` → `400 has no provider supported`
  (chat and, for Qwen3.5-27B, `/responses`). Kept registered.
- Thinking type-checks as dated in the table above. Xing4.0-29B-Intent ignored
  `enable_thinking=bogus` and generated (1-token spend).
- Catalog pin: Qwen3.8 / Qwen4 plus DeepSeek-V4-Pro-0813 and
  DeepSeek-V4.1-Flash-1017 / Flash-1214 on `openai-responses` (integer
  `max_output_tokens`; a string still returns the 200 envelope). 1214 was
  throttled at launch, not a missing provider. XiYanSQL accepts the route but
  crashes the Responses adapter (Pydantic Event).

## What to verify with a live key (not done here)

Run `npm run live` for the free half; add `--paid` for the metered half
(itemized in the harness header; each call prints its Magicube tier):

1. `live/check.ts --paid`: chat generation + usage on DeepSeek-V4-Pro-0813,
   Create Responses acceptance on Qwen3.8-27B, tool round-trip.
2. **Overflow wording**: one deliberately oversized prompt (~10× the window) on
   a working key, then run the recorded text through pi's real
   `isContextOverflow`. Free only if rejected; add a normalize rewrite only
   after the wording is on file.
3. Thinking-on/off behavioural readouts on Qwen3.8 and GLM-5.2 (`reasoning_tokens`).
4. Per-model entitlement re-scan: the three known-failing ids, plus whether any
   newly listed id answers.
5. `count_tokens` calibration (measured unreliable on 2026-11-26: `"Say OK"` →
   `input_tokens: 1` vs a real `prompt_tokens` of 12–14) — do not use it as a
   sizer without re-measuring.

## Non-goals

- No payload-transformation hook (see above), no transport/undici layer, no key
  pool (keys are one account, not a pool), no persisted grant store, no i18n.
- No `promptCache` declaration — no cache TTL is published, and declaring one
  would enable pi's billed cache warming on a credit-metered gateway.
- No image/AIGC modalities, no judge/rerank/embedding ids in discovery.
- No USD conversion for Magicube.
