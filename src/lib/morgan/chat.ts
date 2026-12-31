import type { SupabaseClient } from "@supabase/supabase-js";
import type { Turn } from "@/lib/morgan/agent";

const REMEMBERED = 30;

async function currentConversation(db: SupabaseClient): Promise<string | null> {
  const { data, error } = await db.from("marketing_ai_conversations").select("id").eq("workflow_type", "chat").order("created_at", { ascending: false }).limit(1);
  if (error) throw new Error(`Couldn't open the chat: ${error.message}`);
  return (data as Array<{ id: string }>)[0]?.id ?? null;
}

export async function startConversation(db: SupabaseClient): Promise<string> {
  const { data, error } = await db.from("marketing_ai_conversations").insert({ title: "Chat with Morgan", workflow_type: "chat" }).select("id");
  if (error) throw new Error(`Couldn't start a chat: ${error.message}`);
  return (data as Array<{ id: string }>)[0].id;
}

export async function getChat(db: SupabaseClient): Promise<Turn[]> {
  const id = await currentConversation(db);
  if (!id) return [];
  const { data, error } = await db.from("marketing_ai_messages").select("role, content").eq("conversation_id", id).order("created_at", { ascending: false }).limit(REMEMBERED);
  if (error) throw new Error(`Couldn't read the chat: ${error.message}`);
  const turns = (data as Turn[]).reverse();
  return turns.slice(Math.max(0, turns.findIndex((t) => t.role === "user")));
}

/** Saved together once Morgan has answered, so a failed question can simply be asked again. */
export async function saveExchange(db: SupabaseClient, question: string, answer: string): Promise<void> {
  const conversation_id = (await currentConversation(db)) ?? (await startConversation(db));
  const at = Date.now();
  const { error } = await db.from("marketing_ai_messages").insert([
    { conversation_id, role: "user", content: question, created_at: new Date(at - 1).toISOString() },
    { conversation_id, role: "assistant", content: answer, created_at: new Date(at).toISOString() },
  ]);
  if (error) throw new Error(`The chat wasn't saved: ${error.message}`);
}
