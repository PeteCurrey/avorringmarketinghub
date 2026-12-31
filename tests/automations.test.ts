import { describe, expect, it } from "vitest";
import { parseFeed } from "@/lib/automations/feed";
import { pageText, textChange } from "@/lib/automations/page-text";
import { describeSchedule, nextRun } from "@/lib/automations/schedule";

describe("Page text", () => {
  it("keeps the words and drops code, styling and repeats", () => {
    const html = `<head><title>x</title></head><style>.a{}</style><script>var t=1</script><h1>Full&nbsp;service</h1><p>Only <b>&pound;65</b> today</p><p>Full service</p>`;
    expect(pageText(html)).toBe("Full service\nOnly £65 today");
  });

  it("reports lines that came and went, but not a new order", () => {
    expect(textChange("one\ntwo", "two\none")).toEqual({ added: [], removed: [] });
    expect(textChange("Service £65", "Service £70")).toEqual({ added: ["Service £70"], removed: ["Service £65"] });
  });
});

describe("News feeds", () => {
  it("reads RSS with CDATA, entities and tracking codes", () => {
    const xml = `<rss><channel><title>Feed</title><item><title><![CDATA[Bikes &amp; more]]></title><link>https://news.example.com/a?utm_source=rss&amp;id=1</link><pubDate>Thu, 31 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Big &amp;amp; news&lt;/p&gt;</description></item><item><title>No link</title></item></channel></rss>`;
    expect(parseFeed(xml)).toEqual([
      { title: "Bikes & more", url: "https://news.example.com/a?id=1", publishedAt: "2026-12-31T10:00:00.000Z", summary: "Big & news" },
    ]);
  });

  it("reads Atom, choosing the article's own link", () => {
    const xml = `<feed><entry><title type="html">Hello</title><link rel="self" href="https://x.example.com/feed"/><link rel="alternate" href="https://x.example.com/post"/><updated>2026-12-01T00:00:00Z</updated></entry></feed>`;
    expect(parseFeed(xml)).toMatchObject([{ title: "Hello", url: "https://x.example.com/post" }]);
  });

  it("knows when it isn't a feed", () => {
    expect(parseFeed("<html><body>Hi</body></html>")).toBeNull();
    expect(parseFeed("<rss><channel></channel></rss>")).toEqual([]);
  });
});

describe("Schedules", () => {
  // Thursday
  const now = new Date("2026-12-31T06:00:00Z");
  it("finds the next daily, weekly and monthly time", () => {
    expect(nextRun("0 6 * * *", now).toISOString()).toBe("2027-01-01T06:00:00.000Z");
    expect(nextRun("30 7 * * *", now).toISOString()).toBe("2026-12-31T07:30:00.000Z");
    expect(nextRun("0 8 * * 1", now).toISOString()).toBe("2027-01-04T08:00:00.000Z");
    expect(nextRun("0 8 1 * *", now).toISOString()).toBe("2027-01-01T08:00:00.000Z");
  });

  it("describes them in words", () => {
    expect([describeSchedule("0 5 * * *"), describeSchedule("0 8 * * 5"), describeSchedule("0 8 1 * *")]).toEqual(["Every day", "Every Friday", "Every month"]);
  });
});
