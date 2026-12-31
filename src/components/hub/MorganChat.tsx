"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { newChatAction } from "@/app/(hub)/actions";
import { Words } from "@/components/hub/Words";

interface Line {
  role: "user" | "assistant";
  content: string;
}

export function MorganChat({ saved, starters }: { saved: Line[]; starters: Array<{ label: string; ask: string }> }) {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>(saved);
  const [typing, setTyping] = useState<string | null>(null);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  async function ask(message: string) {
    const said = message.trim();
    if (!said || typing !== null) return;
    const before = lines;
    started.current = true;
    setLines([...before, { role: "user", content: said }]);
    setText("");
    setError("");
    setTyping("");
    setStep("");
    try {
      const res = await fetch("/api/morgan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: said }) });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let partial = "";
      let answer: { text: string; saved: number } | undefined;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const events = buffer.split("\n");
        buffer = events.pop() ?? "";
        for (const line of events) {
          const event = JSON.parse(line);
          if (event.type === "text") setTyping((partial += event.text));
          else if (event.type === "step") {
            partial = "";
            setTyping("");
            setStep(event.step);
          } else if (event.type === "error") throw new Error(event.error);
          else answer = event;
        }
      }
      if (!answer) throw new Error("The answer was cut off. Refresh the page to see if it was saved, or ask again.");
      setLines([...before, { role: "user", content: said }, { role: "assistant", content: answer.text }]);
      // Shows any new suggestions above.
      if (answer.saved > 0) router.refresh();
    } catch (e) {
      setError((e instanceof Error && e.message) || "That didn't send. Check your connection and try again.");
      setLines(before);
      setText(said);
    } finally {
      setTyping(null);
    }
  }

  async function startAgain() {
    setError("");
    const result = await newChatAction().catch(() => ({ error: "That didn't work. Try again." }));
    if (result.error) setError(result.error);
    else setLines([]);
  }

  useEffect(() => {
    if (started.current) end.current?.scrollIntoView({ block: "nearest" });
  }, [lines, typing]);

  return (
    <div>
      <div role="log" aria-live="polite" aria-label="Chat with Morgan" className="space-y-4">
        {lines.map((l, i) =>
          l.role === "user" ? (
            <p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-line rounded-2xl bg-accent-fill px-4 py-3 text-on-fill [overflow-wrap:anywhere]">
              <span className="sr-only">You: </span>
              {l.content}
            </p>
          ) : (
            <div key={i} className="well w-fit max-w-full px-4 py-3">
              <span className="sr-only">Morgan: </span>
              <Words text={l.content} />
            </div>
          )
        )}
        {typing !== null && (
          <div className="well w-fit max-w-full px-4 py-3">{typing ? <Words text={typing} /> : <p className="text-muted">{step || "Thinking"}…</p>}</div>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-[#5b1d0e]">
          {error}
        </p>
      )}

      {lines.length === 0 && typing === null && (
        <ul className="flex flex-wrap gap-2">
          {starters.map((s) => (
            <li key={s.label}>
              <button type="button" onClick={() => ask(s.ask)} className="btn btn-outline !text-sm">
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
        className="mt-4 flex items-end gap-2"
      >
        <label htmlFor="ask" className="sr-only">
          Ask Morgan
        </label>
        <textarea
          id="ask"
          rows={2}
          value={text}
          maxLength={6000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              ask(text);
            }
          }}
          placeholder="Ask Morgan, or say what you need"
          className="field"
        />
        <button type="submit" disabled={!text.trim() || typing !== null} aria-label="Send" className="btn btn-primary h-12 w-12 shrink-0 !px-0 disabled:opacity-50">
          <Send className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </form>
      {lines.length > 0 && typing === null && (
        <button type="button" onClick={startAgain} className="mt-2 min-h-11 text-sm text-muted underline">
          Start a new chat
        </button>
      )}
      <div ref={end} />
    </div>
  );
}
