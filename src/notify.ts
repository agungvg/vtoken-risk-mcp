import type { Alert } from "./types.js";

/**
 * Telegram + Discord alert notifier for risk-flag changes.
 *
 * Dry-run is the DEFAULT: nothing is sent unless ALERTS_DRY_RUN=false
 * is set explicitly. Tokens come from env only, never from the repo:
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, DISCORD_WEBHOOK_URL
 */

export interface NotifyConfig {
  telegramBotToken?: string;
  telegramChatId?: string;
  discordWebhookUrl?: string;
  dryRun: boolean;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): NotifyConfig {
  return {
    telegramBotToken: env.TELEGRAM_BOT_TOKEN || undefined,
    telegramChatId: env.TELEGRAM_CHAT_ID || undefined,
    discordWebhookUrl: env.DISCORD_WEBHOOK_URL || undefined,
    // Dry-run unless explicitly disabled.
    dryRun: env.ALERTS_DRY_RUN !== "false",
  };
}

const FLAG_ICON: Record<Alert["to"], string> = { green: "🟢", yellow: "🟡", red: "🔴" };

export function formatAlert(a: Alert): string {
  return [
    `${FLAG_ICON[a.to]} vToken risk flag changed: ${a.symbol} ${a.from} → ${a.to}`,
    `at ${a.at}`,
    ...a.reasons.map((r) => `- ${r}`),
  ].join("\n");
}

export interface NotifyResult {
  channel: "telegram" | "discord";
  alert: string; // symbol
  status: "sent" | "dry-run" | "skipped-unconfigured" | "error";
  detail?: string;
}

type FetchFn = typeof fetch;

export async function notifyAlerts(
  alerts: Alert[],
  config: NotifyConfig,
  fetchFn: FetchFn = fetch,
  log: (msg: string) => void = console.error,
): Promise<NotifyResult[]> {
  const results: NotifyResult[] = [];
  for (const alert of alerts) {
    const text = formatAlert(alert);

    // Telegram
    if (!config.telegramBotToken || !config.telegramChatId) {
      results.push({ channel: "telegram", alert: alert.symbol, status: "skipped-unconfigured" });
    } else if (config.dryRun) {
      log(`[alerts dry-run] telegram: ${text.replaceAll("\n", " | ")}`);
      results.push({ channel: "telegram", alert: alert.symbol, status: "dry-run" });
    } else {
      try {
        const res = await fetchFn(
          `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ chat_id: config.telegramChatId, text }),
          },
        );
        results.push({
          channel: "telegram", alert: alert.symbol,
          status: res.ok ? "sent" : "error",
          detail: res.ok ? undefined : `HTTP ${res.status}`,
        });
      } catch (e) {
        results.push({ channel: "telegram", alert: alert.symbol, status: "error", detail: (e as Error).message });
      }
    }

    // Discord
    if (!config.discordWebhookUrl) {
      results.push({ channel: "discord", alert: alert.symbol, status: "skipped-unconfigured" });
    } else if (config.dryRun) {
      log(`[alerts dry-run] discord: ${text.replaceAll("\n", " | ")}`);
      results.push({ channel: "discord", alert: alert.symbol, status: "dry-run" });
    } else {
      try {
        const res = await fetchFn(config.discordWebhookUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ content: text }),
        });
        results.push({
          channel: "discord", alert: alert.symbol,
          status: res.ok ? "sent" : "error",
          detail: res.ok ? undefined : `HTTP ${res.status}`,
        });
      } catch (e) {
        results.push({ channel: "discord", alert: alert.symbol, status: "error", detail: (e as Error).message });
      }
    }
  }
  return results;
}
