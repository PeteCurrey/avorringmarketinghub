import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod/v4";
import { currentOwner } from "@/lib/auth/owner";
import { askMorgan } from "@/lib/morgan/agent";
import { getChat, saveExchange } from "@/lib/morgan/chat";
import { checkRateLimit } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const schema = z.object({ text: z.string().trim().min(1).max(6000) });

export async function POST(request: NextRequest) {
  const owner = await currentOwner();
  if (!owner) return NextResponse.json({ error: "Sign in again to carry on." }, { status: 401 });
  // JSON only, so another site can't post here with the owner's cookie.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({ error: "We couldn't read that." }, { status: 415 });
  if (!checkRateLimit(`morgan:${owner.id}`, 15, 60_000).allowed) return NextResponse.json({ error: "That's a lot at once. Wait a minute, then carry on." }, { status: 429 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "We couldn't read that. Try a shorter message." }, { status: 400 });
  const { text } = parsed.data;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: unknown) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // They closed the page. The answer is still saved.
        }
      };
      try {
        const db = createSupabaseAdminClient();
        const answer = await askMorgan(db, {
          area: "chat",
          messages: [...(await getChat(db)), { role: "user", content: text }],
          ownerName: owner.name,
          estimatePence: 40,
          onText: (t) => send({ type: "text", text: t }),
          onStep: (step) => send({ type: "step", step }),
        });
        await saveExchange(db, text, answer.text).catch((err) => console.error("Chat not saved", err instanceof Error ? err.message : "unknown"));
        send({ type: "done", text: answer.text, saved: answer.saved.length });
      } catch (err) {
        send({ type: "error", error: err instanceof Error ? err.message : "Morgan couldn't answer that. Try again in a moment." });
      }
      try {
        controller.close();
      } catch {
        // Already closed.
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
