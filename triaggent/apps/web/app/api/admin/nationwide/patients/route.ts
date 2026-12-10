import { NextResponse } from "next/server";
import { supabaseService } from "@triaggent/shared";
import type { LivePatient } from "../../../../admin/minnesota/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = supabaseService();
  try {
    const { data, error } = await db.rpc("us_live_patients");
    if (error) throw error;
    const activePatients: LivePatient[] = (data ?? []).map((r: any) => ({
      caseId: r.case_id,
      lat: Number(r.lat),
      lng: Number(r.lng),
      status: r.status,
      recommendedHospitalId: r.recommended_hospital_id ?? null,
      selectedHospitalId: r.selected_hospital_id ?? null,
      confirmedTransportMode: r.confirmed_transport_mode ?? null,
      physicianId: r.physician_id ?? null,
      tbsaPercent: r.tbsa_percent == null ? null : Number(r.tbsa_percent),
      mechanism: r.mechanism ?? null,
      additionalMechanisms: Array.isArray(r.additional_mechanisms)
        ? (r.additional_mechanisms as string[])
        : [],
      ageYears: r.age_years == null ? null : Number(r.age_years),
      createdAt: r.created_at,
    }));

    return NextResponse.json(
      { activePatients },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: "nationwide patients fetch failed", message },
      { status: 500 },
    );
  }
}
