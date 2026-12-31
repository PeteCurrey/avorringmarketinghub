const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 10_000;

/** Fetches a public page as text. Throws a message worth showing if it can't. */
export async function fetchText(url: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        accept: "text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml;q=0.9,*/*;q=0.5",
        "accept-language": "en-GB,en;q=0.8",
        "user-agent": "Mozilla/5.0 (compatible; PageMonitor/1.0)",
      },
    });
  } catch (err) {
    throw new Error(err instanceof Error && err.name === "TimeoutError" ? "The page took too long to answer." : "The page couldn't be reached.");
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new Error(
      res.status === 403 || res.status === 429 ? `The site refuses automatic visits (${res.status}).` : `The page answered with an error (${res.status}).`
    );
  }

  const reader = res.body.getReader();
  const charset = /charset=["']?([\w-]+)/i.exec(res.headers.get("content-type") ?? "")?.[1];
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset ?? "utf-8");
  } catch {
    decoder = new TextDecoder();
  }
  let text = "";
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > MAX_BYTES) throw new Error("The page is too big to check.");
      text += decoder.decode(value, { stream: true });
    }
  } catch (err) {
    await reader.cancel().catch(() => undefined);
    if (err instanceof Error && err.message.startsWith("The page is too big")) throw err;
    throw new Error("The page stopped loading part-way.");
  }
}
