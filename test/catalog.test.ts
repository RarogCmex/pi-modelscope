import assert from "node:assert/strict";
import test, { describe } from "node:test";
import {
  CATALOG,
  CATALOG_BY_ID,
  EFFORT_WITH_MAX,
  PRICE_NOTE,
  QWEN_TOGGLE,
} from "../catalog.ts";

/**
 * The anonymous `GET /v1/models` roster, byte-for-byte, probed 2026-11-26
 * (research/providers/modelscope/raw/models-cn.json). All 35 authenticated
 * keys returned the same 38 ids, so this is the listing, not one key's view.
 */
const LIVE_IDS_2026_11_26 = [
  "deepseek-ai/DeepSeek-V4-Flash-0731",
  "deepseek-ai/DeepSeek-V4-Pro",
  "deepseek-ai/DeepSeek-V4-Pro-0813",
  "deepseek-ai/DeepSeek-V4.1-Flash",
  "deepseek-ai/DeepSeek-V4.1-Flash-1017",
  "early-access/EA-29B-A4B",
  "MedAIBase/AntAngelMed",
  "meituan-longcat/LongCat-Flash-Lite",
  "MiniMax/MiniMax-M1-80k",
  "MiniMax/MiniMax-M3",
  "mistralai/Mistral-Large-Instruct-2407",
  "moonshotai/Kimi-K3.1-Pro",
  "MusePublic/Qwen-Image-Edit",
  "nex-agi/Nex-N2.5-mini",
  "nex-agi/Nex-N2.5-Pro",
  "opencompass/CompassJudger-1-32B-Instruct",
  "OpenGVLab/InternVL3_5-241B-A28B",
  "PaddlePaddle/ERNIE-4.5-0.3B-PT",
  "PaddlePaddle/ERNIE-4.5-21B-A3B-PT",
  "PaddlePaddle/ERNIE-4.5-300B-A47B-PT",
  "PaddlePaddle/ERNIE-4.5-VL-28B-A3B-PT",
  "Qwen/Qwen-Image-Edit",
  "Qwen/Qwen3.5-122B-A10B",
  "Qwen/Qwen3.5-27B",
  "Qwen/Qwen3.5-35B-A3B",
  "Qwen/Qwen3.5-397B-A17B",
  "Qwen/Qwen3.8-27B",
  "Qwen/Qwen3.8-Flash-Next",
  "Shanghai_AI_Laboratory/Intern-S1",
  "Shanghai_AI_Laboratory/Intern-S1-mini",
  "Shanghai_AI_Laboratory/Intern-S2-Preview",
  "stepfun-ai/Step-3.5-Flash",
  "stepfun-ai/Step-3.7-Flash",
  "stepfun-ai/Step-5-Preview",
  "XGenerationLab/XiYanSQL-QwenCoder-32B-2412",
  "XGenerationLab/XiYanSQL-QwenCoder-32B-2504",
  "ZhipuAI/GLM-4.7-Flash",
  "ZhipuAI/GLM-5.2",
];

describe("catalog invariants", () => {
  test("registers exactly the 38 live ids, no more and no fewer", () => {
    assert.equal(CATALOG.length, 38);
    assert.deepEqual(
      CATALOG.map((entry) => entry.id),
      LIVE_IDS_2026_11_26,
    );
    assert.equal(CATALOG_BY_ID.size, CATALOG.length, "duplicate model id in catalog");
  });

  test("ids are full ModelScope repo ids and display names are the bare name", () => {
    for (const entry of CATALOG) {
      assert.match(entry.id, /^[^/]+\/.+/, `${entry.id} is not Owner/Name`);
      assert.equal(entry.name, entry.id.slice(entry.id.lastIndexOf("/") + 1));
    }
  });

  test("windows and output caps are positive and ordered", () => {
    for (const entry of CATALOG) {
      assert.ok(entry.contextWindow > 0, `${entry.id} contextWindow`);
      assert.ok(entry.maxTokens > 0, `${entry.id} maxTokens`);
      assert.ok(
        entry.maxTokens <= entry.contextWindow,
        `${entry.id} maxTokens ${entry.maxTokens} exceeds contextWindow ${entry.contextWindow}`,
      );
      assert.ok(entry.input.includes("text"), `${entry.id} must accept text`);
    }
  });

  test("every row carries the Magicube price note (cost is zero by design)", () => {
    for (const entry of CATALOG) {
      assert.equal(entry.priceNote, PRICE_NOTE, `${entry.id} has no priceNote`);
    }
  });

  test("the only sourced windows are the ones measured or documented", () => {
    // Measured chat ceilings (free rejections, 2026-11-26).
    assert.equal(CATALOG_BY_ID.get("Qwen/Qwen3.5-27B")!.maxTokens, 65_536);
    assert.equal(CATALOG_BY_ID.get("ZhipuAI/GLM-5.2")!.maxTokens, 131_072);
    // Advertised native windows from model cards.
    assert.equal(CATALOG_BY_ID.get("Qwen/Qwen3.5-27B")!.contextWindow, 262_144);
    assert.equal(CATALOG_BY_ID.get("Qwen/Qwen3.8-27B")!.contextWindow, 262_144);
    assert.equal(CATALOG_BY_ID.get("ZhipuAI/GLM-5.2")!.contextWindow, 1_048_576);
  });

  test("responses is pinned to the Qwen3.5 series only", () => {
    const responses = CATALOG.filter((entry) => entry.api === "openai-responses");
    assert.deepEqual(
      responses.map((entry) => entry.id).sort(),
      [
        "Qwen/Qwen3.5-122B-A10B",
        "Qwen/Qwen3.5-27B",
        "Qwen/Qwen3.5-35B-A3B",
        "Qwen/Qwen3.5-397B-A17B",
      ].sort(),
    );
    for (const entry of CATALOG) {
      if (!entry.id.startsWith("Qwen/Qwen3.5-")) {
        assert.notEqual(entry.api, "openai-responses", entry.id);
      }
    }
  });

  test("thinking control matches the measured family vocabulary", () => {
    for (const entry of CATALOG) {
      const name = entry.name;
      if (/^Qwen3\.(5|8)/.test(name)) {
        assert.deepEqual(entry.thinking, QWEN_TOGGLE, name);
      } else if (/^DeepSeek-V4/.test(name) || /^GLM-5\.2$/.test(name)) {
        assert.deepEqual(entry.thinking, { kind: "effort", levels: EFFORT_WITH_MAX }, name);
      } else {
        assert.deepEqual(entry.thinking, { kind: "none" }, `${name} was not probed`);
      }
    }
  });

  test("the effort ladder only ever contains gateway-legal tokens", () => {
    // Both families enumerate exactly these seven values (measured 400s).
    const legal = new Set(["none", "minimal", "low", "medium", "high", "xhigh", "max"]);
    for (const [level, value] of Object.entries(EFFORT_WITH_MAX)) {
      assert.ok(legal.has(value as string), `level ${level} maps to illegal token ${value}`);
    }
  });

  test("the third-party Magicube tiers are within the documented 0.5/1/2 set", () => {
    for (const entry of CATALOG) {
      if (entry.magicube === undefined) continue;
      assert.ok([0.5, 1, 2].includes(entry.magicube), `${entry.id} tier ${entry.magicube}`);
    }
  });
});
