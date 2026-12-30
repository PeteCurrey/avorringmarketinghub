"use client";

import { useActionState } from "react";
import { AvorriaWordmark } from "@/components/brand/AvorriaWordmark";
import { loginOwnerAction, type LoginState } from "@/app/login/actions";

const initialState: LoginState = {};

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(loginOwnerAction, initialState);

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="rounded-card w-full max-w-md border border-line bg-raised p-7 sm:p-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <AvorriaWordmark className="h-[18px]" />
          <span className="rounded-full border border-line px-2.5 py-0.5 text-[11px] uppercase tracking-wider text-muted">
            Owner Only
          </span>
        </div>

        <h1 className="font-display text-2xl">Marketing Intelligence</h1>
        <p className="mt-1.5 text-sm text-muted">
          Sign in with your active Avorria owner account. Access is restricted to owner credentials.
        </p>

        {state.error && (
          <p role="alert" className="well mt-5 border border-[#c43f12]/30 p-3 text-sm text-[#5b1d0e]">
            {state.error}
          </p>
        )}

        <form action={formAction} className="mt-6 grid gap-4">
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Email</span>
            <input name="email" type="email" required autoComplete="email" className="field" placeholder="pete@avorria.com" />
          </label>

          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Password</span>
            <input name="password" type="password" required autoComplete="current-password" className="field" />
          </label>

          <button type="submit" disabled={pending} className="btn btn-primary mt-2 w-full">
            {pending ? "Verifying…" : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
