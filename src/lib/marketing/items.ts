import type { RecordItem } from "@/components/hub/RecordList";
import type { Row } from "@/lib/marketing/data";
import { FIELDS, toFormValues, type RecordKind } from "@/lib/marketing/records";

/** The long answers that have been filled in, with their labels from the form. */
export function notesOf(kind: RecordKind, row: Row): Array<{ label: string; text: string }> {
  return FIELDS[kind]
    .filter((f) => f.type === "textarea" && row[f.name])
    .map((f) => ({ label: f.label, text: String(row[f.name]) }));
}

/** The parts every list shows the same way. */
export function baseItem(kind: RecordKind, row: Row, title: string): Pick<RecordItem, "id" | "title" | "notes" | "values"> {
  return { id: row.id, title, notes: notesOf(kind, row), values: toFormValues(kind, row) };
}

export const facts = (...parts: unknown[]): string[] => parts.filter((p) => p !== null && p !== undefined && p !== false && p !== "").map(String);
