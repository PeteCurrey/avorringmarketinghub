import crypto from "crypto";

/** Read only, both of them: this app can never change anything in the Google account. */
export const SCOPE = {
  search: "https://www.googleapis.com/auth/webmasters.readonly",
  visits: "https://www.googleapis.com/auth/analytics.readonly",
} as const;

export const STATE_COOKIE = "avorria_google_state";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const TIMEOUT_MS = 15_000;

export const isGoogleConfigured = (): boolean => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

/** The address Google sends the owner back to. It must be typed into the Google project exactly. */
export const redirectAddress = (): string => `${(process.env.NEXT_PUBLIC_SITE_URL || "https://marketing.avorria.com").replace(/\/$/, "")}/api/google/callback`;

export const newState = (): string => crypto.randomBytes(24).toString("base64url");

export function signInAddress(state: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: redirectAddress(),
    response_type: "code",
    scope: ["openid", "email", SCOPE.search, SCOPE.visits].join(" "),
    // Without both of these Google doesn't give the long-lasting key that daily checks need.
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  return url.toString();
}

interface TokenReply {
  access_token?: string;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
  error?: string;
}

/** Google no longer accepts the saved sign-in, so the owner has to connect again. */
export class SignInEnded extends Error {
  constructor() {
    super("Google has ended this sign-in. Press Connect Google again.");
  }
}

async function askForToken(params: Record<string, string>): Promise<TokenReply & { access_token: string }> {
  let reply: TokenReply;
  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "", ...params }),
    });
    reply = (await res.json()) as TokenReply;
  } catch {
    throw new Error("Google didn't answer. Try again in a moment.");
  }
  if (reply.error === "invalid_grant") throw new SignInEnded();
  if (reply.error === "invalid_client" || reply.error === "unauthorized_client") {
    throw new Error("Google doesn't recognise the client ID or secret. Check both in Cloudflare.");
  }
  if (reply.error === "redirect_uri_mismatch") throw new Error(`Add ${redirectAddress()} to your Google client's redirect addresses.`);
  if (!reply.access_token) throw new Error("Google didn't let us in. Try again in a moment.");
  return { ...reply, access_token: reply.access_token };
}

/** The address in Google's own reply. It came straight from Google, so its signature needn't be checked. */
function emailIn(idToken: string | undefined): string | null {
  try {
    const { email } = JSON.parse(Buffer.from(idToken!.split(".")[1], "base64url").toString("utf8")) as { email?: unknown };
    return typeof email === "string" ? email : null;
  } catch {
    return null;
  }
}

export interface NewSignIn {
  accessToken: string;
  refreshToken: string;
  scopes: string[];
  email: string | null;
}

export async function finishSignIn(code: string): Promise<NewSignIn> {
  const reply = await askForToken({ grant_type: "authorization_code", code, redirect_uri: redirectAddress() });
  if (!reply.refresh_token) throw new Error("Google didn't give lasting access. Press Connect Google and try once more.");
  return { accessToken: reply.access_token, refreshToken: reply.refresh_token, scopes: (reply.scope ?? "").split(" "), email: emailIn(reply.id_token) };
}

export const freshAccess = async (refreshToken: string): Promise<string> =>
  (await askForToken({ grant_type: "refresh_token", refresh_token: refreshToken })).access_token;

/** Tells Google to cancel the access. The saved copy is removed whether or not Google answers. */
export async function cancelAccess(refreshToken: string): Promise<boolean> {
  try {
    const res = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
