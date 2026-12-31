import { describe, expect, it } from "vitest";
import { campaignCode, campaignLink, parseRecord, publicUrl, toFormValues, type RecordKind } from "@/lib/marketing/records";

const parse = (kind: RecordKind, fields: Record<string, string>) => {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => form.set(k, v));
  return parseRecord(kind, form);
};

describe("Web addresses", () => {
  it("accepts public addresses and adds https", () => {
    expect(publicUrl("example.com/prices#top")).toBe("https://example.com/prices");
    expect(publicUrl("http://www.example.co.uk")).toBe("http://www.example.co.uk/");
  });

  it("refuses private, local and non-web addresses", () => {
    for (const bad of ["localhost", "http://127.0.0.1/", "http://2130706433/", "http://[::1]/", "https://a.internal", "javascript:alert(1)", "ftp://example.com", "https://me:pw@example.com", "https://example.com:8080", "not a site"]) {
      expect(publicUrl(bad), bad).toBeNull();
    }
  });
});

describe("Records typed in by hand", () => {
  it("turns pounds into pence and blanks into nothing", () => {
    expect(parse("campaigns", { name: "Spring", status: "draft", budget_pence: "£1,250.50" })).toEqual({
      values: { name: "Spring", status: "draft", budget_pence: 125050, objective: null, target_audience: null, start_date: null, end_date: null },
    });
  });

  it("says which answer is wrong", () => {
    expect(parse("competitors", {})).toEqual({ error: 'Fill in "Name".' });
    expect(parse("campaigns", { name: "x", status: "nope" })).toEqual({ error: 'Choose an option for "Status".' });
    expect(parse("campaigns", { name: "x", status: "draft", budget_pence: "-1" })).toHaveProperty("error");
    expect(parse("campaigns", { name: "x", status: "draft", start_date: "2027-02-30" })).toHaveProperty("error");
    expect(parse("campaigns", { name: "x", status: "draft", start_date: "2027-03-02", end_date: "2027-03-01" })).toEqual({
      error: "The end date is before the start date.",
    });
    expect(parse("keywords", { keyword: "x", geographic_target: "UK", current_ranking: "1.5" })).toHaveProperty("error");
  });

  it("reads one watched page per line without repeats", () => {
    const result = parse("competitors", { name: "Rival", pages: "example.com/a\n\nhttps://example.com/a\nexample.com/b", monitoring_active: "on" });
    expect(result).toMatchObject({ values: { pages: ["https://example.com/a", "https://example.com/b"], monitoring_active: true } });
  });

  it("shows saved values back in the form", () => {
    expect(toFormValues("campaigns", { name: "Spring", status: "active", budget_pence: 5 })).toMatchObject({ name: "Spring", budget_pence: "0.05", objective: "" });
  });
});

describe("Campaign links", () => {
  it("makes a tidy code and a tagged link", () => {
    expect(campaignCode("  Spring MTB: 2027! ")).toBe("spring-mtb-2027");
    expect(campaignCode("!!!")).toBe("campaign");
    expect(campaignLink("spring", { source: "facebook", medium: "social" })).toBe(
      "https://www.avorria.com/?utm_source=facebook&utm_medium=social&utm_campaign=spring"
    );
  });
});
