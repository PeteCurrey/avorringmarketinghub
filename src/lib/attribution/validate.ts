import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type AuthoritativeSourceTable =
  | "control_records"
  | "intake_requests"
  | "booking_requests"
  | "engineering_jobs"
  | "financial_ledger_entries";

export type AttributionType = "direct" | "assisted" | "unattributed" | "unknown";

const ALLOWED_TABLES = new Set<AuthoritativeSourceTable>([
  "control_records",
  "intake_requests",
  "booking_requests",
  "engineering_jobs",
  "financial_ledger_entries",
]);

export interface AttributionRecordInput {
  campaignId?: string | null;
  utmCampaign?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  sourceTable: AuthoritativeSourceTable;
  sourceRecordId: string;
  attributionType: AttributionType;
  attributedRevenuePence: number;
  occurredAt?: string;
}

/**
 * Validates that the referenced operational record actually exists in the authoritative
 * Avorria table before recording a non-PII attribution link.
 */
export async function verifyAuthoritativeSourceExists(
  sourceTable: AuthoritativeSourceTable,
  sourceRecordId: string
): Promise<boolean> {
  if (!ALLOWED_TABLES.has(sourceTable) || !sourceRecordId.trim()) {
    return false;
  }

  const supabase = createSupabaseAdminClient();

  if (sourceTable === "control_records") {
    const { data, error } = await supabase
      .from("control_records")
      .select("id")
      .eq("id", sourceRecordId)
      .limit(1)
      .maybeSingle();
    return !error && Boolean(data);
  }

  const { data, error } = await supabase
    .from(sourceTable)
    .select("id")
    .eq("id", sourceRecordId)
    .limit(1)
    .maybeSingle();

  return !error && Boolean(data);
}

export async function recordValidatedAttribution(input: AttributionRecordInput) {
  const exists = await verifyAuthoritativeSourceExists(input.sourceTable, input.sourceRecordId);
  if (!exists) {
    throw new Error(`Invalid attribution source: ${input.sourceTable}:${input.sourceRecordId} does not exist.`);
  }

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("marketing_attribution_events")
    .upsert(
      {
        campaign_id: input.campaignId ?? null,
        utm_campaign: input.utmCampaign ?? null,
        utm_source: input.utmSource ?? null,
        utm_medium: input.utmMedium ?? null,
        source_table: input.sourceTable,
        source_record_id: input.sourceRecordId,
        attribution_type: input.attributionType,
        attributed_revenue_pence: Math.max(0, Math.round(input.attributedRevenuePence)),
        occurred_at: input.occurredAt ?? new Date().toISOString(),
      },
      { onConflict: "source_table,source_record_id" }
    )
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  return data;
}
