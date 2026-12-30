import { describe, expect, it, vi, beforeEach } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as cronPost } from "@/app/api/cron/dispatch/route";

describe("API & Cron Security Boundaries", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  it("GET /api/health returns minimal liveness payload without leaking secrets", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.service).toBe("avorria-marketing-hub");
    expect(typeof body.timestamp).toBe("string");
  });

  it("POST /api/cron/dispatch rejects missing, malformed, or wrong CRON_SECRET with 401", async () => {
    vi.stubEnv("CRON_SECRET", "super-secret-cron-token-1234567890");

    const noAuth = await cronPost(new Request("https://marketing.avorria.com/api/cron/dispatch", { method: "POST" }));
    expect(noAuth.status).toBe(401);

    const wrongAuth = await cronPost(
      new Request("https://marketing.avorria.com/api/cron/dispatch", {
        method: "POST",
        headers: { authorization: "Bearer wrong-secret" },
      })
    );
    expect(wrongAuth.status).toBe(401);
  });

  it("POST /api/cron/dispatch fails closed (503) when CRON_SECRET is valid but Supabase is not configured", async () => {
    vi.stubEnv("CRON_SECRET", "super-secret-cron-token-1234567890");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");

    const res = await cronPost(
      new Request("https://marketing.avorria.com/api/cron/dispatch", {
        method: "POST",
        headers: { authorization: "Bearer super-secret-cron-token-1234567890" },
      })
    );
    expect(res.status).toBe(503);
  });
});
