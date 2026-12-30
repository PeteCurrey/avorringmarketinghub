import crypto from "crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/supabase/env";

function verifyBearer(header: string | null, expected: string | undefined): boolean {
  if (!header || !expected) return false;
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return false;
  const a = crypto.createHash("sha256").update(token).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!verifyBearer(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ ok: false, reason: "Supabase not configured" }, { status: 503 });
  }

  const supabase = createSupabaseAdminClient();
  const { data: settings, error: settingsErr } = await supabase
    .from("marketing_settings")
    .select("ai_max_daily_spend_pence, ai_max_monthly_spend_pence")
    .eq("singleton_key", "default")
    .maybeSingle();

  if (settingsErr) {
    return NextResponse.json({
      ok: true,
      dispatched: 0,
      note: "Marketing foundation migration pending approval.",
    });
  }

  const nowIso = new Date().toISOString();
  const { data: dueJobs } = await supabase
    .from("marketing_automations")
    .select("id, slug, name")
    .eq("enabled", true)
    .or(`next_run_at.is.null,next_run_at.lte.${nowIso}`)
    .or(`locked_until.is.null,locked_until.lt.${nowIso}`)
    .limit(2);

  return NextResponse.json({
    ok: true,
    dispatched: dueJobs?.length ?? 0,
    budgetCapMonthlyPence: settings?.ai_max_monthly_spend_pence ?? 5000,
    checkedAt: nowIso,
  });
}
