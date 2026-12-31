import { describe, expect, it } from "vitest";
import { summarise, visitValue, type JobRow } from "@/lib/marketing/performance";

const now = new Date("2026-12-31T12:00:00Z");
const job = (created_at: string, data: Partial<JobRow["data"]>): JobRow => ({ created_at, data: { status: "new", date: "2027-02-10", ...data } });

describe("Figures from the main admin's records", () => {
  it("adds up a visit the way the main admin does", () => {
    const parts = [
      { status: "approved", pence: 500 },
      { status: "declined", pence: 900 },
    ];
    expect(visitValue({ status: "done", date: "", labourPence: 6500, callOutPence: 1000, travelFeePence: 250, parts })).toBe(8250);
  });

  it("splits this period from the one before, and leaves out cancelled bookings", () => {
    const p = summarise(
      {
        jobs: [
          job("2026-12-30T09:00:00Z", { heardFrom: "van", source: "website" }),
          job("2026-12-29T09:00:00Z", { heardFrom: "van", source: "phone" }),
          job("2026-12-28T09:00:00Z", { source: "website" }),
          job("2026-12-28T09:00:00Z", { status: "cancelled", heardFrom: "google" }),
          job("2026-12-20T09:00:00Z", {}),
          // Booked long before, finished this week.
          job("2026-06-01T09:00:00Z", { status: "done", date: "2026-12-27", labourPence: 7000 }),
          job("2026-06-01T09:00:00Z", { status: "done", date: "2026-12-20", labourPence: 3000 }),
        ],
        intake: [
          { created_at: "2026-12-30T09:00:00Z", kind: "enquiry", payload: {} },
          { created_at: "2026-12-30T09:00:00Z", kind: "care_interest", payload: { list: "opening", source: "facebook" } },
          { created_at: "2026-12-30T09:00:00Z", kind: "care_interest", payload: { plan: "x" } },
          { created_at: "2026-12-21T09:00:00Z", kind: "enquiry", payload: null },
        ],
        clients: [{ created_at: "2026-12-30T09:00:00Z" }],
      },
      7,
      now
    );
    expect(p.now).toEqual({ bookings: 3, cancelled: 1, enquiries: 1, waitingList: 1, careInterest: 1, newClients: 1, visitsDone: 1, visitValuePence: 7000 });
    expect(p.before).toMatchObject({ bookings: 1, enquiries: 1, visitsDone: 1, visitValuePence: 3000 });
    expect(p.heardFrom).toEqual([
      { label: "Saw the van", count: 2 },
      { label: "Didn't say", count: 1 },
    ]);
    expect(p.bookedVia[0]).toEqual({ label: "Website", count: 2 });
    expect(p.waitingListFrom).toEqual([{ label: "facebook", count: 1 }]);
  });

  it("uses a returning customer's earlier answer, because they aren't asked twice", () => {
    const p = summarise(
      {
        jobs: [
          job("2026-06-01T09:00:00Z", { heardFrom: "club", customer: { email: "Sam@Example.test" } }),
          job("2026-12-30T09:00:00Z", { customer: { email: "sam@example.test" } }),
          job("2026-12-30T10:00:00Z", { customer: { email: "new@example.test" } }),
          job("2026-12-30T11:00:00Z", {}),
        ],
        intake: [],
        clients: [],
      },
      7,
      now
    );
    expect(p.heardFrom).toEqual([
      { label: "Didn't say", count: 2 },
      { label: "A club, ride or event", count: 1 },
    ]);
  });
});
