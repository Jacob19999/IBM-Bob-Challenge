"use client";

import { useEffect, useState } from "react";
import type { Mechanism } from "@triaggent/shared";
import {
  HospitalCallModal,
  type CallModalHospital,
  type HospitalCallType,
  type LoggedCallEntry,
} from "../components/HospitalCallModal";
import { Badge, Card, PhoneIcon, SectionLabel } from "../components/ui";

const PRESET_HOSPITALS: CallModalHospital[] = [
  {
    id: "mn-hennepin-burn",
    name: "Hennepin Healthcare Burn Center",
    city: "Minneapolis",
    state: "MN",
    transportMinutes: 18,
    transportMode: "ground",
  },
  {
    id: "mn-regions-burn",
    name: "Regions Hospital Burn Center",
    city: "Saint Paul",
    state: "MN",
    transportMinutes: 22,
    transportMode: "ground",
  },
  {
    id: "mn-miller-dwan",
    name: "Miller-Dwan Burn Center at Essentia Health Duluth",
    city: "Duluth",
    state: "MN",
    transportMinutes: 42,
    transportMode: "air",
  },
  {
    id: "mn-mayo-saintmarys",
    name: "Mayo Clinic Hospital, Saint Mary's Campus",
    city: "Rochester",
    state: "MN",
    transportMinutes: 35,
    transportMode: "air",
  },
  {
    id: "mn-childrens-mpls",
    name: "Children's Hospital and Clinics of Minnesota",
    city: "Minneapolis",
    state: "MN",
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
}

export function CallSimulatorStudio() {
  const [selectedHospital, setSelectedHospital] = useState<CallModalHospital>(PRESET_HOSPITALS[0]!);
  const [callType, setCallType] = useState<HospitalCallType>("capacity");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResultHospital[]>([]);
  const [searching, setSearching] = useState(false);

  // Patient context for realistic clinical handoff & pre-notification calls
  const [ageYears, setAgeYears] = useState("34");
  const [tbsaPercent, setTbsaPercent] = useState("24");
  const [mechanism, setMechanism] = useState<Mechanism>("flame");
  const [inhalationInjury, setInhalationInjury] = useState(true);

  const [sessionLog, setSessionLog] = useState<LoggedCallEntry[]>([]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/hospitals/search?q=${encodeURIComponent(q)}&limit=8`);
        const json = (await res.json()) as { results?: SearchResultHospital[] };
        if (!cancelled) setSearchResults(json.results ?? []);
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const parsedAge = Math.max(0, Number(ageYears) || 34);
  const parsedTbsa = Math.min(100, Math.max(0, Number(tbsaPercent) || 24));
  const patientSummary = `${parsedAge}yo, ${parsedTbsa}% TBSA ${mechanism}${inhalationInjury ? ", inhalation suspected" : ""}`;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        {/* Left Control Column */}
        <div className="space-y-4">
          <Card padding="md">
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
                    className={`rounded-xl border px-3 py-2.5 text-left transition ${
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

          <Card padding="md">
            <SectionLabel>2. Receiving Hospital</SectionLabel>
            <div className="mt-2.5 space-y-2">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search any US hospital (name or city)…"
                className="min-h-[38px] w-full rounded-xl border border-ink-200 px-3 text-[12px] focus:border-nav-400 focus:outline-none"
              />
              {searching && (
                <div className="text-[11px] text-ink-400">Searching hospital registry…</div>
              )}
              {searchResults.length > 0 && (
                <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-ink-100 bg-canvas-50 p-1.5">
                  {searchResults.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        setSelectedHospital({
                          id: h.id,
                          name: h.name,
                          city: h.city,
                          state: h.state,
                          transportMinutes: 25,
                          transportMode: "ground",
                        });
                        setSearchQuery("");
                        setSearchResults([]);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-white"
                    >
                      <span className="truncate font-medium text-ink-900">{h.name}</span>
                      <span className="shrink-0 text-[10px] text-ink-500">
                        {[h.city, h.state].filter(Boolean).join(", ")}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="pt-1 text-[10px] font-bold uppercase tracking-eyebrow text-ink-400">
                Quick-Select Burn &amp; Trauma Centers
              </div>
              <div className="grid gap-1.5">
                {PRESET_HOSPITALS.map((h) => {
                  const active = selectedHospital.id === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setSelectedHospital(h)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[12px] transition ${
                        active
                          ? "border-nav-300 bg-nav-50/70 font-semibold text-nav-900"
                          : "border-ink-100 bg-white text-ink-700 hover:bg-canvas-50"
                      }`}
                    >
                      <span className="truncate">{h.name}</span>
                      <span className="shrink-0 text-[10px] text-ink-500">
                        {h.city}, {h.state}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>

          <Card padding="md">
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
        <div className="space-y-5">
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
