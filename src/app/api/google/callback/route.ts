import crypto from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireOwner } from "@/lib/auth/owner";
import { runNow } from "@/lib/automations/run";
import { nextRun } from "@/lib/automations/schedule";
import { GOOGLE_TASK } from "@/lib/automations/tasks";
import { connectGoogle } from "@/lib/google/connection";
import { finishSignIn, redirectAddress, SignInEnded, STATE_COOKIE } from "@/lib/google/oauth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

function back(result: string) {
  const res = NextResponse.redirect(new URL(`/settings?google=${result}#accounts`, redirectAddress()));
  res.cookies.set(STATE_COOKIE, "", { path: "/api/google", maxAge: 0 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

/** Google sends the owner here afterwards. */
export async function GET(request: NextRequest) {
  const owner = await requireOwner();
  const params = request.nextUrl.searchParams;
  const expected = request.cookies.get(STATE_COOKIE)?.value;
  // Proves this browser started the sign-in, so nobody can attach their own Google account with a link.
  if (!expected || !same(params.get("state") ?? "", expected)) return back("expired");
  const code = params.get("code");
  if (!code) return back("cancelled");

  const db = createSupabaseAdminClient();
  try {
    await connectGoogle(db, await finishSignIn(code));
  } catch (err) {
    console.error("Google not connected", err instanceof Error ? err.message : "unknown");
    return back(err instanceof SignInEnded ? "expired" : "failed");
  }
  try {
    await db.from("marketing_audit_logs").insert({ actor_id: owner.id, actor_name: owner.name, action: "connected", entity_type: "account", entity_id: "google" });
    await db.from("marketing_automations").update({ enabled: true, next_run_at: nextRun("0 4 * * *").toISOString() }).eq("slug", GOOGLE_TASK);
    await runNow(db, GOOGLE_TASK);
  } catch (err) {
    // It's connected all the same, and Settings shows what went wrong with the figures.
    console.error("First Google figures not collected", err instanceof Error ? err.message : "unknown");
  }
  return back("connected");
}
