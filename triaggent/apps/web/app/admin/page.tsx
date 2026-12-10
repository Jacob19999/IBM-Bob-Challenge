import Link from "next/link";
import { hasSupabaseServiceConfig } from "@triaggent/capability-registry";
import { supabaseService } from "@triaggent/shared";
import { ResetCase2Button } from "./ResetCase2Button";
import { AdminTabs } from "./AdminTabs";
import type { CaseRow } from "./CasesTab";
import { TopBar, SectionLabel } from "../components/ui";

// Admin surface. Two tabs:
//   1. Active cases — in-flight cases only (status in intake/routed/
//                     transferred); excludes closed/error finalized cases.
//                     "Active" = a patient whose plan is not yet confirmed,
//                     a plan-confirmed patient still at the origin, or a
//                     patient currently in transfer.
//   2. Minnesota   — Regional-manager live map (BEI overlay, physicians,
//                    active patients with confirmed routes, capacity, and
//                    past-patients history).
// The server shell stays responsible for loading the cases data so the
// existing audit table continues to render on first paint without a client
// round-trip. The new tab content is loaded dynamically (see AdminTabs).

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CLERK_ENABLED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

interface HospitalLookup {
  id: string;
  name: string;
}

interface PhysicianLookup {
  id: string;
  display_name: string;
  clerk_user_id: string | null;
}

// In-flight case statuses: plan not confirmed ("intake"), plan confirmed but
// patient still at origin ("routed"), and transfer underway/complete but not
// finalized ("transferred"). Closed and error cases are treated as finalized.
const ACTIVE_STATUSES = ["intake", "routed", "transferred"] as const;

async function loadCases(): Promise<{
  cases: CaseRow[];
  hospitals: Map<string, string>;
  physicians: Map<string, string>;
}> {
  const db = supabaseService();
  const { data: cases } = await db
    .from("cases")
    .select(
      "id, age_years, tbsa_percent, mechanism, additional_mechanisms, degradation_tier, recommended_hospital_id, status, created_at, created_by, physician_id",
    )
    .in("status", ACTIVE_STATUSES as unknown as string[])
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = (cases ?? []) as CaseRow[];

  const hospitalIds = Array.from(
    new Set(rows.map((r) => r.recommended_hospital_id).filter(Boolean)),
  ) as string[];
  const hospitals = new Map<string, string>();
  if (hospitalIds.length > 0) {
    const { data: hs } = await db.from("hospitals").select("id, name").in("id", hospitalIds);
    for (const h of (hs ?? []) as HospitalLookup[]) hospitals.set(h.id, h.name);
  }

  // Physician display-name lookup keyed by BOTH physician_id (uuid) and
  // created_by (Clerk user id), so older cases stamped only with created_by
  // and newer cases stamped with physician_id both resolve to a name.
  const physicianIds = Array.from(
    new Set(rows.map((r) => r.physician_id).filter(Boolean)),
  ) as string[];
  const clerkIds = Array.from(
    new Set(rows.map((r) => r.created_by).filter(Boolean)),
  ) as string[];
  const physicians = new Map<string, string>();
  if (physicianIds.length > 0 || clerkIds.length > 0) {
    const orClauses: string[] = [];
    if (physicianIds.length > 0) {
      orClauses.push(`id.in.(${physicianIds.join(",")})`);
    }
    if (clerkIds.length > 0) {
      const quoted = clerkIds.map((v) => `"${v.replace(/"/g, '\\"')}"`).join(",");
      orClauses.push(`clerk_user_id.in.(${quoted})`);
    }
    const { data: ps } = await db
      .from("physicians")
      .select("id, display_name, clerk_user_id")
      .or(orClauses.join(","));
    for (const p of (ps ?? []) as PhysicianLookup[]) {
      if (p.display_name) {
        physicians.set(p.id, p.display_name);
        if (p.clerk_user_id) physicians.set(p.clerk_user_id, p.display_name);
      }
    }
  }

  return { cases: rows, hospitals, physicians };
}

export default async function AdminPage() {
  const guest = CLERK_ENABLED && !(await (await import("@clerk/nextjs/server")).auth()).userId;
  const operations = !guest && hasSupabaseServiceConfig() ? await loadCases() : null;
  return (
    <main className="min-h-screen bg-canvas pb-20 md:pb-0">
      {!CLERK_ENABLED && <TopBar />}
      <div className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-10">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <SectionLabel tone="accent">Regional Operations &amp; Audit</SectionLabel>
            <h1 className="mt-2 font-display text-[26px] font-semibold tracking-tight text-ink-900 sm:text-[30px] md:text-[34px]">
              BurnRoute operations
            </h1>
            <p className="mt-1.5 text-[14px] text-ink-500">
              Active case audit trail · Nationwide trauma network · Minnesota detailed BEI heatmap
            </p>
          </div>
          <div className="flex items-center gap-3">
            {operations && <ResetCase2Button />}
            <Link
              href="/intake"
              className="rounded-full border border-ink-100 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-ink-600 hover:border-ink-300 hover:text-ink-900"
            >
              ← New intake
            </Link>
          </div>
        </header>

        {operations ? (
          <AdminTabs
            cases={operations.cases}
            hospitalsEntries={Array.from(operations.hospitals.entries())}
            physiciansEntries={Array.from(operations.physicians.entries())}
          />
        ) : (
          <p data-tour="ops-views" className="rounded-card border border-ink-200 bg-white px-4 py-3 text-sm text-ink-700 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1]">
            {guest ? (
              <>Sign in to open Regional Ops. You can continue the public walkthrough from here.</>
            ) : "Regional operations data is unavailable in this environment."}
          </p>
        )}
      </div>
    </main>
  );
}
