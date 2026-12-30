import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/supabase/env";

export interface IntegrationSummary {
  provider_key: string;
  display_name: string;
  category: string;
  status: "not_configured" | "configured_untested" | "connected" | "error" | "expired";
  last_sync_at: string | null;
  last_error: string | null;
}

export interface CommandCentreSnapshot {
  migrationPending: boolean;
  supabaseConnected: boolean;
  kpis: {
    activeCompetitors: number;
    trackedKeywords: number;
    activeSources: number;
    upcomingEvents: number;
    newDevelopments: number;
    unreadAlerts: number;
    commercialOpportunities: number;
    activeAutomations: number;
  };
  firstPartyPerformance: {
    totalBookings: number;
    newEnquiries: number;
    activeClients: number;
  };
  integrations: IntegrationSummary[];
  monthlyAiSpendPence: number;
  monthlyAiCapPence: number;
}

const DEFAULT_INTEGRATIONS: IntegrationSummary[] = [
  { provider_key: "openai", display_name: "OpenAI Responses API", category: "ai", status: process.env.OPENAI_API_KEY ? "configured_untested" : "not_configured", last_sync_at: null, last_error: null },
  { provider_key: "google_analytics", display_name: "Google Analytics 4", category: "analytics", status: "not_configured", last_sync_at: null, last_error: null },
  { provider_key: "google_search_console", display_name: "Google Search Console", category: "seo", status: "not_configured", last_sync_at: null, last_error: null },
  { provider_key: "google_business_profile", display_name: "Google Business Profile", category: "local_seo", status: "not_configured", last_sync_at: null, last_error: null },
  { provider_key: "semrush", display_name: "Semrush API", category: "seo", status: "not_configured", last_sync_at: null, last_error: null },
  { provider_key: "ahrefs", display_name: "Ahrefs API", category: "seo", status: "not_configured", last_sync_at: null, last_error: null },
  { provider_key: "meta", display_name: "Meta (Instagram & Facebook)", category: "social", status: "not_configured", last_sync_at: null, last_error: null },
  { provider_key: "youtube", display_name: "YouTube Data API", category: "social", status: "not_configured", last_sync_at: null, last_error: null },
  { provider_key: "resend", display_name: "Resend Email Alerts", category: "notifications", status: process.env.RESEND_API_KEY ? "configured_untested" : "not_configured", last_sync_at: null, last_error: null },
];

export async function getCommandCentreSnapshot(): Promise<CommandCentreSnapshot> {
  if (!isSupabaseAdminConfigured()) {
    return {
      migrationPending: true,
      supabaseConnected: false,
      kpis: {
        activeCompetitors: 0,
        trackedKeywords: 0,
        activeSources: 0,
        upcomingEvents: 0,
        newDevelopments: 0,
        unreadAlerts: 0,
        commercialOpportunities: 0,
        activeAutomations: 0,
      },
      firstPartyPerformance: { totalBookings: 0, newEnquiries: 0, activeClients: 0 },
      integrations: DEFAULT_INTEGRATIONS,
      monthlyAiSpendPence: 0,
      monthlyAiCapPence: 5000,
    };
  }

  const supabase = createSupabaseAdminClient();

  // Read-only counts from existing Avorria Performance tables
  const [jobsRes, clientsRes, intakeRes] = await Promise.all([
    supabase.from("control_records").select("id", { count: "exact", head: true }).eq("collection", "jobs"),
    supabase.from("control_records").select("id", { count: "exact", head: true }).eq("collection", "clients"),
    supabase.from("intake_requests").select("id", { count: "exact", head: true }).eq("kind", "enquiry").eq("status", "new"),
  ]);

  // Check if marketing_* migration has been applied
  const settingsRes = await supabase.from("marketing_settings").select("ai_max_monthly_spend_pence").eq("singleton_key", "default").maybeSingle();
  if (settingsRes.error) {
    return {
      migrationPending: true,
      supabaseConnected: true,
      kpis: {
        activeCompetitors: 0,
        trackedKeywords: 0,
        activeSources: 0,
        upcomingEvents: 0,
        newDevelopments: 0,
        unreadAlerts: 0,
        commercialOpportunities: 0,
        activeAutomations: 0,
      },
      firstPartyPerformance: {
        totalBookings: jobsRes.count ?? 0,
        newEnquiries: intakeRes.count ?? 0,
        activeClients: clientsRes.count ?? 0,
      },
      integrations: DEFAULT_INTEGRATIONS,
      monthlyAiSpendPence: 0,
      monthlyAiCapPence: 5000,
    };
  }

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const [compRes, kwRes, srcRes, evRes, artRes, alertRes, oppRes, autoRes, intRes, usageRes] = await Promise.all([
    supabase.from("marketing_competitors").select("id", { count: "exact", head: true }).eq("monitoring_active", true).is("archived_at", null),
    supabase.from("marketing_keywords").select("id", { count: "exact", head: true }).is("archived_at", null),
    supabase.from("marketing_sources").select("id", { count: "exact", head: true }).eq("enabled", true),
    supabase.from("marketing_events").select("id", { count: "exact", head: true }).gte("start_date", new Date().toISOString().slice(0, 10)).is("archived_at", null),
    supabase.from("marketing_articles").select("id", { count: "exact", head: true }).gte("discovered_at", new Date(Date.now() - 7 * 86_400_000).toISOString()),
    supabase.from("marketing_notifications").select("id", { count: "exact", head: true }).is("read_at", null).is("archived_at", null),
    supabase.from("marketing_opportunities").select("id", { count: "exact", head: true }).is("archived_at", null),
    supabase.from("marketing_automations").select("id", { count: "exact", head: true }).eq("enabled", true),
    supabase.from("marketing_integrations").select("provider_key, display_name, category, status, last_sync_at, last_error").order("category"),
    supabase.from("marketing_api_usage").select("estimated_cost_pence").gte("occurred_at", monthStart.toISOString()),
  ]);

  const monthlyAiSpendPence = (usageRes.data ?? []).reduce((sum, row) => sum + (row.estimated_cost_pence ?? 0), 0);

  return {
    migrationPending: false,
    supabaseConnected: true,
    kpis: {
      activeCompetitors: compRes.count ?? 0,
      trackedKeywords: kwRes.count ?? 0,
      activeSources: srcRes.count ?? 0,
      upcomingEvents: evRes.count ?? 0,
      newDevelopments: artRes.count ?? 0,
      unreadAlerts: alertRes.count ?? 0,
      commercialOpportunities: oppRes.count ?? 0,
      activeAutomations: autoRes.count ?? 0,
    },
    firstPartyPerformance: {
      totalBookings: jobsRes.count ?? 0,
      newEnquiries: intakeRes.count ?? 0,
      activeClients: clientsRes.count ?? 0,
    },
    integrations: (intRes.data as IntegrationSummary[] | null) ?? DEFAULT_INTEGRATIONS,
    monthlyAiSpendPence,
    monthlyAiCapPence: settingsRes.data?.ai_max_monthly_spend_pence ?? 5000,
  };
}
