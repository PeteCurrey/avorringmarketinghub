"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { endOwnerSession, signInOwner } from "@/lib/auth/owner";
import { checkRateLimit } from "@/lib/rate-limit";

export interface LoginState {
  error?: string;
}

export async function loginOwnerAction(_: LoginState, formData: FormData): Promise<LoginState> {
  const hdrs = await headers();
  const ip = hdrs.get("cf-connecting-ip") ?? hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!checkRateLimit(`marketing-login:${ip}`, 10, 5 * 60_000).allowed) {
    return { error: "Too many sign-in attempts. Wait five minutes." };
  }

  const parsed = z
    .object({
      email: z.string().trim().email("Enter a valid email address."),
      password: z.string().min(1, "Enter your password.").max(200),
    })
    .safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid credentials." };
  }

  const result = await signInOwner(parsed.data.email, parsed.data.password);
  if (result.error) return result;
  redirect("/admin");
}

export async function signOutOwnerAction() {
  await endOwnerSession();
  redirect("/login");
}
