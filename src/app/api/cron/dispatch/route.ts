import crypto from "crypto";
import { NextResponse } from "next/server";
import { runNextDue } from "@/lib/automations/run";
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

  try {
    const outcome = await runNextDue(createSupabaseAdminClient());
    return NextResponse.json({ ok: true, ran: outcome, checkedAt: new Date().toISOString() });
  } catch (err) {
    console.error("Automation dispatch failed", err);
    return NextResponse.json({ ok: false, reason: "Automations could not be run." }, { status: 500 });
  }
}
