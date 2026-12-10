"use client";

import { useEffect, useMemo, useState } from "react";
import type { Mechanism } from "@triaggent/shared";
import {
  HospitalCallModal,
  type CallModalHospital,
  type HospitalCallType,
  type LoggedCallEntry,
} from "../components/HospitalCallModal";
import {
  clearJudgePhoneOverride,
  loadJudgePhone,
  saveJudgePhone,
  subscribeCallSettings,
} from "../components/speech";
import { Badge, Card, PhoneIcon, SectionLabel } from "../components/ui";

type HospitalTierFilter =
  | "all"
  | "burn"
  | "peds"
  | "l1"
  | "l2"
  | "l3"
  | "l4_l5"
  | "ed"
  | "cah";

const TIER_FILTERS: Array<{ id: HospitalTierFilter; label: string }> = [
  { id: "all", label: "All Levels" },
  { id: "burn", label: "Burn" },
  { id: "peds", label: "Peds" },
  { id: "l1", label: "Level 1" },
  { id: "l2", label: "Level 2" },
  { id: "l3", label: "Level 3" },
  { id: "l4_l5", label: "Level 4/5" },
  { id: "ed", label: "ED" },
  { id: "cah", label: "CAH" },
];

const PRESET_HOSPITALS: CallModalHospital[] = [
  {
    id: "ef703075-df7f-489f-87aa-b0dc3ca59eee",
    name: "Hennepin Healthcare Burn Center",
    city: "Minneapolis",
    state: "MN",
    capabilities: ["aba_verified_burn", "level_1_trauma"],
    tierLabel: "ABA Burn Center",
    transportMinutes: 18,
    transportMode: "ground",
  },
  {
    id: "0ccff013-5dfb-4ef9-8150-7615c81b1f1d",
    name: "Regions Hospital Burn Center",
    city: "Saint Paul",
    state: "MN",
    capabilities: ["aba_verified_burn", "level_1_trauma"],
    tierLabel: "ABA Burn Center",
    transportMinutes: 22,
    transportMode: "ground",
  },
  {
    id: "e0d43478-20e6-4b50-8445-e1b987c51a44",
    name: "Miller-Dwan Burn Center at Essentia Health Duluth",
    city: "Duluth",
    state: "MN",
    capabilities: ["aba_verified_burn"],
    tierLabel: "ABA Burn Center",
    transportMinutes: 42,
    transportMode: "air",
  },
  {
    id: "d44f77e3-c648-4050-88dd-ebfa48a14ccb",
    name: "Mayo Clinic Hospital, Saint Mary's Campus",
    city: "Rochester",
    state: "MN",
    capabilities: ["level_1_trauma", "pediatric_trauma_level_1"],
    tierLabel: "Level 1 Trauma",
    transportMinutes: 35,
    transportMode: "air",
  },
  {
    id: "bc1db8bc-b3fd-4b35-b6cd-767c8b3fc483",
    name: "Children's Hospital and Clinics of Minnesota",
    city: "Minneapolis",
    state: "MN",
    capabilities: ["pediatric_trauma_level_1"],
    tierLabel: "Pediatric Trauma",
    transportMinutes: 20,
    transportMode: "ground",
  },
];

interface SearchResultHospital {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  phone: string | null;
  capabilities?: string[];
  bedsBurn?: number | null;
  bedsTotal?: number | null;
}

function formatShortTierBadge(capabilities: string[] | undefined, name: string): string {
  const caps = new Set(capabilities ?? []);
  const lower = name.toLowerCase();
  if (caps.has("pediatric_burn")) return "Peds Burn";
  if (caps.has("aba_verified_burn")) return "ABA Burn";
  if (caps.has("pediatric_trauma_level_1") || caps.has("pediatric_trauma_level_2")) return "Peds Trauma";
  if (caps.has("level_1_trauma")) return "Level 1";
  if (caps.has("level_2_trauma")) return "Level 2";
  if (caps.has("level_3_trauma")) return "Level 3";
  if (caps.has("level_4_trauma")) return "Level 4";
  if (caps.has("level_5_trauma")) return "Level 5";
  if (caps.has("critical_access")) return "CAH";
  if (caps.has("emergency_department")) return "ED";
  if (lower.includes("burn")) return "Burn";
  return "Hospital";
}

function tierBadgeTone(badge: string): "emergency" | "info" | "warn" | "neutral" {
  if (badge === "ABA Burn" || badge === "Peds Burn" || badge === "Burn") return "emergency";
  if (badge === "Level 1" || badge === "Level 2" || badge === "Peds Trauma") return "info";
  if (badge === "Level 3" || badge === "Level 4" || badge === "Level 5") return "warn";
  return "neutral";
}

export function CallSimulatorStudio() {
  const [selectedHospital, setSelectedHospital] = useState<CallModalHospital>(PRESET_HOSPITALS[0]!);
  const [callType, setCallType] = useState<HospitalCallType>("capacity");
  const [tierFilter, setTierFilter] = useState<HospitalTierFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [browseResults, setBrowseResults] = useState<SearchResultHospital[]>([]);
  const [searching, setSearching] = useState(false);

  // Global Judge Phone Override — synced across /calls and /intake
  const [judgePhone, setJudgePhone] = useState("");
  useEffect(() => {
    setJudgePhone(loadJudgePhone());
    return subscribeCallSettings(() => {
      setJudgePhone(loadJudgePhone());
    });
  }, []);

  // Patient context for realistic clinical handoff & pre-notification calls
  const [ageYears, setAgeYears] = useState("34");
  const [tbsaPercent, setTbsaPercent] = useState("24");
  const [mechanism, setMechanism] = useState<Mechanism>("flame");
  const [inhalationInjury, setInhalationInjury] = useState(true);

  const [sessionLog, setSessionLog] = useState<LoggedCallEntry[]>([]);

  useEffect(() => {
    const q = searchQuery.trim();
    let cancelled = false;
    const delayMs = q.length > 0 ? 220 : 0;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({
          tier: tierFilter,
          browse: "1",
          limit: "10",
        });
        if (q.length >= 2) {
          params.set("q", q);
        }
        const res = await fetch(`/api/hospitals/search?${params.toString()}`);
        const json = (await res.json()) as { results?: SearchResultHospital[] };
        if (!cancelled) setBrowseResults(json.results ?? []);
      } catch {
        if (!cancelled) setBrowseResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, delayMs);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, tierFilter]);

  const parsedAge = Math.max(0, Number(ageYears) || 34);
  const parsedTbsa = Math.min(100, Math.max(0, Number(tbsaPercent) || 24));
  const patientSummary = useMemo(
    () =>
      `${parsedAge} year old, ${parsedTbsa}% TBSA ${mechanism} burn${inhalationInjury ? ", inhalation injury suspected" : ""}`,
    [parsedAge, parsedTbsa, mechanism, inhalationInjury],
  );

  const phoneOverrideActive = judgePhone.trim().length > 0;

  return (
    <div className="space-y-5">
      {/* Global Judge Phone Override Banner */}
      <Card
        padding="sm"
        className={
          phoneOverrideActive
            ? "border border-emergency-300 bg-emergency-50/60"
            : "border border-ink-100 bg-white"
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <SectionLabel tone={phoneOverrideActive ? "accent" : "neutral"}>
                Global Judge Phone Override
              </SectionLabel>
              <Badge tone={phoneOverrideActive ? "go" : "neutral"} size="sm">
                {phoneOverrideActive
                  ? "Active across all calls"
                  : "Inactive — using Website Simulator"}
              </Badge>
            </div>
            <p className="mt-0.5 text-[11px] text-ink-600">
              {phoneOverrideActive
                ? "Every call across Triage & Call Studio (bed checks, transfer desk, pre-notifications) will dial this phone number."
                : "Enter a judge phone number once to route all live calls to your phone, or leave blank to use the interactive Website Simulator."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="tel"
              value={judgePhone}
              onChange={(e) => {
                const next = e.target.value;
                setJudgePhone(next);
                saveJudgePhone(next);
              }}
              placeholder="Judge phone (e.g. +1 507-351-6545)"
              className="min-h-[36px] w-60 rounded-lg border border-ink-200 bg-white px-3 text-[12px] focus:border-emergency-400 focus:outline-none"
            />
            {phoneOverrideActive && (
              <button
                type="button"
                onClick={() => {
                  clearJudgePhoneOverride();
                  setJudgePhone("");
                }}
                className="min-h-[36px] rounded-lg border border-ink-200 bg-white px-3 text-[11px] font-semibold text-ink-700 hover:bg-canvas-50"
              >
                Clear (Use Simulator)
              </button>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* Left Control Column */}
        <div className="min-w-0 space-y-4">
          <Card data-tour="call-scenarios" padding="md" className="overflow-hidden">
            <SectionLabel>1. Call Scenario</SectionLabel>
            <div className="mt-2.5 grid gap-1.5">
              {(
                [
                  ["capacity", "Bed Capacity Checkup", "AI calls hospital for random open-bed & ETA update"],
                  ["transfer_center", "Call Receiving Hospital", "You talk directly to simulated transfer coordinator"],
                  ["prenotify", "Auto Pre-Notification Brief", "Verbatim brief + clinical-question deflection guardrail"],
                ] as Array<[HospitalCallType, string, string]>
              ).map(([id, title, desc]) => {
                const active = callType === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCallType(id)}
                    className={`w-full min-w-0 rounded-xl border px-3 py-2.5 text-left transition ${
                      active
                        ? "border-emergency-300 bg-emergency-50/70 shadow-sm"
                        : "border-ink-100 bg-white hover:border-ink-200 hover:bg-canvas-50"
                    }`}
                  >
                    <div className={`text-[13px] font-semibold ${active ? "text-emergency-900" : "text-ink-900"}`}>
                      {title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-ink-500">{desc}</div>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card padding="md" className="overflow-hidden">
            <div className="flex items-center justify-between gap-2">
              <SectionLabel>2. Receiving Hospital</SectionLabel>
              <span className="text-[10px] font-semibold uppercase tracking-eyebrow text-ink-400">
                All Levels
              </span>
            </div>

            {/* Hospital Capability / Level Filter */}
            <div className="mt-2.5 flex flex-wrap gap-1">
              {TIER_FILTERS.map((t) => {
                const active = tierFilter === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTierFilter(t.id)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                      active
                        ? "border-ink-900 bg-ink-900 text-white"
                        : "border-ink-200 bg-white text-ink-600 hover:border-ink-300 hover:text-ink-900"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 min-w-0 space-y-2">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search US hospitals across selected level…"
                className="min-h-[38px] w-full rounded-xl border border-ink-200 px-3 text-[12px] focus:border-nav-400 focus:outline-none"
              />

              {searching ? (
                <div className="text-[11px] text-ink-400">Loading hospitals…</div>
              ) : browseResults.length > 0 ? (
                <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
                  {browseResults.map((h) => {
                    const active = selectedHospital.id === h.id;
                    const tierBadge = formatShortTierBadge(h.capabilities, h.name);
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          setSelectedHospital({
                            id: h.id,
                            name: h.name,
                            city: h.city,
                            state: h.state,
                            capabilities: h.capabilities,
                            tierLabel: tierBadge,
                            transportMinutes: 25,
                            transportMode: "ground",
                          });
                        }}
                        className={`w-full min-w-0 overflow-hidden rounded-xl border px-3 py-2 text-left transition ${
                          active
                            ? "border-nav-300 bg-nav-50/70 text-nav-900"
                            : "border-ink-100 bg-white text-ink-800 hover:bg-canvas-50"
                        }`}
                      >
                        <div className="truncate text-[12px] font-semibold">{h.name}</div>
                        <div className="mt-0.5 flex min-w-0 items-center justify-between gap-2 text-[10px] text-ink-500">
                          <span className="truncate">
                            {[h.city, h.state].filter(Boolean).join(", ") || "US Facility"}
                          </span>
                          <Badge tone={tierBadgeTone(tierBadge)} size="sm" className="shrink-0">
                            {tierBadge}
                          </Badge>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-ink-100 bg-canvas-50 px-3 py-2 text-[11px] text-ink-500">
                  No hospitals matched that filter. Try switching level pills or clearing search.
                </div>
              )}

              {tierFilter === "all" && searchQuery.trim().length < 2 && (
                <>
                  <div className="pt-1 text-[10px] font-bold uppercase tracking-eyebrow text-ink-400">
                    Quick-Select Minnesota Centers
                  </div>
                  <div className="grid min-w-0 gap-1.5">
                    {PRESET_HOSPITALS.map((h) => {
                      const active = selectedHospital.id === h.id;
                      const tierBadge = h.tierLabel ?? formatShortTierBadge(h.capabilities, h.name);
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => setSelectedHospital(h)}
                          className={`w-full min-w-0 overflow-hidden rounded-xl border px-3 py-2 text-left transition ${
                            active
                              ? "border-nav-300 bg-nav-50/70 text-nav-900"
                              : "border-ink-100 bg-white text-ink-700 hover:bg-canvas-50"
                          }`}
                        >
                          <div className="truncate text-[12px] font-semibold">{h.name}</div>
                          <div className="mt-0.5 flex min-w-0 items-center justify-between gap-2 text-[10px] text-ink-500">
                            <span className="truncate">
                              {h.city}, {h.state}
                            </span>
                            <Badge tone={tierBadgeTone(tierBadge)} size="sm" className="shrink-0">
                              {tierBadge}
                            </Badge>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </Card>

          <Card padding="md" className="overflow-hidden">
            <SectionLabel>3. Case Context (Zero-PHI)</SectionLabel>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-[12px]">
              <label className="grid gap-1">
                <span className="font-semibold text-ink-600">Age (yrs)</span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={ageYears}
                  onChange={(e) => setAgeYears(e.target.value)}
                  className="min-h-[36px] rounded-lg border border-ink-200 px-2.5 text-[12px]"
                />
              </label>
              <label className="grid gap-1">
                <span className="font-semibold text-ink-600">TBSA (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={tbsaPercent}
                  onChange={(e) => setTbsaPercent(e.target.value)}
                  className="min-h-[36px] rounded-lg border border-ink-200 px-2.5 text-[12px]"
                />
              </label>
              <label className="col-span-2 grid gap-1">
                <span className="font-semibold text-ink-600">Mechanism</span>
                <select
                  value={mechanism}
                  onChange={(e) => setMechanism(e.target.value as Mechanism)}
                  className="min-h-[36px] rounded-lg border border-ink-200 bg-white px-2.5 text-[12px] capitalize"
                >
                  {(["flame", "scald", "chemical", "electrical", "contact", "inhalation", "other"] as const).map(
                    (m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label className="col-span-2 flex items-center gap-2 pt-1 font-medium text-ink-700">
                <input
                  type="checkbox"
                  checked={inhalationInjury}
                  onChange={(e) => setInhalationInjury(e.target.checked)}
                />
                Inhalation injury suspected
              </label>
            </div>
          </Card>
        </div>

        {/* Main Call Stage */}
        <div className="min-w-0 space-y-5">
          <HospitalCallModal
            open
            embedded
            callType={callType}
            hospital={selectedHospital}
            caseId="demo-call-studio"
            caseFields={{
              ageYears: parsedAge,
              tbsaPercent: parsedTbsa,
              mechanism,
              additionalMechanisms: [],
              inhalationInjury,
            }}
            patientCount={1}
            patientSummary={patientSummary}
            onCallLogged={(entry) => setSessionLog((prev) => [entry, ...prev].slice(0, 20))}
          />

          {/* Session Bed Capacity & Call Log */}
          <Card padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PhoneIcon className="h-4 w-4 text-emergency-600" />
                <SectionLabel>Session Call &amp; Bed Update Log</SectionLabel>
              </div>
              <Badge tone="neutral" size="sm">
                {sessionLog.length} call{sessionLog.length === 1 ? "" : "s"}
              </Badge>
            </div>

            {sessionLog.length === 0 ? (
              <p className="mt-3 text-[12px] text-ink-500">
                Run a bed capacity checkup, ask the simulated receiving hospital desk, or dial your
                phone above — every randomized bed update and acknowledgement will appear here.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-ink-100 rounded-xl border border-ink-100 bg-canvas-50/50">
                {sessionLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-[12px]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-ink-900">{entry.hospitalName}</div>
                      <div className="text-[11px] text-ink-500">
                        {new Date(entry.timestamp).toLocaleTimeString()} ·{" "}
                        {entry.deliveryMode === "dial_phone" ? "Phone Call" : "Website Simulator"}
                        {entry.coordinatorName ? ` · Answered by ${entry.coordinatorName}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {entry.callType === "prenotify" ? (
                        <Badge tone="go" size="sm">{entry.summary}</Badge>
                      ) : (
                        <Badge tone={entry.available === "full" ? "stop" : "go"} size="sm">
                          {entry.summary}
                        </Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
