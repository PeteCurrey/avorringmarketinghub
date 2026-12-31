import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth/owner";
import { isGoogleConfigured, newState, redirectAddress, signInAddress, STATE_COOKIE } from "@/lib/google/oauth";

export const dynamic = "force-dynamic";

/** Sends the owner to Google's own sign-in page. */
export async function GET() {
  await requireOwner();
  if (!isGoogleConfigured()) return NextResponse.redirect(new URL("/settings#accounts", redirectAddress()));
  const state = newState();
  const res = NextResponse.redirect(signInAddress(state));
  res.cookies.set(STATE_COOKIE, state, { httpOnly: true, secure: redirectAddress().startsWith("https:"), sameSite: "lax", path: "/api/google", maxAge: 600 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
