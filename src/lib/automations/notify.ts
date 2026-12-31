import type { SupabaseClient } from "@supabase/supabase-js";

/** Tells the owner once. A second alert with the same key is ignored by the database's unique index. */
export async function notify(db: SupabaseClient, alert: { title: string; body: string; category: string; dedupe_key: string; source_url?: string; action_url?: string }) {
  const { error } = await db.from("marketing_notifications").insert(alert);
  if (error && error.code !== "23505") throw new Error(error.message);
}
