import { beforeEach, describe, expect, it, vi } from "vitest";

interface Row {
  id: string;
  version: number;
  data: Record<string, unknown>;
}

const store = vi.hoisted(() => ({ row: null as unknown, beforeSave: null as null | (() => void) }));
const current = () => store.row as Row;

vi.mock("next/headers", () => ({ cookies: async () => ({ set: () => undefined, get: () => undefined, delete: () => undefined }) }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseAdminConfigured: () => true, isLocalDemoMode: () => true }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => {
      const filters: Record<string, unknown> = {};
      let change: Partial<Row> | null = null;
      const run = () => {
        const row = store.row as Row;
        if (!change) return { data: [structuredClone(row)], error: null };
        const interrupt = store.beforeSave;
        store.beforeSave = null;
        interrupt?.();
        if ("version" in filters && filters.version !== (store.row as Row).version) return { data: [], error: null };
        Object.assign(store.row as Row, change);
        return { data: [{ id: row.id }], error: null };
      };
      const query = {
        select: () => query,
        update: (values: Partial<Row>) => ((change = values), query),
        eq: (column: string, value: unknown) => ((filters[column] = value), query),
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        then: (done: (result: unknown) => unknown) => Promise.resolve(run()).then(done),
      };
      return query;
    },
  }),
}));

import { hashPassword, signInOwner } from "@/lib/auth/owner";

describe("Signing in while the main admin changes the same person", () => {
  beforeEach(() => {
    store.row = {
      id: "s1",
      version: 4,
      data: { name: "Sam", email: "sam@example.com", role: "owner", active: true, sessionVersion: 1, failedLogins: 2, passwordHash: hashPassword("right-password") },
    };
    // Someone saves a new phone number in the main admin between our read and our save.
    store.beforeSave = () => {
      current().version = 5;
      current().data = { ...current().data, phone: "new number" };
    };
  });

  it("keeps their change and still records the sign-in", async () => {
    expect(await signInOwner("sam@example.com", "right-password")).toEqual({});
    expect(current()).toMatchObject({ version: 6, data: { phone: "new number", failedLogins: 0 } });
    expect(current().data.lastLoginAt).toBeTruthy();
  });

  it("keeps their change and still counts a wrong password", async () => {
    expect(await signInOwner("sam@example.com", "wrong-password")).toHaveProperty("error");
    expect(current()).toMatchObject({ version: 6, data: { phone: "new number", failedLogins: 3 } });
  });
});
