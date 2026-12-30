import site from "../.open-next/worker.js";

/** Scheduled Cloudflare Cron Triggers. Each schedule must match wrangler.jsonc (UTC). */
const JOBS = {
  "*/15 * * * *": "/api/cron/dispatch",
  "30 7 * * *": "/api/cron/dispatch?job=daily-morgan-briefing",
};

const worker = {
  async fetch(request, env, ctx) {
    return site.fetch(request, env, ctx);
  },

  async scheduled(event, env, ctx) {
    const path = JOBS[event.cron];
    if (!path) {
      throw new Error(`No marketing job configured for schedule ${event.cron}`);
    }
    if (!env.CRON_SECRET) {
      console.warn("Marketing cron skipped: CRON_SECRET is not configured", { path });
      return;
    }
    const baseUrl = env.NEXT_PUBLIC_SITE_URL || "https://marketing.avorria.com";
    const request = new Request(new URL(path, baseUrl), {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.CRON_SECRET}`,
      },
    });
    const response = await site.fetch(request, env, ctx);
    if (!response.ok) {
      throw new Error(`Marketing cron ${path} failed with HTTP ${response.status}`);
    }
  },
};

export default worker;
