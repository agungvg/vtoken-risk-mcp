import assert from "node:assert/strict";
import { test } from "node:test";
import { configFromEnv, formatAlert, notifyAlerts } from "../src/notify.js";
import type { Alert } from "../src/types.js";

const alert: Alert = {
  symbol: "vGLMR",
  at: "2026-12-24T03:00:00.000Z",
  from: "green",
  to: "yellow",
  reasons: ["very low TVL ($1,109) — thin exit liquidity"],
};

const fullConfig = {
  telegramBotToken: "test-token",
  telegramChatId: "12345",
  discordWebhookUrl: "https://discord.example/webhook",
  dryRun: false,
};

test("formatAlert includes symbol, transition and reasons", () => {
  const text = formatAlert(alert);
  assert.match(text, /vGLMR green → yellow/);
  assert.match(text, /thin exit liquidity/);
});

test("dry-run is the default and sends nothing", async () => {
  assert.equal(configFromEnv({}).dryRun, true);
  assert.equal(configFromEnv({ ALERTS_DRY_RUN: "false" }).dryRun, false);
  let calls = 0;
  const fetchFn = async () => {
    calls++;
    return new Response("{}", { status: 200 });
  };
  const results = await notifyAlerts([alert], { ...fullConfig, dryRun: true }, fetchFn as typeof fetch, () => {});
  assert.equal(calls, 0);
  assert.deepEqual(results.map((r) => r.status), ["dry-run", "dry-run"]);
});

test("unconfigured channels are skipped, not errors", async () => {
  const results = await notifyAlerts([alert], { dryRun: false }, fetch, () => {});
  assert.deepEqual(results.map((r) => r.status), ["skipped-unconfigured", "skipped-unconfigured"]);
});

test("live mode posts to Telegram and Discord with expected payloads", async () => {
  const seen: { url: string; body: any }[] = [];
  const fetchFn = async (url: string, init: any) => {
    seen.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response("{}", { status: 200 });
  };
  const results = await notifyAlerts([alert], fullConfig, fetchFn as typeof fetch, () => {});
  assert.deepEqual(results.map((r) => r.status), ["sent", "sent"]);
  assert.match(seen[0].url, /api\.telegram\.org\/bottest-token\/sendMessage/);
  assert.equal(seen[0].body.chat_id, "12345");
  assert.match(seen[0].body.text, /vGLMR/);
  assert.equal(seen[1].url, "https://discord.example/webhook");
  assert.match(seen[1].body.content, /vGLMR/);
});

test("HTTP failure is reported per channel, not thrown", async () => {
  const fetchFn = async () => new Response("nope", { status: 500 });
  const results = await notifyAlerts([alert], fullConfig, fetchFn as typeof fetch, () => {});
  assert.deepEqual(results.map((r) => r.status), ["error", "error"]);
  assert.equal(results[0].detail, "HTTP 500");
});
