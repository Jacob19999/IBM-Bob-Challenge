"use client";

import { useState, useCallback, useMemo, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { resolveZip, splitZipEntry, type SplitZipOption } from "@triaggent/shared/geocode";
import { deriveAirState } from "@triaggent/shared/air-state";
import {
  buildPrenotifScript,
  type BurnDecision,
  type BurnDepth,
  type BurnRegion,
  type CapacityTranscriptTurn,
  type ElectricalVoltage,
  type InhalationSign,
  type CaseInput,
  type Mechanism,
  type ScoreBreakdown,
  type StagedTransferPlan,
  type TransferOriginType,
} from "@triaggent/shared";
import type { BurnVisualObservation, ClinicalTriageBundle } from "@triaggent/clinical-rag/types";
import { MnTransferModal } from "./MnTransferModal";
import { getTemplateById, recommendTemplateForHospital } from "./transferTemplates";
import { DemoPresetStrip, ExtendedClinicalFields } from "./ExtendedClinicalFields";
import { DEMO_PRESETS, type DemoPreset } from "./demoPresets";
import { TriageCommandTabs } from "./TriageCommandTabs";
import { loadIntakeCache, saveIntakeCache, clearIntakeCache } from "./intakeCache";
import {
  HospitalCallModal,
  type HospitalCallType,
  type PrenotifCompletePayload,
  type SimulatedCallTurnPayload,
  type SimulatedCapacityUpdatePayload,
} from "../components/HospitalCallModal";
import {
  clearJudgePhoneOverride,
  loadCallDeliveryMode,
  loadJudgePhone,
  saveCallDeliveryMode,
  saveJudgePhone,
  subscribeCallSettings,
  type CallDeliveryMode,
} from "../components/speech";
import {
  Card,
  Button,
  ButtonLink,
  Badge,
  LiveBadge,
  SectionLabel,
  Stat,
  ArrowRightIcon,
  PhoneIcon,
  PlayIcon,
  DownloadIcon,
  CheckIcon,
  FlameIcon,
  TruckIcon,
  PlaneIcon,
  ClockIcon,
  AlertIcon,
  DropletIcon,
  FlaskIcon,
  BoltIcon,
  HandIcon,
  LungsIcon,
  MoreIcon,
  MapPinIcon,
} from "../components/ui";
import type { SVGProps, ComponentType } from "react";

const RouteMap = dynamic(() => import("./RouteMap").then((m) => m.RouteMap), {
  ssr: false,
  loading: () => (
    <div className="h-80 w-full animate-pulse rounded-card border border-ink-100 bg-canvas-100" />
  ),
});

const LocationMinimap = dynamic(() => import("./LocationMinimap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-canvas-100" />,
});

interface TransportBreakdown {
  groundMinutes: number | null;
  groundMiles: number | null;
  airMinutes: number | null;
  airDistanceNm: number | null;
  airCruiseMinutes: number | null;
  activationMin: number;
  groundToLaunchMin: number;
  landingMin: number;
  handoffMin: number;
  cruiseKnots: number;
  // Dual-tier air submode & route metadata.
  airSubmode?: "rotor_wing" | "fixed_wing";
  hemsBaseName?: string;
  repositionMin?: number;
  originAirport?: string;
  destAirport?: string;
  rotorRangeExceeded?: boolean;
  // Spec-alignment fields (see @triaggent/shared TransportBreakdown).
  timeSavedMinutes?: number;
  routingSource?: "AWS Location" | "OSRM" | "Haversine";
  weatherGated?: boolean;
  coverageGated?: boolean;
}

interface RankedCandidate {
  hospitalId: string;
  name: string;
  location: { lat: number; lng: number };
  city?: string;
  state?: string;
  capabilityScore: number;
  scoreBreakdown?: ScoreBreakdown;
  transportMinutes: number;
  transportMode: "ground" | "air";
  reasoning: string;
  transportBreakdown?: TransportBreakdown;
  capacityConfidence?: number;
  capacityAvailable?: string;
  bedsAvailable?: number | null;
  bedsSufficient?: boolean | null;
  callToConfirm?: boolean;
  // Polled-updated fields (Case 2 live-call flow).
  capacitySource?: string;       // "cache" | "tinyfish" | "retell" | "stale"
  capacityObservedAt?: string;   // ISO; drives the "refreshed N min ago" subline.
  capacityCallState?: "idle" | "calling" | "resolved";
  capacityEtaMinutes?: number | null;
  capacityUnitNote?: string | null;
  capacityCoordinator?: string | null;
  capacityTranscript?: CapacityTranscriptTurn[];
  // Per-hospital transfer protocol read from hospitals.metadata via /rank.
  // Present only for scraped hospitals (see scripts/scrape-regions-burn.ts);
  // when populated, drives the prenotif preview readback.
  transferProtocol?: {
    acceptsCriteria?: string;
    requiredFields?: string[];
    sourceUrl?: string;
  };
}

// ABA referral-criteria verdict — mirrors the shared type. Attached by the
// rank endpoints so the Results UI can surface "Optional transfer" framing
// when the case doesn't meet mandated-transfer criteria.
interface AbaCriteriaVerdict {
  met: boolean;
  triggers: string[];
  reason: string;
}

interface PatientProfileView {
  ageYears: number;
  tbsaPercent: number;
  mechanism: string;
  additionalMechanisms?: string[];
  inhalationInjury?: boolean;
  comorbidities?: string[];
}

interface PatientAssignmentView {
  patientIndex: number;
  profile: PatientProfileView;
  abaMet?: boolean;
  hospitalId: string | null;
  hospitalName: string | null;
  rank: number | null;
  assigned: boolean;
  reason: string;
}

interface RoutingRecommendation {
  tier: string;
  candidates: RankedCandidate[];
  generatedAt: string;
  caseId: string;
  patientLocation?: { lat: number; lng: number; source?: string };
  patientCount?: number;
  cohortSummary?: {
    patientCount: number;
    cohortFitsTop1: boolean;
    top3CombinedBeds: number;
    allAssigned?: boolean;
    distinctHospitals?: number;
  };
  abaCriteria?: AbaCriteriaVerdict;
  burnDecision?: BurnDecision;
  stagedTransfer?: StagedTransferPlan;
  patients?: PatientProfileView[];
  assignments?: PatientAssignmentView[];
}

const MECHANISMS = ["flame", "scald", "chemical", "electrical", "contact", "inhalation", "other"] as const;

// Mechanism → glyph. Kept alongside the enum so the PillGrid below stays
// a dumb list component and we only touch one place when adding a mechanism.
const MECHANISM_ICONS: Record<
  (typeof MECHANISMS)[number],
  ComponentType<SVGProps<SVGSVGElement>>
> = {
  flame: FlameIcon,
  scald: DropletIcon,
  chemical: FlaskIcon,
  electrical: BoltIcon,
  contact: HandIcon,
  inhalation: LungsIcon,
  other: MoreIcon,
};
type LocationMode = "zip" | "address";

interface ResolvedLoc {
  lat: number;
  lng: number;
  source: string;
}

const COMORBIDITIES: Array<{ value: string; label: string }> = [
  { value: "diabetes", label: "Diabetes" },
  { value: "cardiac", label: "Cardiac disease" },
  { value: "renal", label: "CKD / renal" },
  { value: "immunosuppression", label: "Immunosuppression" },
  { value: "pregnancy", label: "Pregnancy" },
  { value: "anticoagulation", label: "Anticoagulation" },
];

// Spec §3.3 "Capacity source" — raw `capacity_signals.source` value from
// the cascade (cache → TinyFish → Retell → manual) mapped to the
// dispatcher-facing label. "unknown" means no signal row was available
// and the card should say "call to confirm".
const SIGNAL_SOURCE_LABEL: Record<string, string> = {
  cache: "Cache (< 30 min)",
  tinyfish: "TinyFish scrape",
  retell: "Retell call-back",
  manual: "Manual entry",
  stale: "Stale signal",
  unknown: "Call to confirm",
};

// Spec §4 required caveat — must appear anywhere air minutes are shown.
// Stored as a constant so primary + backup list render the exact same
// text and a single edit keeps them in sync.
const AIR_MODE_CAVEAT =
  "Air transport is a modeled accessibility scenario. It does not guarantee aircraft availability, dispatch approval, weather acceptance, crew availability, or receiving-center acceptance.";

// Dispatcher-facing labels for the 7 spec §4 recommendation states.
const AIR_STATE_LABEL: Record<string, string> = {
  air_recommended: "Air recommended",
  ground_recommended: "Ground recommended",
  air_not_feasible_weather: "Air blocked — weather",
  air_not_feasible_coverage: "Air blocked — coverage",
  air_not_feasible_landing_infrastructure: "Air blocked — landing",
  air_not_worth_overhead: "Air not worth overhead",
  capacity_unknown_call_to_confirm: "Capacity unknown — call",
};

function shortAirportCode(label?: string): string | null {
  if (!label) return null;
  const match = label.match(/^([A-Z0-9]{3,4})\b/);
  return match?.[1] ?? null;
}

const SIGNAL_SOURCE_UNKNOWN = "Call to confirm";

function signalSourceLabel(source: string | undefined | null): string {
  if (!source) return SIGNAL_SOURCE_UNKNOWN;
  return SIGNAL_SOURCE_LABEL[source] ?? SIGNAL_SOURCE_UNKNOWN;
}

// Cosmetic capability chips on both primary and backup cards. Driven by
// the reasoning blob the ranker produces server-side — real matching
// happens in the routing engine, this is display-only. Pure function so
// BackupCard can call it too without re-inventing the regex.
function minutesForMode(candidate: RankedCandidate, mode: "ground" | "air"): number | null {
  const breakdown = candidate.transportBreakdown;
  if (breakdown) return mode === "air" ? breakdown.airMinutes : breakdown.groundMinutes;
  return candidate.transportMode === mode ? candidate.transportMinutes : null;
}

function withTransportMode(candidate: RankedCandidate, mode: "ground" | "air"): RankedCandidate {
  const minutes = minutesForMode(candidate, mode);
  return minutes === null ? candidate : { ...candidate, transportMode: mode, transportMinutes: minutes };
}

function derivedCapabilities(
  c: RankedCandidate,
): Array<{ label: string; tone: "go" | "info" | "neutral" }> {
  const out: Array<{ label: string; tone: "go" | "info" | "neutral" }> = [];
  const r = (c.reasoning || "").toLowerCase();
  if (r.includes("aba-verified") || r.includes("aba verified") || r.includes("aba")) {
    out.push({ label: "ABA verified", tone: "go" });
  }
  if (r.includes("pediatric")) {
    out.push({ label: "Pediatric capable", tone: "info" });
  }
  if (r.includes("hems")) {
    out.push({ label: "Helipad on-site", tone: "info" });
  }
  const accepting =
    c.capacityAvailable === "available" ||
    (typeof c.bedsAvailable === "number" && c.bedsSufficient !== false);
  if (accepting) out.push({ label: "Accepting transfers", tone: "go" });
  return out;
}

// US states + DC. Used for the address-mode state dropdown. Values are
// 2-letter USPS codes so downstream geocoding (address-to-coords API)
// and audit logs stay unchanged — this is purely a UX upgrade from a
// cramped 2-character text input to a proper <select>.
const US_STATES: Array<[string, string]> = [
  ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"],
  ["CA", "California"], ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"],
  ["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"], ["HI", "Hawaii"],
  ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"],
  ["KS", "Kansas"], ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"],
  ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"],
  ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"],
  ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"],
  ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"],
  ["OK", "Oklahoma"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"],
  ["SC", "South Carolina"], ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"],
  ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"],
  ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"],
];

export function IntakeForm({ cacheScope }: { cacheScope?: string }) {
  const [mode, setMode] = useState<LocationMode>("zip");
  const [zip, setZip] = useState("");
  const [splitZipChoice, setSplitZipChoice] = useState<SplitZipOption | null>(null);
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("");

  // Resolved patient coords drive both the minimap preview and the preferred
  // submit payload (server short-circuits {lat,lng} without re-geocoding).
  // ZIP tab populates this client-side from the 33k-centroid bundle as the
  // user types; Address tab fills it on "Get location" click.
  const [resolvedLoc, setResolvedLoc] = useState<ResolvedLoc | null>(null);
  const [addrBusy, setAddrBusy] = useState(false);
  const [addrError, setAddrError] = useState<string | null>(null);

  // Detect ZIPs that straddle water (e.g. 49950 — Copper Harbor mainland +
  // Isle Royale). Centroid geocoding collapses them to one point; without
  // disambiguation an island patient would get a drivable ground route.
  const splitZip = useMemo(() => {
    if (mode !== "zip" || zip.length !== 5) return null;
    return splitZipEntry(zip);
  }, [mode, zip]);
  useEffect(() => {
    if (postHydrateGraceRef.current) return;
    setSplitZipChoice(null);
  }, [zip, mode]);

  // Auto-resolve the ZIP centroid locally as the user types — no network.
  // Split-ZIP choice overrides the centroid (island vs mainland, etc).
  useEffect(() => {
    if (mode !== "zip") return;
    if (splitZip) {
      if (splitZipChoice) {
        setResolvedLoc({ lat: splitZipChoice.lat, lng: splitZipChoice.lng, source: "split_zip" });
      } else {
        setResolvedLoc(null);
      }
      return;
    }
    if (zip.length === 5) {
      const hit = resolveZip(zip);
      if (hit) {
        setResolvedLoc({ lat: hit.lat, lng: hit.lng, source: hit.source });
        return;
      }
    }
    setResolvedLoc(null);
  }, [mode, zip, splitZip, splitZipChoice]);

  // Address-tab: any edit invalidates the previously resolved pin (forces
  // a fresh "Get location" click before submit). Also clears on tab switch
  // *into* address mode so the previous ZIP-tab pin doesn't leak across.
  useEffect(() => {
    if (mode !== "address") return;
    if (postHydrateGraceRef.current) return;
    setResolvedLoc(null);
    setAddrError(null);
  }, [mode, street, city, stateCode]);

  const [patientCount, setPatientCount] = useState("1");
  const [age, setAge] = useState("");
  const [tbsa, setTbsa] = useState("");
  // Additional-patient clinical profiles — one entry per patient *beyond*
  // patient 1. When patientCount = 3 this array has length 2. Each entry
  // holds the raw string input values so the <input type="number"> can be
  // emptied / retyped freely (storing as Number would collapse "" → 0,
  // which blocks backspace and produces leading-zero artifacts like 040).
  // Comorbidities are cohort-wide by design and intentionally absent here.
  type AdditionalPatient = {
    age: string;
    tbsa: string;
    mechanism: (typeof MECHANISMS)[number];
    inhalation: boolean;
    comorbidities: string[];
  };
  const [additionalPatients, setAdditionalPatients] = useState<AdditionalPatient[]>([]);
  type Mechanism = (typeof MECHANISMS)[number];
  const [mechanism, setMechanism] = useState<Mechanism>("flame");
  // Ordered list (selection order) of extra mechanisms. Never contains
  // `mechanism` itself; promoting one of these to primary swaps the two.
  const [additionalMechanisms, setAdditionalMechanisms] = useState<Mechanism[]>([]);
  const [inhalation, setInhalation] = useState(false);
  const [comorbidities, setComorbidities] = useState<Set<string>>(new Set());
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [weightKg, setWeightKg] = useState("");
  const [burnDepth, setBurnDepth] = useState<BurnDepth>("unknown");
  const [burnRegions, setBurnRegions] = useState<BurnRegion[]>([]);
  const [electricalVoltage, setElectricalVoltage] = useState<ElectricalVoltage>("none");
  const [inhalationSigns, setInhalationSigns] = useState<InhalationSign[]>([]);
  const [poorlyControlledPain, setPoorlyControlledPain] = useState(false);
  const [concomitantTrauma, setConcomitantTrauma] = useState(false);
  const [traumaDominant, setTraumaDominant] = useState(false);
  const [transferOriginType, setTransferOriginType] = useState<TransferOriginType>("scene");
  const [chemicalAgent, setChemicalAgent] = useState("");
  const [notes, setNotes] = useState("");

  // Keep the inhalation chip and the inhalationInjury boolean bidirectionally
  // synced — whichever one the physician touches, the other follows, so a
  // case with inhalation = true shows it in *both* surfaces downstream
  // (briefings, admin, PDFs).
  const inhalationInMechanisms =
    mechanism === "inhalation" || additionalMechanisms.includes("inhalation");
  useEffect(() => {
    if (inhalationInMechanisms && !inhalation) setInhalation(true);
  }, [inhalationInMechanisms, inhalation]);

  // Sync additionalPatients array to patientCount. Growing the count appends
  // blank entries (user must fill them in); shrinking drops trailing entries.
  // Not doing this in a useMemo/derived because the state is user-editable.
  useEffect(() => {
    const desired = Math.max(0, (Math.max(1, Number(patientCount) || 1)) - 1);
    setAdditionalPatients((prev) => {
      if (prev.length === desired) return prev;
      if (prev.length > desired) return prev.slice(0, desired);
      const pad: AdditionalPatient[] = Array.from({ length: desired - prev.length }, () => ({
        age: "",
        tbsa: "",
        mechanism: "flame",
        inhalation: false,
        comorbidities: [],
      }));
      return [...prev, ...pad];
    });
  }, [patientCount]);

  function updateAdditionalPatient(i: number, patch: Partial<AdditionalPatient>) {
    setAdditionalPatients((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }

  function toggleMechanism(v: Mechanism) {
    if (v === mechanism) {
      // Clicking the primary clears it; if there are additional mechanisms,
      // promote the oldest (first in selection order) to primary so the case
      // always has a headline mechanism. If not, fall back to "other".
      const [promoted, ...rest] = additionalMechanisms;
      if (promoted) {
        setMechanism(promoted);
        setAdditionalMechanisms(rest);
      } else {
        setMechanism("other");
      }
      if (v === "inhalation") setInhalation(false);
      return;
    }
    setAdditionalMechanisms((prev) => {
      if (prev.includes(v)) {
        const next = prev.filter((m) => m !== v);
        if (v === "inhalation" && mechanism !== "inhalation") setInhalation(false);
        return next;
      }
      if (v === "inhalation") setInhalation(true);
      return [...prev, v];
    });
  }

  function promoteMechanism(v: Mechanism) {
    if (v === mechanism) return;
    if (!additionalMechanisms.includes(v)) return;
    const demoted = mechanism;
    setMechanism(v);
    setAdditionalMechanisms((prev) => {
      const without = prev.filter((m) => m !== v);
      return [demoted, ...without];
    });
  }

  // When the physician toggles the inhalation checkbox directly, mirror the
  // change into the mechanism list. Setting it on adds "inhalation" as an
  // additional mechanism (if not already the primary); clearing it removes
  // the chip from wherever it currently lives.
  function setInhalationSynced(next: boolean) {
    setInhalation(next);
    if (next) {
      if (mechanism !== "inhalation" && !additionalMechanisms.includes("inhalation")) {
        setAdditionalMechanisms((prev) => [...prev, "inhalation"]);
      }
    } else {
      if (mechanism === "inhalation") {
        const [promoted, ...rest] = additionalMechanisms;
        if (promoted) {
          setMechanism(promoted);
          setAdditionalMechanisms(rest);
        } else {
          setMechanism("other");
        }
      } else if (additionalMechanisms.includes("inhalation")) {
        setAdditionalMechanisms((prev) => prev.filter((m) => m !== "inhalation"));
      }
    }
  }

  function toggleComorb(v: string) {
    setComorbidities((prev) => {
      const next = new Set(prev);
      if (next.has(v)) next.delete(v); else next.add(v);
      return next;
    });
  }

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RoutingRecommendation | null>(null);
  const [triage, setTriage] = useState<ClinicalTriageBundle | null>(null);
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageError, setTriageError] = useState<string | null>(null);
  const [docs, setDocs] = useState<DocumentsResponse | null>(null);
  const [docsLoading, setDocsLoading] = useState(false);
  // True while re-rendering docs after a physician override (non-#1 pick or
  // mode toggle). Drives distinct copy in BriefingPanel so the physician
  // sees "Regenerating…" instead of the initial "Generating…".
  const [docsRegenerating, setDocsRegenerating] = useState(false);
  const pollStopRef = useRef<{ stop: boolean } | null>(null);
  const [caseSnapshot, setCaseSnapshot] = useState<CaseSnapshot | null>(null);
  const [mnModalFor, setMnModalFor] = useState<RankedCandidate | null>(null);
  // Physician plan-confirmation / transfer state. Additive: only drives the
  // new footer in <Results>; does not alter the existing ranker/poll/docs
  // flow above. When confirmedHospitalId is set the matching candidate is
  // highlighted and the "Mark transferred" button appears.
  const [confirmedHospitalId, setConfirmedHospitalId] = useState<string | null>(null);
  const [confirmedTransportMode, setConfirmedTransportMode] = useState<"ground" | "air" | null>(null);
  const [transferred, setTransferred] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [callDeliveryMode, setCallDeliveryMode] = useState<CallDeliveryMode>("simulate_web");
  const [judgePhone, setJudgePhone] = useState("");
  const [activeCallModal, setActiveCallModal] = useState<{
    callType: HospitalCallType;
    hospital: RankedCandidate;
  } | null>(null);
  const [prenotifByHospitalId, setPrenotifByHospitalId] = useState<
    Record<string, PrenotifCompletePayload>
  >({});
  const bgCallPollsRef = useRef<Map<string, number>>(new Map());

  const stopBgCallPoll = useCallback((retellCallId: string) => {
    const timer = bgCallPollsRef.current.get(retellCallId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      bgCallPollsRef.current.delete(retellCallId);
    }
  }, []);

  const clearAllBgCallPolls = useCallback(() => {
    for (const timer of bgCallPollsRef.current.values()) {
      window.clearTimeout(timer);
    }
    bgCallPollsRef.current.clear();
  }, []);

  useEffect(() => () => clearAllBgCallPolls(), [clearAllBgCallPolls]);

  useEffect(() => {
    const syncCallSettings = () => {
      const savedPhone = loadJudgePhone();
      setJudgePhone(savedPhone);
      setCallDeliveryMode(savedPhone.trim() ? "dial_phone" : loadCallDeliveryMode());
    };
    syncCallSettings();
    return subscribeCallSettings(syncCallSettings);
  }, []);

  // Persistence — hydrate cached intake state on first mount so a page
  // refresh (or a forced re-login that kicks the user back to /intake)
  // doesn't clobber an in-progress case. The ref gates the *write* effect
  // below: until we've finished restoring, we must not overwrite cache
  // with the default empty state. See intakeCache.ts for the schema.
  const hydratedRef = useRef(false);
  // Short window after hydration during which the input-driven "reset"
  // effects (clear splitZipChoice, clear resolvedLoc in address mode)
  // no-op. Those effects were designed around user typing, not state
  // restoration — without this gate they'd immediately wipe the
  // hydrated pin + split-zip selection on the render following mount.
  const postHydrateGraceRef = useRef(false);
  const [cacheSavedAt, setCacheSavedAt] = useState<string | null>(null);

  useEffect(() => {
    if (hydratedRef.current) return;
    if (typeof window !== "undefined") {
      const presetParam = new URLSearchParams(window.location.search).get("preset");
      if (presetParam) {
        const match = DEMO_PRESETS.find((p) => p.id === presetParam);
        if (match) {
          setActivePresetId(match.id);
          setMode("zip");
          setZip(match.zip);
          setSplitZipChoice(null);
          setPatientCount("1");
          setAge(match.age);
          setWeightKg(match.weightKg);
          setTbsa(match.tbsa);
          setMechanism(match.mechanism);
          setAdditionalMechanisms(match.additionalMechanisms);
          setInhalation(match.inhalation);
          setComorbidities(new Set(match.comorbidities));
          setBurnDepth(match.burnDepth);
          setBurnRegions(match.burnRegions);
          setElectricalVoltage(match.electricalVoltage);
          setInhalationSigns(match.inhalationSigns);
          setPoorlyControlledPain(match.poorlyControlledPain);
          setConcomitantTrauma(match.concomitantTrauma);
          setTraumaDominant(match.traumaDominant);
          setTransferOriginType(match.transferOriginType);
          setChemicalAgent(match.chemicalAgent);
          setNotes(match.notes);
          postHydrateGraceRef.current = true;
          Promise.resolve().then(() => {
            hydratedRef.current = true;
          });
          const t = setTimeout(() => {
            postHydrateGraceRef.current = false;
          }, 250);
          return () => clearTimeout(t);
        }
      }
    }
    const cached = loadIntakeCache(cacheScope);
    if (!cached) {
      hydratedRef.current = true;
      return;
    }
    const f = cached.form;
    if (f.mode === "zip" || f.mode === "address") setMode(f.mode);
    if (typeof f.zip === "string") setZip(f.zip);
    if (f.splitZipChoice) setSplitZipChoice(f.splitZipChoice as SplitZipOption);
    if (typeof f.street === "string") setStreet(f.street);
    if (typeof f.city === "string") setCity(f.city);
    if (typeof f.stateCode === "string") setStateCode(f.stateCode);
    if (f.resolvedLoc) setResolvedLoc(f.resolvedLoc);
    if (typeof f.patientCount === "string") setPatientCount(f.patientCount);
    if (typeof f.age === "string") setAge(f.age);
    if (typeof f.tbsa === "string") setTbsa(f.tbsa);
    if (Array.isArray(f.additionalPatients)) {
      setAdditionalPatients(
        f.additionalPatients.map((p) => ({
          age: p.age ?? "",
          tbsa: p.tbsa ?? "",
          mechanism: (MECHANISMS as readonly string[]).includes(p.mechanism)
            ? (p.mechanism as (typeof MECHANISMS)[number])
            : "flame",
          inhalation: Boolean(p.inhalation),
          comorbidities: Array.isArray(p.comorbidities) ? p.comorbidities : [],
        })),
      );
    }
    if (f.mechanism && (MECHANISMS as readonly string[]).includes(f.mechanism)) {
      setMechanism(f.mechanism as Mechanism);
    }
    if (Array.isArray(f.additionalMechanisms)) {
      setAdditionalMechanisms(
        f.additionalMechanisms.filter((m): m is Mechanism =>
          (MECHANISMS as readonly string[]).includes(m),
        ),
      );
    }
    if (typeof f.inhalation === "boolean") setInhalation(f.inhalation);
    if (Array.isArray(f.comorbidities)) setComorbidities(new Set(f.comorbidities));
    if (typeof f.weightKg === "string") setWeightKg(f.weightKg);
    if (typeof f.burnDepth === "string") setBurnDepth(f.burnDepth as BurnDepth);
    if (Array.isArray(f.burnRegions)) setBurnRegions(f.burnRegions as BurnRegion[]);
    if (typeof f.electricalVoltage === "string") setElectricalVoltage(f.electricalVoltage as ElectricalVoltage);
    if (Array.isArray(f.inhalationSigns)) setInhalationSigns(f.inhalationSigns as InhalationSign[]);
    if (typeof f.poorlyControlledPain === "boolean") setPoorlyControlledPain(f.poorlyControlledPain);
    if (typeof f.concomitantTrauma === "boolean") setConcomitantTrauma(f.concomitantTrauma);
    if (typeof f.traumaDominant === "boolean") setTraumaDominant(f.traumaDominant);
    if (typeof f.transferOriginType === "string") setTransferOriginType(f.transferOriginType as TransferOriginType);
    if (typeof f.chemicalAgent === "string") setChemicalAgent(f.chemicalAgent);
    if (typeof f.notes === "string") setNotes(f.notes);
    if (cached.result) setResult(cached.result as RoutingRecommendation);
    if (cached.triage) setTriage(cached.triage as ClinicalTriageBundle);
    if (cached.caseSnapshot) setCaseSnapshot(cached.caseSnapshot as CaseSnapshot);
    if (cached.docs) setDocs(cached.docs as DocumentsResponse);
    if (typeof cached.confirmedHospitalId === "string") {
      setConfirmedHospitalId(cached.confirmedHospitalId);
    }
    if (cached.confirmedTransportMode === "ground" || cached.confirmedTransportMode === "air") {
      setConfirmedTransportMode(cached.confirmedTransportMode);
    }
    if (typeof cached.transferred === "boolean") setTransferred(cached.transferred);
    setCacheSavedAt(cached.savedAt);
    // Mark hydrated on the next tick so React commits the state setters
    // before the write-effect fires and re-serializes them back out.
    // The grace window covers the two or three dependent-effect passes
    // triggered by the batch of setState calls above.
    postHydrateGraceRef.current = true;
    Promise.resolve().then(() => {
      hydratedRef.current = true;
    });
    const graceTimer = setTimeout(() => {
      postHydrateGraceRef.current = false;
    }, 250);
    return () => clearTimeout(graceTimer);
  }, [cacheScope]);

  // Write-through — any change to tracked state after hydration is
  // flushed to localStorage on the next microtask. JSON.stringify is
  // cheap at this payload size and a crash between keystrokes would
  // lose at most one field, so no debounce is needed.
  useEffect(() => {
    if (!hydratedRef.current) return;
    const savedAt = new Date().toISOString();
    saveIntakeCache({
      form: {
        mode,
        zip,
        splitZipChoice,
        street,
        city,
        stateCode,
        resolvedLoc,
        patientCount,
        age,
        tbsa,
        additionalPatients,
        mechanism,
        additionalMechanisms,
        inhalation,
        comorbidities: Array.from(comorbidities),
        weightKg,
        burnDepth,
        burnRegions,
        electricalVoltage,
        inhalationSigns,
        poorlyControlledPain,
        concomitantTrauma,
        traumaDominant,
        transferOriginType,
        chemicalAgent,
        notes,
      },
      result,
      triage,
      caseSnapshot,
      docs,
      confirmedHospitalId,
      confirmedTransportMode,
      transferred,
    }, cacheScope);
    setCacheSavedAt(savedAt);
  }, [
    cacheScope,
    mode,
    zip,
    splitZipChoice,
    street,
    city,
    stateCode,
    resolvedLoc,
    patientCount,
    age,
    tbsa,
    additionalPatients,
    mechanism,
    additionalMechanisms,
    inhalation,
    comorbidities,
    weightKg,
    burnDepth,
    burnRegions,
    electricalVoltage,
    inhalationSigns,
    poorlyControlledPain,
    concomitantTrauma,
    traumaDominant,
    transferOriginType,
    chemicalAgent,
    notes,
    result,
    triage,
    caseSnapshot,
    docs,
    confirmedHospitalId,
    confirmedTransportMode,
    transferred,
  ]);

  // "New patient" — wipe the entire intake state (form fields, cached
  // result, confirmation + transfer flags, docs) and purge localStorage
  // so a physician taking a second patient starts fully clean without
  // any residual selections from the previous case. Called from the
  // Results header and the sticky mobile CTA area.
  const resetAll = useCallback(() => {
    if (pollStopRef.current) pollStopRef.current.stop = true;
    pollStopRef.current = null;
    setMode("zip");
    setZip("");
    setSplitZipChoice(null);
    setStreet("");
    setCity("");
    setStateCode("");
    setResolvedLoc(null);
    setAddrBusy(false);
    setAddrError(null);
    setPatientCount("1");
    setAge("");
    setTbsa("");
    setAdditionalPatients([]);
    setMechanism("flame");
    setAdditionalMechanisms([]);
    setInhalation(false);
    setComorbidities(new Set());
    setActivePresetId(null);
    setWeightKg("");
    setBurnDepth("unknown");
    setBurnRegions([]);
    setElectricalVoltage("none");
    setInhalationSigns([]);
    setPoorlyControlledPain(false);
    setConcomitantTrauma(false);
    setTraumaDominant(false);
    setTransferOriginType("scene");
    setChemicalAgent("");
    setNotes("");
    setResult(null);
    setTriage(null);
    setTriageLoading(false);
    setTriageError(null);
    setDocs(null);
    setDocsLoading(false);
    setDocsRegenerating(false);
    setCaseSnapshot(null);
    setMnModalFor(null);
    setConfirmedHospitalId(null);
    setConfirmedTransportMode(null);
    setTransferred(false);
    setConfirmError(null);
    setError(null);
    setGeoError(null);
    setActiveCallModal(null);
    setPrenotifByHospitalId({});
    clearAllBgCallPolls();
    setCacheSavedAt(null);
    clearIntakeCache(cacheScope);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [cacheScope, clearAllBgCallPolls]);

  function patientLocationPayload() {
    // Prefer client-resolved coords — server short-circuits {lat,lng} without
    // re-geocoding, saving a Census/Nominatim hop on the hot path.
    if (resolvedLoc) {
      return { lat: resolvedLoc.lat, lng: resolvedLoc.lng };
    }
    if (mode === "zip") {
      // Split-ZIP disambiguation: submit the chosen option's coords directly
      // so the server never sees an ambiguous {zip}.
      if (splitZip && splitZipChoice) {
        return { lat: splitZipChoice.lat, lng: splitZipChoice.lng };
      }
      return { zip };
    }
    // Address tab without a resolved pin: fall back to raw fields; server
    // resolveLocation will do Census OneLine → Nominatim.
    if (street) {
      return { address: [street, city, stateCode].filter(Boolean).join(", ") };
    }
    if (city && stateCode) {
      return { city, state: stateCode.toUpperCase() };
    }
    return { address: "" };
  }

  const handleCapacityUpdate = useCallback((update: SimulatedCapacityUpdatePayload) => {
    const targetName = update.hospitalName.trim().toLowerCase();
    setResult((prev) => {
      if (!prev) return prev;
      const pcount = prev.patientCount ?? 1;
      const nextCandidates = prev.candidates.map((c) => {
        if (
          c.hospitalId !== update.hospitalId &&
          c.name.trim().toLowerCase() !== targetName
        ) {
          return c;
        }
        const sufficient = update.bedsAvailable >= pcount;
        return {
          ...c,
          capacityAvailable: update.available,
          capacityConfidence: update.confidence,
          bedsAvailable: update.bedsAvailable,
          bedsSufficient: sufficient,
          capacitySource: "retell",
          capacityObservedAt: update.observedAt,
          capacityCallState: "resolved" as const,
          callToConfirm: false,
          capacityEtaMinutes: update.etaMinutes ?? c.capacityEtaMinutes ?? null,
          capacityUnitNote: update.unitNote || c.capacityUnitNote || null,
          capacityCoordinator: update.coordinatorName || c.capacityCoordinator || null,
          ...(update.transcriptTurns && update.transcriptTurns.length > 0
            ? {
                capacityTranscript: update.transcriptTurns.map((t) => ({
                  speaker: t.speaker,
                  speakerLabel: t.speakerLabel,
                  text: t.text,
                })),
              }
            : {}),
        };
      });
      const top3Beds = nextCandidates
        .slice(0, 3)
        .reduce((sum, c) => sum + (c.bedsAvailable ?? 0), 0);
      const cohortFitsTop1 = nextCandidates[0]?.bedsSufficient === true;
      return {
        ...prev,
        candidates: nextCandidates,
        ...(prev.cohortSummary
          ? {
              cohortSummary: {
                ...prev.cohortSummary,
                cohortFitsTop1,
                top3CombinedBeds: top3Beds,
              },
            }
          : {}),
      };
    });
  }, []);

  const startBgLiveCallPoll = useCallback(
    (info: {
      retellCallId: string;
      hospitalId: string;
      hospitalName: string;
      callType: HospitalCallType;
    }) => {
      stopBgCallPoll(info.retellCallId);
      if (info.callType === "capacity" || info.callType === "transfer_center") {
        setResult((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            candidates: prev.candidates.map((c) =>
              c.hospitalId === info.hospitalId
                ? { ...c, capacityCallState: "calling" as const }
                : c,
            ),
          };
        });
      }

      const deadline = Date.now() + 180_000;
      const tick = async () => {
        if (Date.now() > deadline) {
          bgCallPollsRef.current.delete(info.retellCallId);
          return;
        }
        try {
          const url = new URL("/api/voice/call-status", window.location.origin);
          url.searchParams.set("callId", info.retellCallId);
          url.searchParams.set("hospitalId", info.hospitalId);
          url.searchParams.set("hospitalName", info.hospitalName);
          url.searchParams.set("callType", info.callType);
          url.searchParams.set("_t", String(Date.now()));
          const res = await fetch(url.toString(), { cache: "no-store" });
          if (res.ok) {
            const json = (await res.json()) as {
              status: "in_progress" | "analyzing" | "completed";
              capacityUpdate?: SimulatedCapacityUpdatePayload;
              prenotifOutcome?: string;
              transcriptTurns?: SimulatedCallTurnPayload[];
            };
            if (json.status === "completed") {
              if (json.capacityUpdate) {
                handleCapacityUpdate({
                  ...json.capacityUpdate,
                  transcriptTurns: json.transcriptTurns,
                });
              }
              if (json.prenotifOutcome) {
                setPrenotifByHospitalId((prev) => ({
                  ...prev,
                  [info.hospitalId]: {
                    retellCallId: info.retellCallId,
                    sentAt: new Date().toISOString(),
                    destinationKind: "judge_phone",
                    outcome: json.prenotifOutcome,
                    turns: json.transcriptTurns,
                  },
                }));
              }
              bgCallPollsRef.current.delete(info.retellCallId);
              return;
            }
          }
        } catch {
          /* continue background polling */
        }
        const nextTimer = window.setTimeout(() => void tick(), 3000);
        bgCallPollsRef.current.set(info.retellCallId, nextTimer);
      };

      const firstTimer = window.setTimeout(() => void tick(), 3000);
      bgCallPollsRef.current.set(info.retellCallId, firstTimer);
    },
    [handleCapacityUpdate, stopBgCallPoll],
  );

  // Polls /capacity every 4s, up to 90s, merging fresh signals into the
  // candidates. Stops early when every awaiting hospital is resolved or
  // the stopHandle is tripped (e.g. user submits a new case).
  const pollCapacity = useCallback((apiBase: string, hospitalIds: string[], stopHandle: { stop: boolean }) => {
    const started = Date.now();
    const DEADLINE_MS = 90_000;
    const INTERVAL_MS = 4_000;
    const capacityEndpoint = apiBase ? `${apiBase}/capacity` : "/api/capacity";
    const tick = async () => {
      if (stopHandle.stop) return;
      if (Date.now() - started > DEADLINE_MS) return;
      try {
        const res = await fetch(`${capacityEndpoint}?hospitalIds=${encodeURIComponent(hospitalIds.join(","))}`, {
          cache: "no-store",
        });
        const json = (await res.json()) as {
          signals?: Array<{
            hospital_id: string;
            available?: string;
            source?: string;
            beds_available?: number | null;
            confidence?: number;
            observed_at?: string;
            eta_minutes?: number | null;
            unit_note?: string | null;
            coordinator?: string | null;
            transcript_turns?: CapacityTranscriptTurn[];
          }>;
        };
        if (stopHandle.stop) return;
        const byHid = new Map((json.signals ?? []).map((s) => [s.hospital_id, s]));
        setResult((prev) => {
          if (!prev) return prev;
          let anyCalling = false;
          const pcount = prev.patientCount ?? 1;
          const next = prev.candidates.map((c) => {
            const s = byHid.get(c.hospitalId);
            if (!s || !s.available) {
              if (c.capacityCallState === "calling") anyCalling = true;
              return c;
            }
            // Fresh signal landed. Update the badge fields and recompute
            // bedsSufficient — /rank initially returned null here because
            // the hospital had no cache hit; now that we know the bed count
            // we can say whether the cohort fits.
            const newBeds = s.beds_available ?? c.bedsAvailable ?? null;
            const newSufficient = typeof newBeds === "number" ? newBeds >= pcount : c.bedsSufficient;
            return {
              ...c,
              capacityAvailable: s.available,
              capacityConfidence: s.confidence ?? c.capacityConfidence,
              bedsAvailable: newBeds,
              bedsSufficient: newSufficient,
              capacitySource: s.source ?? c.capacitySource,
              capacityObservedAt: s.observed_at ?? c.capacityObservedAt,
              capacityEtaMinutes: s.eta_minutes ?? c.capacityEtaMinutes ?? null,
              capacityUnitNote: s.unit_note ?? c.capacityUnitNote ?? null,
              capacityCoordinator: s.coordinator ?? c.capacityCoordinator ?? null,
              capacityTranscript:
                s.transcript_turns && s.transcript_turns.length > 0
                  ? s.transcript_turns
                  : c.capacityTranscript,
              capacityCallState: "resolved" as const,
              callToConfirm: false,
            };
          });
          // Stop polling if everyone has resolved.
          if (!anyCalling) stopHandle.stop = true;
          return { ...prev, candidates: next };
        });
      } catch {
        /* transient network issue — try again next tick */
      }
      if (!stopHandle.stop) setTimeout(tick, INTERVAL_MS);
    };
    setTimeout(tick, INTERVAL_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (pollStopRef.current) pollStopRef.current.stop = true;
    };
  }, []);

  const locationSummary = useMemo(() => {
    if (mode === "zip") return zip || "—";
    if (resolvedLoc && mode === "address") return "pinned";
    const parts = [street, city, stateCode.toUpperCase()].filter(Boolean);
    return parts.length ? parts.join(", ") : "—";
  }, [mode, zip, resolvedLoc, street, city, stateCode]);

  const hasLocation =
    mode === "zip"
      ? Boolean(zip && (!splitZip || splitZipChoice))
      : Boolean(resolvedLoc || (city && stateCode) || street);

  const canSubmit = Boolean(hasLocation && age && tbsa && !loading);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setTriage(null);
    setTriageLoading(false);
    setTriageError(null);
    setDocs(null);
    setDocsLoading(false);
    setDocsRegenerating(false);
    setMnModalFor(null);
    setLoading(true);
    setConfirmedHospitalId(null);
    setConfirmedTransportMode(null);
    setTransferred(false);
    setConfirmError(null);
    const pcount = Math.max(1, Number(patientCount) || 1);
    const parsedWeight = Number(weightKg);
    const hasValidWeight = weightKg.trim() !== "" && Number.isFinite(parsedWeight) && parsedWeight > 0;
    const templateProfile = {
      ageYears: Number(age),
      ...(hasValidWeight ? { weightKg: parsedWeight } : {}),
      tbsaPercent: Number(tbsa),
      mechanism,
      additionalMechanisms,
      inhalationInjury: inhalation || inhalationInMechanisms,
      comorbidities: Array.from(comorbidities),
    };
    const patients = pcount > 1
      ? [
        templateProfile,
        ...additionalPatients.slice(0, pcount - 1).map((p) => ({
          ageYears: Number(p.age) || 0,
          tbsaPercent: Number(p.tbsa) || 0,
          mechanism: p.mechanism,
          additionalMechanisms: [] as Mechanism[],
          inhalationInjury: p.inhalation,
          comorbidities: p.comorbidities,
        })),
      ]
      : undefined;
    const body: Record<string, unknown> = {
      patientLocation: patientLocationPayload(),
      ageYears: Number(age),
      ...(hasValidWeight ? { weightKg: parsedWeight } : {}),
      tbsaPercent: Number(tbsa),
      mechanism,
      additionalMechanisms,
      inhalationInjury: inhalation || inhalationInMechanisms,
      comorbidities: Array.from(comorbidities),
      burnDepth,
      burnRegions,
      electricalVoltage,
      inhalationSigns,
      poorlyControlledPain,
      concomitantTrauma,
      traumaDominant: concomitantTrauma ? traumaDominant : false,
      transferOriginType,
      ...(chemicalAgent.trim() ? { chemicalAgent: chemicalAgent.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      patientCount: pcount,
    };
    if (patients) body.patients = patients;
    setCaseSnapshot({
      ageYears: templateProfile.ageYears,
      weightKg: templateProfile.weightKg,
      tbsaPercent: templateProfile.tbsaPercent,
      mechanism: templateProfile.mechanism,
      additionalMechanisms: templateProfile.additionalMechanisms,
      inhalationInjury: templateProfile.inhalationInjury,
      comorbidities: templateProfile.comorbidities,
      burnDepth,
      burnRegions,
      electricalVoltage,
      inhalationSigns,
      poorlyControlledPain,
      concomitantTrauma,
      traumaDominant: concomitantTrauma ? traumaDominant : false,
      transferOriginType,
      chemicalAgent: chemicalAgent.trim() || undefined,
      notes: notes.trim() || undefined,
      patientLocation: body.patientLocation as Record<string, unknown>,
      patientCount: pcount,
      patients,
    });
    const apiBase = process.env.NEXT_PUBLIC_TRIAGGENT_API
      ? process.env.NEXT_PUBLIC_TRIAGGENT_API.replace(/\/$/, "")
      : "";
    const rankEndpoint = apiBase ? `${apiBase}/rank` : "/api/rank";
    const headers: Record<string, string> = { "content-type": "application/json" };
    try {
      const res = await fetch(rankEndpoint, { method: "POST", headers, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `HTTP ${res.status}`);
        return;
      }
      const rec = data as RoutingRecommendation;
      // Only mark as "calling" on initial load when the automatic Lambda cascade
      // is active; otherwise leave as "idle" so "Check beds (Call)" is ready.
      rec.candidates = rec.candidates.map((c) => ({
        ...c,
        capacityCallState: c.callToConfirm ? (apiBase ? "calling" : "idle") : "resolved",
      }));
      setResult(rec);
      setTimeout(() => document.getElementById("burnroute-results")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);

      // Run 4-stage Verified Clinical RAG + AST Fluid Math + Focus Graph
      setTriageLoading(true);
      setTriageError(null);
      fetch("/api/triage", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          caseId: rec.caseId,
          caseInput: body,
          candidates: rec.candidates,
        }),
      })
        .then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
          setTriage(d as ClinicalTriageBundle);
        })
        .catch((err) => {
          setTriageError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => setTriageLoading(false));

      // Case 2 live-call flow: for any hospital without a fresh cached
      // signal, kick off the Retell cascade + poll /capacity until the
      // webhook lands a new row.
      const callIds = rec.candidates.filter((c) => c.callToConfirm).map((c) => c.hospitalId);
      if (apiBase && callIds.length > 0) {
        const stopHandle = { stop: false };
        pollStopRef.current = stopHandle;
        const clientEnv = process.env.NEXT_PUBLIC_VERCEL_ENV ?? "development";
        fetch(`${apiBase}/capacity-refresh`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ caseId: rec.caseId, hospitalIds: callIds, clientEnv }),
        }).catch(() => { });
        pollCapacity(apiBase, callIds, stopHandle);
      }

      // Per MD Step 5 + Step 6: auto-fire /render-documents in the background.
      // ElevenLabs briefing auto-plays when ready; React-PDF packet gets a
      // download button. Only run against the full Lambda endpoint (skip in
      // pure local dev where NEXT_PUBLIC_TRIAGGENT_API is unset).
      if (apiBase) {
        setDocsLoading(true);
        fetch(`${apiBase}/render-documents`, {
          method: "POST",
          headers,
          body: JSON.stringify({ ...body, caseId: (data as RoutingRecommendation).caseId, ensureCaseRow: false }),
        })
          .then(async (r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const d = (await r.json()) as DocumentsResponse;
            setDocs(d);
          })
          .catch((err) => {
            setDocs({ caseId: (data as RoutingRecommendation).caseId, voice: { error: String(err) }, pdf: { error: String(err) } });
          })
          .finally(() => setDocsLoading(false));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function confirmPlan(hospitalId: string, transportMode: "ground" | "air") {
    if (!result) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      const res = await fetch(`/api/cases/${result.caseId}/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ selectedHospitalId: hospitalId, transportMode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setConfirmedHospitalId(hospitalId);
      setConfirmedTransportMode(transportMode);

      // Regenerate voice briefing + transfer packet if the physician
      // overrode the ranker's top pick or flipped transport mode. The
      // initial /render-documents call narrated candidates[0]; the docs
      // in S3 are now stale for the actually-confirmed plan, so we
      // re-invoke with the selection pinned and overwrite in place.
      const top = result.candidates[0];
      const isOverride = Boolean(
        top && (top.hospitalId !== hospitalId || top.transportMode !== transportMode),
      );
      const apiBase = process.env.NEXT_PUBLIC_TRIAGGENT_API
        ? process.env.NEXT_PUBLIC_TRIAGGENT_API.replace(/\/$/, "")
        : "";
      if (isOverride && apiBase && caseSnapshot) {
        setDocsRegenerating(true);
        setDocsLoading(true);
        setDocs(null);
        fetch(`${apiBase}/render-documents`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            caseId: result.caseId,
            patientLocation: caseSnapshot.patientLocation,
            ageYears: caseSnapshot.ageYears,
            tbsaPercent: caseSnapshot.tbsaPercent,
            mechanism: caseSnapshot.mechanism,
            additionalMechanisms: caseSnapshot.additionalMechanisms,
            inhalationInjury: caseSnapshot.inhalationInjury,
            comorbidities: caseSnapshot.comorbidities,
            patientCount: caseSnapshot.patientCount,
            patients: caseSnapshot.patients,
            ensureCaseRow: false,
            selectedHospitalId: hospitalId,
            confirmedTransportMode: transportMode,
          }),
        })
          .then(async (r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const d = (await r.json()) as DocumentsResponse;
            setDocs(d);
          })
          .catch((err) => {
            setDocs({
              caseId: result.caseId,
              voice: { error: String(err) },
              pdf: { error: String(err) },
            });
          })
          .finally(() => {
            setDocsLoading(false);
            setDocsRegenerating(false);
          });
      }
    } catch (err) {
      setConfirmError(err instanceof Error ? err.message : String(err));
    } finally {
      setConfirmBusy(false);
    }
  }

  async function markTransferred() {
    if (!result) return;
    setTransferBusy(true);
    setConfirmError(null);
    try {
      const res = await fetch(`/api/cases/${result.caseId}/transfer`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setTransferred(true);
    } catch (err) {
      setConfirmError(err instanceof Error ? err.message : String(err));
    } finally {
      setTransferBusy(false);
    }
  }

  function useMyLocation() {
    setGeoError(null);
    if (typeof window === "undefined" || !navigator.geolocation) {
      setGeoError("Geolocation is not available in this browser.");
      return;
    }
    if (!window.isSecureContext) {
      setGeoError("Geolocation requires HTTPS.");
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        // Drop the pin immediately from browser coords so the minimap reacts
        // before the Census ZIP lookup round-trips. The ZIP-auto-resolve
        // effect will overwrite with the centroid once setZip fires.
        setMode("zip");
        setResolvedLoc({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          source: "browser_geo",
        });
        try {
          // Proxy through our own API — the Census geocoder doesn't send
          // CORS headers, so calling it directly from the browser fails.
          const r = await fetch(
            `/api/geo/zip-from-coords?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}`,
          );
          if (!r.ok) throw new Error(`ZIP lookup HTTP ${r.status}`);
          const j = (await r.json()) as { zip?: string | null };
          if (j.zip) {
            setZip(j.zip);
            return;
          }
          setGeoError("No US ZIP found at your location — enter manually.");
        } catch (err) {
          setGeoError(`Lookup failed: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
          setGeoBusy(false);
        }
      },
      (err) => {
        setGeoBusy(false);
        const msg =
          err.code === err.PERMISSION_DENIED ? "Location permission denied."
            : err.code === err.POSITION_UNAVAILABLE ? "Location unavailable."
              : err.code === err.TIMEOUT ? "Location request timed out."
                : err.message || "Could not get location.";
        setGeoError(msg);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60_000 },
    );
  }

  // Address tab — resolve street/city/state to a pin via our server proxy.
  // Server does Census OneLine → Nominatim; we just render the result.
  async function resolveAddressLocation() {
    setAddrError(null);
    const trimmedStreet = street.trim();
    const trimmedCity = city.trim();
    const trimmedState = stateCode.trim().toUpperCase();
    if (!trimmedStreet && !(trimmedCity && trimmedState.length === 2)) {
      setAddrError("Enter a street, or city + 2-letter state.");
      return;
    }
    setAddrBusy(true);
    try {
      const r = await fetch("/api/geo/address-to-coords", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          street: trimmedStreet,
          city: trimmedCity,
          state: trimmedState,
        }),
      });
      const j = (await r.json()) as {
        lat?: number;
        lng?: number;
        source?: string;
        error?: string;
      };
      if (!r.ok || typeof j.lat !== "number" || typeof j.lng !== "number") {
        setAddrError(j.error ?? `Lookup failed (HTTP ${r.status})`);
        return;
      }
      setResolvedLoc({ lat: j.lat, lng: j.lng, source: j.source ?? "server" });
    } catch (err) {
      setAddrError(err instanceof Error ? err.message : String(err));
    } finally {
      setAddrBusy(false);
    }
  }

  const canGetAddressLocation =
    !addrBusy &&
    (street.trim().length > 0 || (city.trim().length > 0 && stateCode.trim().length === 2));

  const applyDemoPreset = useCallback((preset: DemoPreset) => {
    setActivePresetId(preset.id);
    setMode("zip");
    setZip(preset.zip);
    setSplitZipChoice(null);
    setPatientCount("1");
    setAge(preset.age);
    setWeightKg(preset.weightKg);
    setTbsa(preset.tbsa);
    setMechanism(preset.mechanism);
    setAdditionalMechanisms(preset.additionalMechanisms);
    setInhalation(preset.inhalation);
    setComorbidities(new Set(preset.comorbidities));
    setBurnDepth(preset.burnDepth);
    setBurnRegions(preset.burnRegions);
    setElectricalVoltage(preset.electricalVoltage);
    setInhalationSigns(preset.inhalationSigns);
    setPoorlyControlledPain(preset.poorlyControlledPain);
    setConcomitantTrauma(preset.concomitantTrauma);
    setTraumaDominant(preset.traumaDominant);
    setTransferOriginType(preset.transferOriginType);
    setChemicalAgent(preset.chemicalAgent);
    setNotes(preset.notes);
    setResult(null);
    setTriage(null);
    setTriageError(null);
    setError(null);
  }, []);

  const showElectrical =
    mechanism === "electrical" || additionalMechanisms.includes("electrical");
  const showChemical =
    mechanism === "chemical" || additionalMechanisms.includes("chemical");

  return (
    <div className="space-y-5 pb-32 md:pb-0">
      <DemoPresetStrip activePresetId={activePresetId} onSelect={applyDemoPreset} />
      <form
        onSubmit={onSubmit}
        data-tour-run-state={loading ? "running" : error ? "failed" : result && caseSnapshot ? "ready" : "idle"}
      >
        <div className="grid gap-3.5 sm:gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section aria-labelledby="intake-location" className="grid min-w-0 content-start gap-3 rounded-clinical border border-nav-100 border-l-4 border-l-nav-600 bg-nav-50/70 p-3.5 sm:p-5">
            <h2 id="intake-location" className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-nav-900">
              <MapPinIcon aria-hidden className="h-5 w-5 shrink-0" />
              Location
            </h2>
            <SegmentedControl
              options={[
                { v: "zip", label: "By postal code" },
                { v: "address", label: "By address" },
              ]}
              value={mode}
              onChange={(v) => setMode(v as LocationMode)}
            />
            {mode === "zip" ? (
              <div className="grid gap-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{5}"
                    maxLength={5}
                    autoFocus
                    placeholder="ZIP — e.g. 59101"
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                    className="input flex-1"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={useMyLocation}
                    disabled={geoBusy}
                    className="w-full shrink-0 whitespace-nowrap sm:w-auto"
                    leadingIcon={<CrosshairIcon className="h-[14px] w-[14px]" />}
                  >
                    {geoBusy ? "Locating…" : "Use my location"}
                  </Button>
                </div>
                {geoError && <InlineError>{geoError}</InlineError>}
                {splitZip && (
                  <div className="rounded-clinical border border-warn-200 bg-warn-50 p-4">
                    <div className="flex items-center gap-2">
                      <AlertIcon className="h-4 w-4 text-warn-700" />
                      <div className="font-display text-[14px] font-semibold text-warn-800">
                        ZIP {zip} spans water — confirm location
                      </div>
                    </div>
                    <div className="mt-1 text-[12px] text-warn-700">
                      {splitZip.note ?? splitZip.label}
                    </div>
                    <div className="mt-3 grid gap-1.5 md:grid-cols-2">
                      {splitZip.options.map((opt) => {
                        const checked = splitZipChoice?.id === opt.id;
                        return (
                          <label
                            key={opt.id}
                            className={`flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[13px] transition ${checked
                              ? "border-emergency-300 bg-white font-semibold text-ink-900"
                              : "border-warn-100 bg-white/60 text-ink-700 hover:bg-white"
                              }`}
                          >
                            <input
                              type="radio"
                              name="split-zip-choice"
                              checked={checked}
                              onChange={() => setSplitZipChoice(opt)}
                              className="h-4 w-4 accent-emergency-600"
                            />
                            <span>{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid gap-3">
                <input
                  type="text"
                  placeholder="Street address"
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  className="input"
                  autoComplete="street-address"
                />
                <div className="grid grid-cols-5 gap-2">
                  <input
                    type="text"
                    placeholder="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="input col-span-3"
                    autoComplete="address-level2"
                  />
                  <select
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    autoComplete="address-level1"
                    aria-label="State"
                    className="input col-span-2 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 20 20%22 fill=%22%2366788A%22><path fill-rule=%22evenodd%22 d=%22M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 011.08 1.04l-4.25 4.38a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z%22 clip-rule=%22evenodd%22/></svg>')] bg-[length:16px_16px] bg-[right_12px_center] bg-no-repeat pr-9"
                  >
                    <option value="">State</option>
                    {US_STATES.map(([code, name]) => (
                      <option key={code} value={code}>
                        {code} — {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={resolveAddressLocation}
                    disabled={!canGetAddressLocation}
                    className="shrink-0"
                    leadingIcon={<CrosshairIcon className="h-[14px] w-[14px]" />}
                  >
                    {addrBusy ? "Locating…" : "Get location"}
                  </Button>
                </div>
                {addrError && <InlineError>{addrError}</InlineError>}
              </div>
            )}
            {resolvedLoc && (
              <PinnedLocationCard
                patient={resolvedLoc}
                label={pinnedLabel(mode, zip, street, city, stateCode)}
                onChange={() => setResolvedLoc(null)}
              />
            )}
          </section>

          <section aria-labelledby="intake-injury" className="grid min-w-0 content-start gap-4 rounded-clinical border border-ink-200 border-l-4 border-l-ink-500 bg-white p-3.5 sm:p-5">
            <h2 id="intake-injury" className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-ink-900">
              <FlameIcon aria-hidden className="h-5 w-5 shrink-0 text-ink-600" />
              Injury
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Age" hint="years">
                <input
                  type="number"
                  min={0}
                  max={120}
                  required
                  inputMode="numeric"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="input"
                />
              </Field>
              <Field label="TBSA" hint="% · rule of 9s">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  required
                  inputMode="decimal"
                  value={tbsa}
                  onChange={(e) => setTbsa(e.target.value)}
                  className="input"
                />
              </Field>
              <div className="col-span-2 sm:col-span-1">
                <Field label="# of patients" hint="1 = single · 2+ = mass-cas">
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    inputMode="numeric"
                    value={patientCount}
                    onChange={(e) => setPatientCount(e.target.value)}
                    placeholder="1"
                    className="input"
                  />
                </Field>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <div className="text-[13px] font-semibold text-ink-700">Mechanism</div>
                <div className="text-[11px] text-ink-400">
                  tap to toggle · long-press or double-tap to set primary
                </div>
              </div>
              <MechanismGrid
                options={MECHANISMS.map((m) => ({
                  v: m,
                  label: m,
                  Icon: MECHANISM_ICONS[m],
                }))}
                primary={mechanism}
                additional={additionalMechanisms}
                onToggle={toggleMechanism}
                onPromote={promoteMechanism}
              />
              {additionalMechanisms.length > 0 && (
                <div className="mt-2 text-[12px] text-ink-500">
                  Primary:{" "}
                  <span className="font-semibold capitalize text-ink-800">{mechanism}</span>
                  <span className="text-ink-400"> · also: </span>
                  <span className="capitalize text-ink-700">
                    {additionalMechanisms.join(", ")}
                  </span>
                </div>
              )}
            </div>

            <label className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-[14px] transition sm:px-4 ${inhalation ? "border-warn-500 bg-warn-50" : "border-ink-200 bg-canvas-50 hover:bg-white"
              }`}>
              <input
                type="checkbox"
                checked={inhalation}
                onChange={(e) => setInhalationSynced(e.target.checked)}
                className="h-5 w-5 rounded border-ink-300 accent-emergency-600"
              />
              <span className="min-w-0">
                <span className="block font-semibold text-ink-900">Inhalation injury</span>
                <span className="block text-[12px] text-ink-500">Suspected or confirmed</span>
              </span>
            </label>
          </section>

          <ExtendedClinicalFields
            weightKg={weightKg}
            onWeightKgChange={setWeightKg}
            burnDepth={burnDepth}
            onBurnDepthChange={setBurnDepth}
            burnRegions={burnRegions}
            onToggleRegion={(reg) =>
              setBurnRegions((prev) =>
                prev.includes(reg) ? prev.filter((r) => r !== reg) : [...prev, reg],
              )
            }
            electricalVoltage={electricalVoltage}
            onElectricalVoltageChange={setElectricalVoltage}
            inhalationSigns={inhalationSigns}
            onToggleInhalationSign={(sign) =>
              setInhalationSigns((prev) =>
                prev.includes(sign) ? prev.filter((s) => s !== sign) : [...prev, sign],
              )
            }
            poorlyControlledPain={poorlyControlledPain}
            onPoorlyControlledPainChange={setPoorlyControlledPain}
            concomitantTrauma={concomitantTrauma}
            onConcomitantTraumaChange={setConcomitantTrauma}
            traumaDominant={traumaDominant}
            onTraumaDominantChange={setTraumaDominant}
            transferOriginType={transferOriginType}
            onTransferOriginTypeChange={setTransferOriginType}
            chemicalAgent={chemicalAgent}
            onChemicalAgentChange={setChemicalAgent}
            notes={notes}
            onNotesChange={setNotes}
            showElectrical={showElectrical}
            showChemical={showChemical}
          />

          {/* Patient 1 comorbidities — stays grouped with the rest of
              patient 1's clinical fields above, so the additional-patient
              blocks below read as self-contained per-patient units rather
              than sandwiching a trailing cohort-wide section. */}
          <section aria-labelledby="intake-flags" className="grid min-w-0 gap-3 rounded-clinical border border-warn-100 border-l-4 border-l-warn-600 bg-warn-50/60 p-3.5 sm:p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="intake-flags" className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-warn-800">
                <AlertIcon aria-hidden className="h-5 w-5 shrink-0" />
                {Number(patientCount) > 1 ? "Patient 1 · High-risk flags" : "High-risk flags"}
              </h2>
              {comorbidities.size > 0 && <Badge tone="warn" size="sm">{comorbidities.size} selected</Badge>}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {COMORBIDITIES.map((c) => {
                const checked = comorbidities.has(c.value);
                return (
                  <label
                    key={c.value}
                    className={`flex min-h-[48px] cursor-pointer items-center gap-2 rounded-clinical border px-3 py-2 transition ${checked
                      ? "border-warn-500 bg-warn-100 text-warn-800"
                      : "border-ink-200 bg-white text-ink-700 hover:border-warn-500 hover:bg-warn-50"
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleComorb(c.value)}
                      className="h-4 w-4 shrink-0 rounded border-ink-300 accent-emergency-600"
                    />
                    <span
                      className="min-w-0 flex-1 break-words text-[13px] font-medium leading-tight sm:text-[14px]"
                      title={c.label}
                    >
                      {c.label}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          {additionalPatients.length > 0 && (
            <section aria-labelledby="intake-cohort" className="grid gap-3 rounded-clinical border border-ink-200 border-l-4 border-l-ink-500 bg-white p-3.5 sm:p-5 lg:col-span-2">
              <h2 id="intake-cohort" className="font-display text-lg font-semibold tracking-tight text-ink-900">Additional patients</h2>
              {additionalPatients.map((p, i) => (
                <AdditionalPatientBlock
                  key={i}
                  index={i + 1}
                  patient={p}
                  onChange={(patch) => updateAdditionalPatient(i, patch)}
                />
              ))}
            </section>
          )}

          {/* Desktop submit row */}
          <div className="hidden items-center justify-between gap-4 rounded-clinical border border-ink-200 bg-white p-4 md:flex lg:col-span-2">
            <p className="text-[12px] text-ink-600">
              {result
                ? "Showing cached recommendation — edit inputs and re-run, or start a new patient."
                : "No patient identifiers required · Tab to navigate · Enter to submit"}
            </p>
            <div className="flex shrink-0 items-center gap-2">
              {result && (
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  onClick={resetAll}
                >
                  New patient
                </Button>
              )}
              <Button
                type="submit"
                data-tour="run-triage"
                disabled={!canSubmit}
                variant="emergency"
                size="lg"
                trailingIcon={<ArrowRightIcon className="h-5 w-5" />}
              >
                {loading
                  ? "Ranking…"
                  : result
                    ? "Re-run recommendations"
                    : "Run triage recommendation"}
              </Button>
            </div>
          </div>
        </div>

        {/* Mobile sticky CTA */}
        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-300 bg-white/95 px-3 pt-2.5 shadow-card backdrop-blur sm:px-4 md:hidden"
          style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
        >
          <div className="mb-2 flex items-center justify-between text-[11px] text-ink-500">
            <span className="truncate font-medium">
              {locationSummary} · {age || "—"}yo · {tbsa || "—"}% · {mechanism}
              {additionalMechanisms.length > 0 ? ` +${additionalMechanisms.length}` : ""}
              {inhalation ? " · inh" : ""}
            </span>
            {Number(patientCount) > 1 && (
              <Badge tone="warn" size="sm">
                {patientCount} pts
              </Badge>
            )}
          </div>
          <div className={result ? "flex gap-2" : ""}>
            {result && (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={resetAll}
                className="shrink-0"
              >
                New patient
              </Button>
            )}
            <Button
              type="submit"
              data-tour="run-triage"
              variant="emergency"
              size="lg"
              fullWidth
              disabled={!canSubmit}
              trailingIcon={<ArrowRightIcon className="h-5 w-5" />}
            >
              {loading
                ? "Ranking…"
                : result
                  ? "Re-run"
                  : "Run triage recommendation"}
            </Button>
          </div>
        </div>
      </form>

      {error && (
        <Card variant="flush" role="alert" className="border border-stop-100 border-l-4 border-l-stop-600 !bg-stop-50">
          <div className="flex items-start gap-3">
            <AlertIcon className="mt-0.5 h-5 w-5 shrink-0 text-stop-700" />
            <div>
              <div className="font-display text-[15px] font-semibold text-stop-700">
                Ranking failed
              </div>
              <div className="mt-1 text-[13px] text-stop-700">{error}</div>
            </div>
          </div>
        </Card>
      )}

      {result && caseSnapshot && (
        <Results
          result={result}
          triage={triage}
          triageLoading={triageLoading}
          triageError={triageError}
          caseInput={caseSnapshot}
          apiBase={process.env.NEXT_PUBLIC_TRIAGGENT_API ? process.env.NEXT_PUBLIC_TRIAGGENT_API.replace(/\/$/, "") : ""}
          clientEnv={(process.env.NEXT_PUBLIC_VERCEL_ENV ?? "development") as "production" | "preview" | "development"}
          docs={docs}
          docsLoading={docsLoading}
          docsRegenerating={docsRegenerating}
          confirmedHospitalId={confirmedHospitalId}
          confirmedTransportMode={confirmedTransportMode}
          transferred={transferred}
          confirmBusy={confirmBusy}
          transferBusy={transferBusy}
          confirmError={confirmError}
          cachedAt={cacheSavedAt}
          callDeliveryMode={judgePhone.trim() ? "dial_phone" : callDeliveryMode}
          judgePhone={judgePhone}
          prenotifByHospitalId={prenotifByHospitalId}
          onCallSettingsChange={(m, p) => {
            const trimmed = p.trim();
            saveJudgePhone(p);
            if (!trimmed) {
              saveCallDeliveryMode(m);
            }
            setJudgePhone(p);
            setCallDeliveryMode(trimmed ? "dial_phone" : m);
          }}
          onOpenCallModal={(callType, hospital) => setActiveCallModal({ callType, hospital })}
          onPrenotifComplete={(hospitalId, payload) =>
            setPrenotifByHospitalId((prev) => ({ ...prev, [hospitalId]: payload }))
          }
          onConfirm={confirmPlan}
          onTransfer={markTransferred}
          onBeginMnTransfer={(c) => setMnModalFor(c)}
          onReset={resetAll}
        />
      )}

      {activeCallModal && result && caseSnapshot && (
        <HospitalCallModal
          open={Boolean(activeCallModal)}
          onClose={() => setActiveCallModal(null)}
          callType={activeCallModal.callType}
          hospital={{
            id: activeCallModal.hospital.hospitalId,
            name: activeCallModal.hospital.name,
            city: activeCallModal.hospital.city,
            state: activeCallModal.hospital.state,
            transportMinutes: activeCallModal.hospital.transportMinutes,
            transportMode: activeCallModal.hospital.transportMode,
            transferProtocol: activeCallModal.hospital.transferProtocol,
          }}
          caseId={result.caseId}
          caseFields={{
            ageYears: caseSnapshot.ageYears,
            tbsaPercent: caseSnapshot.tbsaPercent,
            mechanism: caseSnapshot.mechanism as Mechanism,
            additionalMechanisms: caseSnapshot.additionalMechanisms as Mechanism[],
            inhalationInjury: caseSnapshot.inhalationInjury,
          }}
          triageBundle={triage}
          patientCount={result.patientCount ?? 1}
          patientSummary={(() => {
            const mechs = [
              caseSnapshot.mechanism,
              ...(caseSnapshot.additionalMechanisms ?? []),
            ]
              .filter(Boolean)
              .map((m) => m.replace(/_/g, " "))
              .join(" + ");
            const parts = [
              `${caseSnapshot.ageYears} year old${caseSnapshot.weightKg ? ` (${caseSnapshot.weightKg}kg)` : ""}`,
              `${caseSnapshot.tbsaPercent}% TBSA ${mechs} burn`,
            ];
            if (caseSnapshot.burnDepth && caseSnapshot.burnDepth !== "unknown") {
              parts.push(`${caseSnapshot.burnDepth.replace(/_/g, " ")} depth`);
            }
            if (caseSnapshot.inhalationInjury) {
              parts.push("inhalation injury suspected");
            }
            if ((result.patientCount ?? 1) > 1) {
              parts.push(`${result.patientCount} patients`);
            }
            if (result.abaCriteria?.met && result.abaCriteria.triggers.length > 0) {
              parts.push(
                `ABA criteria: ${result.abaCriteria.triggers
                  .slice(0, 2)
                  .map((t) => t.replace(/_/g, " "))
                  .join(", ")}`,
              );
            }
            return parts.join(" · ");
          })()}
          initialDeliveryMode={judgePhone.trim() ? "dial_phone" : callDeliveryMode}
          initialJudgePhone={judgePhone}
          onDeliverySettingsChange={(m, p) => {
            const trimmed = p.trim();
            saveJudgePhone(p);
            if (!trimmed) {
              saveCallDeliveryMode(m);
            }
            setJudgePhone(p);
            setCallDeliveryMode(trimmed ? "dial_phone" : m);
          }}
          onCapacityUpdate={handleCapacityUpdate}
          onLiveCallStarted={startBgLiveCallPoll}
          onPrenotifComplete={(payload) =>
            setPrenotifByHospitalId((prev) => ({
              ...prev,
              [activeCallModal.hospital.hospitalId]: payload,
            }))
          }
        />
      )}

      {mnModalFor && caseSnapshot && result && (
        <MnTransferModal
          caseCtx={{
            caseId: result.caseId,
            ...caseSnapshot,
            fluidRateMlHr:
              triage?.fluidReceipt.status === "verified_computed"
                ? triage.fluidReceipt.first8hRateMlHr
                : undefined,
            fluidFormula:
              triage?.fluidReceipt.status === "verified_computed"
                ? triage.fluidReceipt.formulaName
                : undefined,
            transportMode: mnModalFor.transportMode,
            transportMinutes: mnModalFor.transportMinutes,
          }}
          hospital={{
            hospitalId: mnModalFor.hospitalId,
            name: mnModalFor.name,
            city: mnModalFor.city,
            state: mnModalFor.state,
            transferProtocol: mnModalFor.transferProtocol,
          }}
          apiBase={
            process.env.NEXT_PUBLIC_TRIAGGENT_API
              ? process.env.NEXT_PUBLIC_TRIAGGENT_API.replace(/\/$/, "")
              : ""
          }
          onClose={() => setMnModalFor(null)}
        />
      )}
    </div>
  );
}

interface CaseSnapshot {
  ageYears: number;
  weightKg?: number;
  tbsaPercent: number;
  mechanism: string;
  additionalMechanisms: string[];
  inhalationInjury: boolean;
  comorbidities: string[];
  burnDepth?: string;
  burnRegions?: string[];
  electricalVoltage?: string;
  inhalationSigns?: string[];
  poorlyControlledPain?: boolean;
  concomitantTrauma?: boolean;
  traumaDominant?: boolean;
  transferOriginType?: TransferOriginType;
  chemicalAgent?: string;
  notes?: string;
  patientLocation: Record<string, unknown>;
  patientCount: number;
  // Full per-patient cohort when patientCount > 1. Undefined for single-
  // patient cases — downstream consumers fall back to the template fields
  // above (legacy behavior).
  patients?: Array<{
    ageYears: number;
    tbsaPercent: number;
    mechanism: string;
    additionalMechanisms: string[];
    inhalationInjury: boolean;
    comorbidities: string[];
  }>;
}

// Compact relative-time label for the cached-at timestamp shown next to
// the Results header. Auto-updates every 30s while the tab is visible so
// a physician returning after a coffee break sees "4 minutes ago" rather
// than a frozen "just now". Falls back to the ISO timestamp for the
// first paint / SSR so there's no hydration mismatch.
function CachedAgo({ iso }: { iso: string | null }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!iso) return <>just now</>;
  const when = new Date(iso).getTime();
  if (!Number.isFinite(when)) return <>just now</>;
  const secs = Math.max(0, Math.round((Date.now() - when) / 1000));
  if (secs < 30) return <>just now</>;
  if (secs < 60) return <>{secs}s ago</>;
  const mins = Math.round(secs / 60);
  if (mins < 60) return <>{mins} min{mins === 1 ? "" : "s"} ago</>;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return <>{hrs} hr{hrs === 1 ? "" : "s"} ago</>;
  const days = Math.round(hrs / 24);
  return <>{days} day{days === 1 ? "" : "s"} ago</>;
}

// One additional-patient block — rendered inline below Patient 1's fields
// in the main Injury section when patientCount > 1. Each block captures the
// minimum per-patient clinical inputs: age, TBSA, primary mechanism,
// inhalation. Comorbidities are cohort-wide (entered once on the form
// below) and intentionally not repeated here. Raw string inputs let the
// user backspace through "0" without the value snapping back.
function AdditionalPatientBlock({
  index,
  patient,
  onChange,
}: {
  index: number;
  patient: { age: string; tbsa: string; mechanism: (typeof MECHANISMS)[number]; inhalation: boolean; comorbidities: string[] };
  onChange: (patch: Partial<{ age: string; tbsa: string; mechanism: (typeof MECHANISMS)[number]; inhalation: boolean; comorbidities: string[] }>) => void;
}) {
  function toggleComorb(value: string) {
    const has = patient.comorbidities.includes(value);
    const next = has
      ? patient.comorbidities.filter((v) => v !== value)
      : [...patient.comorbidities, value];
    onChange({ comorbidities: next });
  }
  return (
    <div className="grid gap-3 rounded-clinical border border-ink-100 bg-canvas-50/60 p-3">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-900 text-[11px] font-bold text-white">
          {index + 1}
        </span>
        <span className="text-[13px] font-semibold text-ink-800">Patient {index + 1}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-[1fr_1fr_auto]">
        <Field label="Age" hint="yrs">
          <input
            type="number"
            min={0}
            max={120}
            required
            inputMode="numeric"
            value={patient.age}
            onChange={(e) => onChange({ age: e.target.value })}
            className="input"
          />
        </Field>
        <Field label="TBSA" hint="%">
          <input
            type="number"
            min={0}
            max={100}
            step="0.5"
            required
            inputMode="decimal"
            value={patient.tbsa}
            onChange={(e) => onChange({ tbsa: e.target.value })}
            className="input"
          />
        </Field>
        <label className="flex min-h-[48px] cursor-pointer items-center gap-2 self-end rounded-clinical border border-ink-100 bg-white px-3 py-2 text-[13px]">
          <input
            type="checkbox"
            checked={patient.inhalation}
            onChange={(e) => onChange({ inhalation: e.target.checked })}
            className="h-4 w-4 rounded border-ink-300 accent-emergency-600"
          />
          <span className="font-medium text-ink-900">Inhalation</span>
        </label>
      </div>
      <div>
        <div className="mb-2 text-[12px] font-semibold text-ink-700">Mechanism</div>
        <div className="grid grid-cols-4 gap-2">
          {MECHANISMS.map((m) => {
            const active = patient.mechanism === m;
            const Icon = MECHANISM_ICONS[m];
            return (
              <button
                key={m}
                type="button"
                onClick={() => onChange({ mechanism: m, inhalation: m === "inhalation" ? true : patient.inhalation })}
                aria-pressed={active}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-clinical border px-2 py-2 text-[12px] font-semibold capitalize transition ${active
                  ? "border-emergency-400 bg-emergency-50 text-emergency-800 shadow-sm ring-1 ring-emergency-300"
                  : "border-ink-100 bg-white text-ink-700 hover:border-ink-200 hover:bg-canvas-50"
                  }`}
              >
                <Icon aria-hidden className={`h-4 w-4 shrink-0 ${active ? "text-emergency-600" : "text-ink-400"}`} />
                <span className="leading-tight">{m}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <div className="mb-2 text-[12px] font-semibold text-ink-700">
          High-risk flags
          <span className="ml-2 text-[11px] font-normal text-ink-400">check all that apply</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {COMORBIDITIES.map((c) => {
            const checked = patient.comorbidities.includes(c.value);
            return (
              <label
                key={c.value}
                className={`flex min-h-[40px] cursor-pointer items-center gap-2 rounded-clinical border px-3 py-1.5 transition ${checked
                  ? "border-emergency-300 bg-emergency-50 text-ink-900"
                  : "border-ink-100 bg-white text-ink-700 hover:border-ink-200 hover:bg-canvas-50"
                  }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleComorb(c.value)}
                  className="h-4 w-4 shrink-0 rounded border-ink-300 accent-emergency-600"
                />
                <span className="min-w-0 flex-1 break-words text-[12px] font-medium leading-tight">
                  {c.label}
                </span>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// Per-patient assignment strip. Rendered below the primary recommendation
// whenever the server returns assignments for a cohort. Each row maps a
// patient → hospital + rank. Also provides the "Pre-notify all destinations"
// action: fires one Retell pre-notification call per distinct receiving
// hospital, each narrating only the patients routed there plus the scene
// total (MCI context drives surge decisions on the receiving side).
function CohortAssignments({
  assignments,
  candidates,
  caseId,
  apiBase,
  clientEnv,
  allAssigned,
  distinctHospitals,
  confirmed,
  callDeliveryMode,
  judgePhone,
  onInspectCall,
}: {
  assignments: PatientAssignmentView[];
  candidates: RankedCandidate[];
  caseId: string;
  apiBase: string;
  clientEnv: "production" | "preview" | "development";
  allAssigned?: boolean;
  distinctHospitals?: number;
  confirmed: boolean;
  callDeliveryMode: CallDeliveryMode;
  judgePhone: string;
  onInspectCall: (hospital: RankedCandidate) => void;
}) {
  type HospitalPrenotifState = "idle" | "sending" | "sent" | "error";
  const [prenotifByHospital, setPrenotifByHospital] = useState<
    Record<
      string,
      {
        state: HospitalPrenotifState;
        error?: string;
        retellCallId?: string;
        coordinatorName?: string;
        outcome?: string;
        turns?: SimulatedCallTurnPayload[];
      }
    >
  >({});
  const [prenotifBusy, setPrenotifBusy] = useState(false);

  // Group assigned patients by the hospital they're routed to. Unassigned
  // rows (capacity exhausted, no candidate returned) are skipped — there's
  // nothing to pre-notify.
  const groups = useMemo(() => {
    const byId = new Map<string, PatientAssignmentView[]>();
    for (const a of assignments) {
      if (!a.assigned || !a.hospitalId) continue;
      const list = byId.get(a.hospitalId) ?? [];
      list.push(a);
      byId.set(a.hospitalId, list);
    }
    return Array.from(byId.entries()).map(([hospitalId, list]) => ({
      hospitalId,
      patients: list,
      candidate: candidates.find((c) => c.hospitalId === hospitalId) ?? null,
    }));
  }, [assignments, candidates]);

  const sceneTotal = assignments.length;

  const sendAllPrenotifs = useCallback(async () => {
    setPrenotifBusy(true);
    const initial: Record<string, { state: HospitalPrenotifState }> = {};
    for (const g of groups) initial[g.hospitalId] = { state: "sending" };
    setPrenotifByHospital(initial);

    const endpoint = apiBase ? `${apiBase}/prenotify` : "/api/voice/prenotify";

    // Fire all calls in parallel so a slow receiving hospital doesn't
    // block pre-notification to the rest of the cohort.
    await Promise.all(
      groups.map(async (g) => {
        if (!g.candidate) {
          setPrenotifByHospital((prev) => ({
            ...prev,
            [g.hospitalId]: { state: "error", error: "candidate data missing for hospital" },
          }));
          return;
        }
        const firstP = g.patients[0]?.profile;
        try {
          const body = {
            caseId,
            hospitalId: g.hospitalId,
            hospitalName: g.candidate.name,
            transportMinutes: g.candidate.transportMinutes,
            transportMode: g.candidate.transportMode,
            clientEnv,
            deliveryMode: judgePhone.trim() ? "dial_phone" : callDeliveryMode,
            judgePhone: judgePhone.trim() || undefined,
            caseFields: {
              ageYears: firstP?.ageYears ?? 34,
              tbsaPercent: firstP?.tbsaPercent ?? 24,
              mechanism: (firstP?.mechanism ?? "flame") as Mechanism,
              additionalMechanisms: (firstP?.additionalMechanisms ?? []) as Mechanism[],
              inhalationInjury: firstP?.inhalationInjury ?? false,
            },
            patients: g.patients.map((a) => ({
              ageYears: a.profile.ageYears,
              tbsaPercent: a.profile.tbsaPercent,
              mechanism: a.profile.mechanism,
              additionalMechanisms: a.profile.additionalMechanisms ?? [],
              inhalationInjury: a.profile.inhalationInjury ?? false,
            })),
            sceneTotalPatients: sceneTotal,
          };
          const res = await fetch(endpoint, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
          const data = (await res.json()) as {
            retellCallId?: string;
            callLogId?: string;
            simulatedOutcome?: string;
            coordinator?: { name: string; role: string };
            turns?: SimulatedCallTurnPayload[];
            error?: string;
            message?: string;
          };
          if (!res.ok) {
            setPrenotifByHospital((prev) => ({
              ...prev,
              [g.hospitalId]: {
                state: "error",
                error: data.message ?? data.error ?? `HTTP ${res.status}`,
              },
            }));
            return;
          }
          setPrenotifByHospital((prev) => ({
            ...prev,
            [g.hospitalId]: {
              state: "sent",
              retellCallId: data.retellCallId ?? data.callLogId,
              coordinatorName: data.coordinator?.name,
              outcome: data.simulatedOutcome,
              turns: data.turns,
            },
          }));
        } catch (err) {
          setPrenotifByHospital((prev) => ({
            ...prev,
            [g.hospitalId]: { state: "error", error: err instanceof Error ? err.message : String(err) },
          }));
        }
      }),
    );
    setPrenotifBusy(false);
  }, [apiBase, caseId, clientEnv, groups, sceneTotal, callDeliveryMode, judgePhone]);

  const canSend = confirmed && groups.length > 0 && !prenotifBusy;
  const anySent = Object.values(prenotifByHospital).some((s) => s.state === "sent");

  return (
    <Card padding="md">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <SectionLabel>Cohort assignments</SectionLabel>
          <div className="mt-0.5 text-[12px] text-ink-500">
            {assignments.length} patient{assignments.length === 1 ? "" : "s"}
            {typeof distinctHospitals === "number"
              ? ` · split across ${distinctHospitals} hospital${distinctHospitals === 1 ? "" : "s"}`
              : ""}
            {allAssigned === false ? " · capacity short — surge call required" : ""}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {allAssigned === false && (
            <Badge tone="stop" size="sm">Surge</Badge>
          )}
          {groups.length > 0 && (
            <Button
              type="button"
              variant={anySent ? "secondary" : "emergency"}
              size="md"
              disabled={!canSend}
              onClick={sendAllPrenotifs}
              title={!confirmed ? "Confirm a plan before pre-notifying" : undefined}
            >
              {prenotifBusy
                ? `Sending ${groups.length}…`
                : anySent
                  ? `Resend ${groups.length} pre-notification${groups.length === 1 ? "" : "s"}`
                  : `Pre-notify all destinations (${groups.length} call${groups.length === 1 ? "" : "s"})`}
            </Button>
          )}
        </div>
      </div>
      {!confirmed && groups.length > 0 && (
        <div className="mb-3 rounded-md border border-ink-100 bg-canvas-50 px-3 py-2 text-[12px] text-ink-500">
          Confirm a plan on the primary card first — pre-notification calls are disabled until the physician locks in the cohort assignments.
        </div>
      )}
      <div className="grid gap-2">
        {assignments.map((a) => {
          const mechSuffix = a.profile.additionalMechanisms && a.profile.additionalMechanisms.length > 0
            ? ` +${a.profile.additionalMechanisms.length}`
            : "";
          const inhSuffix = a.profile.inhalationInjury ? " · inh" : "";
          const hospStatus = a.hospitalId ? prenotifByHospital[a.hospitalId] : undefined;
          return (
            <div
              key={a.patientIndex}
              className={`flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-[13px] transition ${a.assigned
                ? "border-ink-100 bg-white"
                : "border-stop-200 bg-stop-50/60"
                }`}
            >
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink-900 text-[11px] font-bold text-white">
                {a.patientIndex + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-ink-900">
                  {a.hospitalName ?? "— no candidate —"}
                  {a.rank && a.rank > 1 && (
                    <span className="ml-2 text-[11px] font-medium text-ink-500">
                      rank #{a.rank}
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-ink-500">
                  {a.profile.ageYears}yo · {a.profile.tbsaPercent}% · {a.profile.mechanism}
                  {mechSuffix}
                  {inhSuffix}
                  {a.abaMet ? " · meets ABA" : ""}
                </div>
                {!a.assigned && (
                  <div className="mt-1 text-[11px] text-stop-700">{a.reason}</div>
                )}
                {hospStatus && hospStatus.state !== "idle" && (
                  <div
                    className={`mt-1 flex flex-wrap items-center gap-2 text-[11px] ${hospStatus.state === "sent"
                      ? "text-go-700"
                      : hospStatus.state === "error"
                        ? "text-stop-700"
                        : "text-ink-500"
                      }`}
                  >
                    <span>
                      {hospStatus.state === "sending" && "Pre-notification in progress…"}
                      {hospStatus.state === "sent" &&
                        (hospStatus.coordinatorName
                          ? `Pre-notification acknowledged by ${hospStatus.coordinatorName}`
                          : "Pre-notification placed")}
                      {hospStatus.state === "error" && `Pre-notification failed: ${hospStatus.error ?? "unknown error"}`}
                    </span>
                    {hospStatus.state === "sent" && a.hospitalId && (
                      <button
                        type="button"
                        onClick={() => {
                          const cand = candidates.find((c) => c.hospitalId === a.hospitalId);
                          if (cand) onInspectCall(cand);
                        }}
                        className="rounded border border-go-200 bg-go-50 px-1.5 py-0.5 text-[10px] font-semibold text-go-800 hover:bg-go-100"
                      >
                        Simulate / View call
                      </button>
                    )}
                  </div>
                )}
              </div>
              {a.assigned ? (
                <Badge tone={a.rank === 1 ? "go" : "info"} size="sm">
                  {a.rank === 1 ? "Top pick" : `#${a.rank}`}
                </Badge>
              ) : (
                <Badge tone="stop" size="sm">Unassigned</Badge>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// Crosshair / "locate me" glyph. Local to this file because it's only used
// by the two location-resolve buttons (ZIP "Use my location" and Address
// "Get location") and shouldn't pollute the shared icon set.
function CrosshairIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <circle cx="12" cy="12" r="3.25" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </svg>
  );
}

// Builds a short human-readable label for the pinned confirmation chip.
// Prefers the explicit user input (ZIP, or "City, ST") because that is what
// they committed; falls back to "Location pinned" when nothing readable is
// available (e.g. geolocate without any typed fields).
function pinnedLabel(
  mode: LocationMode,
  zip: string,
  street: string,
  city: string,
  stateCode: string,
): string {
  if (mode === "zip" && zip.trim().length === 5) return `ZIP ${zip.trim()}`;
  if (mode === "address") {
    const parts = [street.trim(), city.trim(), stateCode.trim().toUpperCase()].filter(Boolean);
    if (parts.length > 0) return parts.join(", ");
  }
  return "Location pinned";
}

// Full-width "pinned" confirmation strip. Appears only after coordinates
// resolve. Renders as a HUD: the interactive map fills the strip, a
// frosted-glass card in the top-left shows the committed label + exact
// coords, and a "Change" chip in the top-right clears the pin so the
// user can re-enter fields. This replaces the prior side-by-side layout
// that left the form column with ~150px of dead space.
function PinnedLocationCard({
  patient,
  label,
  onChange,
}: {
  patient: { lat: number; lng: number };
  label: string;
  onChange: () => void;
}) {
  return (
    <div className="relative mt-1 h-56 w-full overflow-hidden rounded-clinical border border-ink-100 bg-ink-50 shadow-card-hover md:h-64">
      <LocationMinimap patient={patient} zoom={11} />
      {/* Soft left-edge wash so the coords chip reads cleanly against any
          tile color (water / forest / city). This is the "fade" — a real
          gradient that covers enough width to guarantee legibility. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-white via-white/70 to-transparent"
      />
      <div className="absolute left-3 top-3 flex items-center gap-2.5 rounded-xl border border-ink-100 bg-white/95 px-3 py-2 shadow-sm backdrop-blur">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-go-50 text-go-600">
          <CheckIcon className="h-3.5 w-3.5" />
        </div>
        <div className="leading-tight">
          <div className="text-[10px] font-semibold uppercase tracking-eyebrow text-ink-400">
            Pinned
          </div>
          <div className="font-display text-[13px] font-semibold text-ink-900">{label}</div>
          <div className="font-mono text-[11px] text-ink-500">
            {patient.lat.toFixed(3)}°, {patient.lng.toFixed(3)}°
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onChange}
        className="absolute right-3 top-3 rounded-full border border-ink-200 bg-white/95 px-3 py-1.5 text-[12px] font-semibold text-ink-700 shadow-sm backdrop-blur transition hover:border-ink-300 hover:bg-white"
      >
        Change
      </button>
    </div>
  );
}

function InlineError({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-1.5 text-[12px] text-stop-700">
      <AlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function SegmentedControl<T extends string>({
  options, value, onChange,
}: { options: Array<{ v: T; label: string }>; value: T; onChange(v: T): void }) {
  return (
    <div className="inline-flex w-full overflow-hidden rounded-clinical border border-ink-100 bg-canvas-100 p-1 text-sm md:w-auto">
      {options.map((opt) => (
        <button
          key={opt.v}
          type="button"
          onClick={() => onChange(opt.v)}
          className={`min-h-[40px] flex-1 rounded-lg px-4 text-[13px] font-semibold capitalize transition md:flex-none ${value === opt.v ? "bg-white text-ink-900 shadow-sm dark:bg-[#232d3b] dark:text-[#f1f5f9]" : "text-ink-500 hover:text-ink-800 dark:text-[#94a3b8] dark:hover:text-[#e2e8f0]"
            }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// Multi-select mechanism grid with a primary-designation affordance.
// - Tapping an unselected chip adds it to the additional list.
// - Tapping the primary clears the primary (caller promotes the next oldest
//   additional mechanism, or falls back to "other").
// - Tapping an already-selected additional chip removes it.
// - Long-press (touch) OR double-click (mouse) on a non-primary selected
//   chip promotes it to primary.
// The primary chip shows a small "Primary" badge so the physician can always
// see which mechanism is the headline one used in briefings / admin.
function MechanismGrid<T extends string>({
  options,
  primary,
  additional,
  onToggle,
  onPromote,
}: {
  options: Array<{ v: T; label: string; Icon?: ComponentType<SVGProps<SVGSVGElement>> }>;
  primary: T;
  additional: T[];
  onToggle(v: T): void;
  onPromote(v: T): void;
}) {
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFiredRef = useRef(false);

  function handlePointerDown(v: T, isPrimary: boolean, isAdditional: boolean) {
    longPressFiredRef.current = false;
    if (!isAdditional || isPrimary) return;
    longPressRef.current = setTimeout(() => {
      longPressFiredRef.current = true;
      onPromote(v);
    }, 450);
  }
  function clearLongPress() {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }

  return (
    <div className="grid grid-cols-4 gap-2">
      {options.map((opt) => {
        const isPrimary = primary === opt.v;
        const isAdditional = additional.includes(opt.v);
        const active = isPrimary || isAdditional;
        const Icon = opt.Icon;
        return (
          <button
            key={opt.v}
            type="button"
            onClick={() => {
              if (longPressFiredRef.current) {
                longPressFiredRef.current = false;
                return;
              }
              onToggle(opt.v);
            }}
            onDoubleClick={() => {
              if (isAdditional && !isPrimary) onPromote(opt.v);
            }}
            onPointerDown={() => handlePointerDown(opt.v, isPrimary, isAdditional)}
            onPointerUp={clearLongPress}
            onPointerLeave={clearLongPress}
            onPointerCancel={clearLongPress}
            aria-pressed={active}
            title={
              isPrimary
                ? "Primary mechanism — tap to clear"
                : isAdditional
                  ? "Additional mechanism — long-press or double-click to make primary"
                  : "Tap to add as additional mechanism"
            }
            className={`relative flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-clinical border px-2 py-2 text-[13px] font-semibold capitalize transition md:min-h-[72px] md:text-[14px] ${isPrimary
              ? "border-emergency-400 bg-emergency-50 text-emergency-800 shadow-sm ring-1 ring-emergency-300"
              : isAdditional
                ? "border-emergency-200 bg-emergency-50/60 text-emergency-800"
                : "border-ink-100 bg-white text-ink-700 hover:border-ink-200 hover:bg-canvas-50"
              }`}
          >
            {Icon && (
              <Icon
                aria-hidden
                className={`h-5 w-5 shrink-0 ${active ? "text-emergency-600" : "text-ink-400"}`}
              />
            )}
            <span className="leading-tight">{opt.label}</span>
            {isPrimary && (
              <span
                aria-hidden
                className="absolute right-1 top-1 rounded-full bg-emergency-600 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-wider text-white"
              >
                Primary
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function PillGrid<T extends string>({
  options, value, onChange,
}: {
  options: Array<{ v: T; label: string; Icon?: ComponentType<SVGProps<SVGSVGElement>> }>;
  value: T;
  onChange(v: T): void;
}) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {options.map((opt) => {
        const active = value === opt.v;
        const Icon = opt.Icon;
        return (
          <button
            key={opt.v}
            type="button"
            onClick={() => onChange(opt.v)}
            className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-clinical border px-2 py-2 text-[13px] font-semibold capitalize transition md:min-h-[72px] md:text-[14px] ${active
              ? "border-emergency-300 bg-emergency-50 text-emergency-800 shadow-sm"
              : "border-ink-100 bg-white text-ink-700 hover:border-ink-200 hover:bg-canvas-50"
              }`}
          >
            {Icon && (
              <Icon
                aria-hidden
                className={`h-5 w-5 shrink-0 ${active ? "text-emergency-600" : "text-ink-400"}`}
              />
            )}
            <span className="leading-tight">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-[14px]">
      <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        <span className="font-semibold text-ink-700">{label}</span>
        {hint && <span className="text-[11px] font-medium uppercase tracking-eyebrow text-ink-400">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

interface DocumentsResponse {
  caseId: string;
  voice?: { presignedUrl?: string; script?: string; error?: string };
  pdf?: { presignedUrl?: string; error?: string };
}

interface ResultsProps {
  result: RoutingRecommendation;
  triage: ClinicalTriageBundle | null;
  triageLoading: boolean;
  triageError: string | null;
  caseInput: CaseSnapshot;
  apiBase: string;
  clientEnv: "production" | "preview" | "development";
  docs: DocumentsResponse | null;
  docsLoading: boolean;
  docsRegenerating: boolean;
  confirmedHospitalId: string | null;
  confirmedTransportMode: "ground" | "air" | null;
  transferred: boolean;
  confirmBusy: boolean;
  transferBusy: boolean;
  confirmError: string | null;
  cachedAt: string | null;
  callDeliveryMode: CallDeliveryMode;
  judgePhone: string;
  prenotifByHospitalId: Record<string, PrenotifCompletePayload>;
  onCallSettingsChange: (mode: CallDeliveryMode, phone: string) => void;
  onOpenCallModal: (callType: HospitalCallType, hospital: RankedCandidate) => void;
  onPrenotifComplete: (hospitalId: string, payload: PrenotifCompletePayload) => void;
  onConfirm: (hospitalId: string, mode: "ground" | "air") => void;
  onTransfer: () => void;
  onBeginMnTransfer: (c: RankedCandidate) => void;
  onReset: () => void;
}

function Results({
  result,
  triage,
  triageLoading,
  triageError,
  caseInput,
  apiBase,
  clientEnv,
  docs,
  docsLoading,
  docsRegenerating,
  confirmedHospitalId,
  confirmedTransportMode,
  transferred,
  confirmBusy,
  transferBusy,
  confirmError,
  cachedAt,
  callDeliveryMode,
  judgePhone,
  prenotifByHospitalId,
  onCallSettingsChange,
  onOpenCallModal,
  onPrenotifComplete,
  onConfirm,
  onTransfer,
  onBeginMnTransfer,
  onReset,
}: ResultsProps) {
  const banner = tierBanner(result.tier);
  // When the physician overrides and confirms a backup center, promote it
  // to the primary slot so the selected hospital is visually "the plan"
  // and the original top recommendation drops into the backup list.
  const orderedCandidates = useMemo(() => {
    if (!confirmedHospitalId) return result.candidates;
    const idx = result.candidates.findIndex((c) => c.hospitalId === confirmedHospitalId);
    if (idx <= 0) return result.candidates;
    const next = result.candidates.slice();
    const [chosen] = next.splice(idx, 1);
    if (chosen) next.unshift(chosen);
    return next;
  }, [result.candidates, confirmedHospitalId]);
  const primary = orderedCandidates[0];
  const backups = orderedCandidates.slice(1);
  // Photo cues from the chat persist across follow-up questions for this case.
  const [visualObservation, setVisualObservation] = useState<BurnVisualObservation | null>(null);
  const aba = result.abaCriteria;
  const abaMet = aba?.met === true;
  const abaNotMet = aba?.met === false;
  const routingContent = (
    <div className="space-y-5">
      {banner && (
        <Card variant="flush" className={banner.className} padding="md">
          <div className="flex items-start gap-3">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-display text-[14px] font-semibold">{banner.title}</div>
              <div className="mt-0.5 text-[13px] opacity-90">{banner.body}</div>
            </div>
          </div>
        </Card>
      )}

      {abaNotMet && aba && <OptionalTransferBanner reason={aba.reason} />}

      {result.cohortSummary && result.cohortSummary.patientCount > 1 && !result.cohortSummary.cohortFitsTop1 && (
        <Card className="border-warn-200 bg-warn-50" padding="md">
          <div className="flex items-start gap-3">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-warn-700" />
            <div className="text-[13px] text-warn-800">
              <strong className="font-semibold">Mass-casualty split required</strong> — {result.cohortSummary.patientCount} patients requested.
              Top center cannot take all. Top 3 combined have {result.cohortSummary.top3CombinedBeds} bed{result.cohortSummary.top3CombinedBeds === 1 ? "" : "s"} —
              split the cohort or call ahead to surge.
            </div>
          </div>
        </Card>
      )}

      {/* Global Judge Phone Override & Call Delivery Mode */}
      <Card
        padding="sm"
        className={
          judgePhone.trim()
            ? "border border-emergency-300 bg-emergency-50/50"
            : "border border-ink-100 bg-white"
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <SectionLabel tone={judgePhone.trim() ? "accent" : "neutral"}>
              Global Call Override
            </SectionLabel>
            <input
              type="tel"
              value={judgePhone}
              onChange={(e) => {
                const next = e.target.value;
                onCallSettingsChange(next.trim() ? "dial_phone" : "simulate_web", next);
              }}
              placeholder="Judge phone to dial all calls (optional)…"
              className="min-h-[34px] w-64 rounded-lg border border-ink-200 bg-white px-2.5 text-[12px] focus:border-emergency-400 focus:outline-none"
            />
            {judgePhone.trim() ? (
              <>
                <Badge tone="go" size="sm">
                  Active — routing all calls to phone
                </Badge>
                <button
                  type="button"
                  onClick={() => {
                    clearJudgePhoneOverride();
                    onCallSettingsChange("simulate_web", "");
                  }}
                  className="min-h-[32px] rounded-lg border border-ink-200 bg-white px-2.5 text-[11px] font-semibold text-ink-700 hover:bg-canvas-50"
                >
                  Clear (Use Simulator)
                </button>
              </>
            ) : (
              <Badge tone="neutral" size="sm">
                Using Website Call Simulator (every hospital level)
              </Badge>
            )}
          </div>
          <Link
            href="/calls"
            className="inline-flex items-center gap-1 rounded-full border border-ink-200 bg-canvas-50 px-3 py-1 text-[11px] font-semibold text-ink-700 hover:border-emergency-300 hover:bg-emergency-50/40"
          >
            <PhoneIcon className="h-3 w-3 text-emergency-600" />
            Open Call Studio →
          </Link>
        </div>
      </Card>

      {primary && (
        <PrimaryRecommendation
          key={primary.hospitalId}
          candidate={primary}
          caseId={result.caseId}
          caseInput={caseInput}
          triageBundle={triage}
          apiBase={apiBase}
          clientEnv={clientEnv}
          patientCount={result.patientCount ?? 1}
          docs={docs}
          docsLoading={docsLoading}
          docsRegenerating={docsRegenerating}
          confirmedHospitalId={confirmedHospitalId}
          confirmedTransportMode={confirmedTransportMode}
          transferred={transferred}
          confirmBusy={confirmBusy}
          callDeliveryMode={callDeliveryMode}
          judgePhone={judgePhone}
          externalPrenotif={prenotifByHospitalId[primary.hospitalId] ?? null}
          onOpenCallModal={onOpenCallModal}
          onPrenotifComplete={(p) => onPrenotifComplete(primary.hospitalId, p)}
          onConfirm={onConfirm}
          onBeginMnTransfer={onBeginMnTransfer}
        />
      )}

      {result.assignments && result.assignments.length > 1 && (
        <CohortAssignments
          assignments={result.assignments}
          candidates={result.candidates}
          caseId={result.caseId}
          apiBase={apiBase}
          clientEnv={clientEnv}
          allAssigned={result.cohortSummary?.allAssigned}
          distinctHospitals={result.cohortSummary?.distinctHospitals}
          confirmed={Boolean(confirmedHospitalId)}
          callDeliveryMode={callDeliveryMode}
          judgePhone={judgePhone}
          onInspectCall={(hosp) => onOpenCallModal("prenotify", hosp)}
        />
      )}

      {result.patientLocation && orderedCandidates.some((c) => c.location.lat) && (
        <div className="overflow-hidden rounded-card border border-ink-100 shadow-card">
          <RouteMap
            patient={result.patientLocation}
            candidates={orderedCandidates}
            stagedTransfer={result.stagedTransfer}
          />
        </div>
      )}

      {backups.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionLabel>Backup options</SectionLabel>
            <span className="text-[11px] text-ink-400">{backups.length} more ranked</span>
          </div>
          {backups.some((b) => (b.transportBreakdown?.airMinutes ?? null) !== null || b.transportMode === "air") && (
            <AirModeCaveat className="-mt-1" />
          )}
          {backups.map((c, i) => (
            <BackupCard
              key={c.hospitalId}
              candidate={c}
              rank={i + 1}
              patientCount={result.patientCount ?? 1}
              confirmedHospitalId={confirmedHospitalId}
              transferred={transferred}
              confirmBusy={confirmBusy}
              onCheckCapacity={() => onOpenCallModal("capacity", c)}
              onConfirm={onConfirm}
              onBeginMnTransfer={onBeginMnTransfer}
            />
          ))}
        </div>
      )}

      {orderedCandidates.length === 0 && (
        <Card padding="md" className="text-center text-[14px] text-ink-500">
          No receiving center with a modeled route was found.
        </Card>
      )}
    </div>
  );

  return (
    <section id="burnroute-results" aria-labelledby="results-title" className="scroll-mt-20 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-clinical border border-nav-100 border-l-4 border-l-nav-700 bg-nav-50/70 p-3.5 sm:p-5">
        <div>
          <SectionLabel tone="accent">Recommendation</SectionLabel>
          <h2 id="results-title" className="mt-1 font-display text-[22px] font-semibold tracking-tight text-ink-900 md:text-[26px]">
            {abaNotMet ? "Ranked burn centers — courtesy" : "Ranked burn centers"}
          </h2>
          {abaMet && aba && aba.triggers.length > 0 && (
            <div className="mt-1 text-[12px] text-ink-500">
              Meets ABA criteria: <span className="text-ink-700">{aba.triggers.join(", ")}</span>
            </div>
          )}
          <div className="mt-1 text-[11px] text-ink-400">
            Case <span className="font-mono text-ink-600">{result.caseId.slice(0, 8)}</span>
            {" · generated "}
            <CachedAgo iso={cachedAt ?? result.generatedAt} />
            {" · saved locally"}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={result.tier.charAt(0) === "A" ? "go" : result.tier.charAt(0) === "D" ? "stop" : "warn"}>
            Tier {result.tier}
          </Badge>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onReset}
          >
            New patient
          </Button>
        </div>
      </div>

      <TriageCommandTabs
        caseId={result.caseId}
        triage={triage}
        triageLoading={triageLoading}
        triageError={triageError}
        burnDecision={result.burnDecision}
        stagedTransfer={result.stagedTransfer}
        routingContent={routingContent}
        confirmedHospitalId={confirmedHospitalId}
        onOpenTransferPaperwork={primary
          ? () => onBeginMnTransfer(withTransportMode(primary, confirmedTransportMode ?? primary.transportMode))
          : undefined}
        caseInput={caseInput as unknown as Partial<CaseInput>}
        candidates={orderedCandidates}
        visualObservation={visualObservation}
        onVisualObservation={setVisualObservation}
      />

      {confirmedHospitalId && !transferred && (
        <Card className="border-go-200 bg-go-50/60" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CheckIcon className="h-5 w-5 text-go-700" />
              <div>
                <div className="font-display text-[14px] font-semibold text-go-800">Plan confirmed</div>
                <div className="text-[13px] text-go-700">
                  Regional admin map now shows this patient routed {confirmedTransportMode ?? "—"}.
                </div>
              </div>
            </div>
            <Button
              type="button"
              variant="go"
              size="md"
              onClick={onTransfer}
              disabled={transferBusy}
            >
              {transferBusy ? "Marking…" : "Mark transferred"}
            </Button>
          </div>
        </Card>
      )}
      {transferred && (
        <Card padding="md" className="bg-ink-50/60">
          <div className="flex items-center gap-3 text-[14px] text-ink-700">
            <CheckIcon className="h-4 w-4 text-ink-500" />
            <span>
              <strong className="font-semibold">Transfer complete</strong> — patient removed from the regional live view.
            </span>
          </div>
        </Card>
      )}
      {confirmError && (
        <Card variant="flush" role="alert" className="border border-stop-100 border-l-4 border-l-stop-600 !bg-stop-50" padding="sm">
          <div className="text-[12px] text-stop-700">{confirmError}</div>
        </Card>
      )}
    </section>
  );
}

// -----------------------------------------------------------------------
// Primary recommendation — the HERO of the results screen. Large hospital
// name, a row of clinical capability badges, stats (transport + capacity
// confidence), and three obvious primary actions (Call Transfer Center,
// Play Voice Briefing, Transfer Packet). Everything else is secondary.
// -----------------------------------------------------------------------
function PrimaryRecommendation({
  candidate: c,
  caseId,
  caseInput,
  triageBundle,
  apiBase,
  clientEnv,
  patientCount,
  docs,
  docsLoading,
  docsRegenerating,
  confirmedHospitalId,
  confirmedTransportMode,
  transferred,
  confirmBusy,
  callDeliveryMode,
  judgePhone,
  externalPrenotif,
  onOpenCallModal,
  onPrenotifComplete,
  onConfirm,
  onBeginMnTransfer,
}: {
  candidate: RankedCandidate;
  caseId: string;
  caseInput: CaseSnapshot;
  triageBundle: ClinicalTriageBundle | null;
  apiBase: string;
  clientEnv: "production" | "preview" | "development";
  patientCount: number;
  docs: DocumentsResponse | null;
  docsLoading: boolean;
  docsRegenerating: boolean;
  confirmedHospitalId: string | null;
  confirmedTransportMode: "ground" | "air" | null;
  transferred: boolean;
  confirmBusy: boolean;
  callDeliveryMode: CallDeliveryMode;
  judgePhone: string;
  externalPrenotif: PrenotifCompletePayload | null;
  onOpenCallModal: (callType: HospitalCallType, hospital: RankedCandidate) => void;
  onPrenotifComplete: (payload: PrenotifCompletePayload) => void;
  onConfirm: (hospitalId: string, mode: "ground" | "air") => void;
  onBeginMnTransfer: (c: RankedCandidate) => void;
}) {
  const [selectedMode, setMode] = useState<"ground" | "air">(c.transportMode);
  const isConfirmed = confirmedHospitalId === c.hospitalId;
  const mode = isConfirmed ? confirmedTransportMode ?? selectedMode : selectedMode;
  const displayedMinutes = minutesForMode(c, mode);
  const dispatchMinutes = displayedMinutes ?? c.transportMinutes;

  // Pre-notification state. "idle" before click, "sending" during Retell call
  // placement, "sent" after completion, "error" if something failed.
  const [prenotifState, setPrenotifState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [prenotifPreviewOpen, setPrenotifPreviewOpen] = useState(false);
  const [prenotifResult, setPrenotifResult] = useState<PrenotifCompletePayload | null>(null);
  const [prenotifError, setPrenotifError] = useState<string | null>(null);

  useEffect(() => {
    if (externalPrenotif) {
      setPrenotifResult(externalPrenotif);
      setPrenotifState("sent");
    }
  }, [externalPrenotif]);

  const prenotifPreview = useMemo(
    () => buildPrenotifScript(
      {
        ageYears: caseInput.ageYears,
        tbsaPercent: caseInput.tbsaPercent,
        mechanism: caseInput.mechanism as Mechanism,
        additionalMechanisms: caseInput.additionalMechanisms as Mechanism[],
        inhalationInjury: caseInput.inhalationInjury,
      },
      {
        name: c.name,
        transportMinutes: dispatchMinutes,
        transportMode: mode,
        // Pipe the per-hospital transfer protocol (from hospitals.metadata via
        // /rank) into the builder so the physician preview reads back the same
        // acceptance criteria + required handoff fields the call will speak.
        transferProtocol: c.transferProtocol,
      },
      "the referring facility",
    ),
    [caseInput, c.name, dispatchMinutes, c.transferProtocol, mode],
  );

  const sendPrenotif = useCallback(async () => {
    setPrenotifState("sending");
    setPrenotifError(null);
    const endpoint = apiBase ? `${apiBase}/prenotify` : "/api/voice/prenotify";
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          caseId,
          hospitalId: c.hospitalId,
          hospitalName: c.name,
          transportMinutes: dispatchMinutes,
          transportMode: mode,
          clientEnv,
          deliveryMode: judgePhone.trim() ? "dial_phone" : callDeliveryMode,
          judgePhone: judgePhone.trim() || undefined,
          caseFields: {
            ageYears: caseInput.ageYears,
            tbsaPercent: caseInput.tbsaPercent,
            mechanism: caseInput.mechanism as Mechanism,
            additionalMechanisms: caseInput.additionalMechanisms as Mechanism[],
            inhalationInjury: caseInput.inhalationInjury,
          },
          transferProtocol: c.transferProtocol,
          triageBundle: triageBundle ?? undefined,
        }),
      });
      const data = await res.json() as {
        retellCallId?: string;
        callLogId?: string;
        sentAt?: string;
        destinationKind?: string;
        simulatedOutcome?: string;
        coordinator?: { name: string; role: string };
        turns?: SimulatedCallTurnPayload[];
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setPrenotifError(data.message ?? data.error ?? `HTTP ${res.status}`);
        setPrenotifState("error");
        return;
      }
      const payload: PrenotifCompletePayload = {
        retellCallId: data.retellCallId ?? data.callLogId ?? "unknown",
        sentAt: data.sentAt ?? new Date().toISOString(),
        destinationKind: data.destinationKind ?? "web_simulator",
        outcome: data.simulatedOutcome,
        coordinatorName: data.coordinator?.name,
        turns: data.turns,
      };
      setPrenotifResult(payload);
      setPrenotifState("sent");
      onPrenotifComplete(payload);
    } catch (err) {
      setPrenotifError(err instanceof Error ? err.message : String(err));
      setPrenotifState("error");
    }
  }, [
    apiBase,
    caseId,
    c.hospitalId,
    c.name,
    dispatchMinutes,
    c.transferProtocol,
    mode,
    clientEnv,
    callDeliveryMode,
    judgePhone,
    caseInput,
    triageBundle,
    onPrenotifComplete,
  ]);

  const bd = c.transportBreakdown;
  const groundMinutes = minutesForMode(c, "ground");
  const airMinutes = minutesForMode(c, "air");
  const groundKnownUnavailable = groundMinutes === null;
  const airKnownUnavailable = airMinutes === null;

  const pdfUrl = docs?.pdf?.presignedUrl;
  const voiceUrl = docs?.voice?.presignedUrl;

  const capabilities = useMemo(() => derivedCapabilities(c), [c]);

  return (
    <Card data-tour="receiving-center" variant="callout" padding="lg" className={isConfirmed ? "ring-2 ring-go-300" : ""}>
      {/* Header strip — rank + capability badges */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge tone="emergency" size="sm">Primary recommendation</Badge>
          {c.callToConfirm && c.capacityCallState === "calling" && (
            <LiveBadge tone="warn">Calling transfer coordinator</LiveBadge>
          )}
        </div>
        {isConfirmed && (
          <Badge tone="go" size="md" icon={<CheckIcon className="h-3 w-3" />}>
            Plan confirmed
          </Badge>
        )}
      </div>

      {/* Hospital name */}
      <h3 className="mt-4 font-display text-[28px] font-semibold leading-tight tracking-tight text-ink-900 md:text-[34px]">
        {c.name}
      </h3>
      {(c.city || c.state) && (
        <div className="mt-1 text-[14px] text-ink-500">
          {[c.city, c.state].filter(Boolean).join(", ")}
        </div>
      )}

      {/* Capability badges */}
      {capabilities.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {capabilities.map((cap) => (
            <Badge key={cap.label} tone={cap.tone} size="sm">
              {cap.label}
            </Badge>
          ))}
        </div>
      )}

      {/* Stats row — transport + capacity confidence */}
      <div className="mt-6 grid grid-cols-2 gap-4 border-t border-ink-100 pt-5 md:grid-cols-4">
        <TransportStat
          mode="ground"
          minutes={groundMinutes}
          miles={bd?.groundMiles}
          recommended={c.transportMode === "ground"}
          unavailable={groundKnownUnavailable}
          breakdown={bd}
        />
        <TransportStat
          mode="air"
          minutes={airMinutes}
          distanceNm={bd?.airDistanceNm}
          recommended={c.transportMode === "air"}
          unavailable={airKnownUnavailable}
          breakdown={bd}
        />
        <CapacityStat
          candidate={c}
          patientCount={patientCount}
          onCheckCapacity={() => onOpenCallModal("capacity", c)}
        />
        <CapabilityScoreStat candidate={c} />
      </div>

      {/* Spec §4 state chip + required air caveat. Only render the caveat
          when air minutes are available or when the ranker blocked air —
          keeps the card quiet when air is simply irrelevant. */}
      <AirStateChip breakdown={bd} transportMode={c.transportMode} />
      {bd?.routingSource === "Haversine" && (
        <div className="mt-2 flex items-start gap-2 rounded-xl border border-warn-200 bg-warn-50 px-3 py-2 text-[12px] text-warn-900">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-warn-700" />
          <span>
            <strong className="font-semibold">Estimated ground ETA (Haversine 1.28× fallback):</strong>{" "}
            Live road routing was unavailable for this route. Confirm actual drive time with EMS dispatch.
          </span>
        </div>
      )}
      {(airMinutes !== null || airKnownUnavailable) && (
        <AirModeCaveat className="mt-2" />
      )}

      {/* Voice briefing + actions */}
      <div className="mt-6 grid gap-4 border-t border-ink-100 pt-5 lg:grid-cols-[1fr_auto] lg:items-center">
        <VoicePanel docs={docs} loading={docsLoading} regenerating={docsRegenerating} />
        <div className="flex flex-wrap gap-2">
          {pdfUrl && (
            <ButtonLink
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              variant="secondary"
              size="md"
              leadingIcon={<DownloadIcon className="h-4 w-4" />}
            >
              Transfer packet
            </ButtonLink>
          )}
        </div>
      </div>

      {/* Why this center */}
      {c.reasoning && (
        <details className="mt-5 group">
          <summary className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-ink-600 hover:text-ink-900">
            <SectionLabel>Why this center?</SectionLabel>
            <ArrowRightIcon className="h-3 w-3 transition group-open:rotate-90" />
          </summary>
          <p className="mt-3 whitespace-pre-wrap text-[14px] leading-relaxed text-ink-700">
            {c.reasoning}
          </p>
        </details>
      )}

      {/* Plain-language recommendation line — spelled out so a dispatcher
          or family member glancing at the screen immediately sees which
          mode BurnRoute is advising, and the time it saves. */}
      {!transferred && (() => {
        const recMode = c.transportMode;
        const recMinutes = recMode === "air" ? airMinutes : groundMinutes;
        const otherMinutes = recMode === "air" ? groundMinutes : airMinutes;
        const savesMin =
          typeof recMinutes === "number" && typeof otherMinutes === "number"
            ? otherMinutes - recMinutes
            : null;
        const Icon = recMode === "air" ? PlaneIcon : TruckIcon;
        const orig = shortAirportCode(bd?.originAirport);
        const dest = shortAirportCode(bd?.destAirport);
        const label =
          recMode === "air"
            ? bd?.airSubmode === "fixed_wing"
              ? `Fixed-wing air transport${orig && dest ? ` (${orig} → ${dest})` : ""}`
              : bd?.airSubmode === "rotor_wing"
                ? "Rotor-wing HEMS transport"
                : "Air transport"
            : "Ground transport";
        return (
          <div className="mt-6 flex flex-wrap items-center gap-2 rounded-lg border border-emergency-200 bg-emergency-50/70 px-3 py-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emergency-600 text-white">
              <Icon className="h-3.5 w-3.5" />
            </span>
            <span className="text-[13px] text-emergency-800">
              <strong className="font-semibold">BurnRoute recommends {label}</strong>
              {typeof recMinutes === "number" && (
                <span className="tabular-nums"> — about {recMinutes} min</span>
              )}
              {savesMin !== null && savesMin > 0 && (
                <span className="text-emergency-700"> ({savesMin} min faster than {recMode === "air" ? "ground" : "air"})</span>
              )}
              .
            </span>
          </div>
        );
      })()}

      {/* Primary action row — Mode, Enquire bed availability, Call transfer center, Auto pre-notify, Confirm */}
      {!transferred && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-5">
          <div className="flex items-center gap-2">
            <SectionLabel>Mode</SectionLabel>
            <div className="inline-flex rounded-lg border border-ink-100 bg-white p-0.5 text-[12px]">
              <ModeBtn
                active={mode === "ground"}
                disabled={isConfirmed || groundKnownUnavailable}
                recommended={c.transportMode === "ground"}
                onClick={() => setMode("ground")}
              >
                <TruckIcon className="mr-1 h-3.5 w-3.5" />
                Ground
              </ModeBtn>
              <ModeBtn
                active={mode === "air"}
                disabled={isConfirmed || airKnownUnavailable}
                recommended={c.transportMode === "air"}
                onClick={() => setMode("air")}
              >
                <PlaneIcon className="mr-1 h-3.5 w-3.5" />
                Air
              </ModeBtn>
            </div>
            {displayedMinutes !== null && (
              <span className="ml-2 text-[12px] font-semibold tabular-nums text-ink-500">
                ~{displayedMinutes} min
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="primary"
              size="lg"
              leadingIcon={<PhoneIcon className="h-4 w-4" />}
              onClick={() => onOpenCallModal("capacity", withTransportMode(c, mode))}
              title="Call receiving hospital to enquire on open beds and briefly share case details"
            >
              Enquire bed availability
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              leadingIcon={<PhoneIcon className="h-4 w-4" />}
              onClick={() => onOpenCallModal("transfer_center", withTransportMode(c, mode))}
            >
              Call transfer center
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              leadingIcon={<PhoneIcon className="h-4 w-4" />}
              disabled={!isConfirmed || prenotifState === "sending" || prenotifState === "sent"}
              onClick={() => setPrenotifPreviewOpen((v) => !v)}
              title={isConfirmed ? "Play a short automated brief to the receiving hospital" : "Confirm the plan first"}
            >
              {prenotifState === "sending" ? "Sending…"
                : prenotifState === "sent" ? "Pre-notification sent"
                  : "Auto pre-notify"}
            </Button>
            {!confirmedHospitalId ? (
              <Button
                type="button"
                variant="emergency"
                size="lg"
                disabled={confirmBusy}
                trailingIcon={<ArrowRightIcon className="h-5 w-5" />}
                onClick={() => onConfirm(c.hospitalId, mode)}
              >
                {confirmBusy ? "Confirming…" : "Confirm plan"}
              </Button>
            ) : null}
          </div>
        </div>
      )}

      {/* Pre-notification preview + send panel. Only rendered when the
          physician expands the button. Preview text is computed client-side
          from the same pure template used by the Lambda, so what the physician
          reviews is byte-identical to what will be synthesized. */}
      {!transferred && prenotifPreviewOpen && isConfirmed && (
        <div className="mt-4 rounded-card border border-warn-200 bg-warn-50 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <SectionLabel tone="accent">Auto pre-notification preview</SectionLabel>
              <p className="mt-1 text-[12px] text-ink-600">
                Plays a short automated brief to the receiving hospital so they can pre-position resources.
                <strong className="font-semibold"> Not a clinical handoff</strong> — a physician call still follows.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPrenotifPreviewOpen(false)}
              className="text-[11px] text-ink-500 underline"
            >
              Close
            </button>
          </div>
          <blockquote className="mt-3 rounded-md border border-ink-100 bg-white p-3 text-[13px] italic leading-relaxed text-ink-800">
            “{prenotifPreview}”
          </blockquote>
          {prenotifState === "idle" && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="emergency"
                size="md"
                leadingIcon={<PhoneIcon className="h-4 w-4" />}
                onClick={() => onOpenCallModal("prenotify", withTransportMode(c, mode))}
              >
                Open Live Pre-Notify Call
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={sendPrenotif}
              >
                Quick Send
              </Button>
              <span className="text-[11px] text-ink-500">
                Discloses automation, plays brief, deflects clinical questions, and logs acknowledgement.
              </span>
            </div>
          )}
          {prenotifState === "sending" && (
            <div className="mt-3 text-[12px] text-ink-600">Dialing receiving hospital…</div>
          )}
          {prenotifState === "sent" && prenotifResult && (
            <div className="mt-3 rounded-md border border-go-200 bg-go-50 p-3 text-[12px] text-go-800">
              ✓ Pre-notification {prenotifResult.outcome === "prenotif_deflected" ? "acknowledged (clinical Q deflected)" : "placed"} at {new Date(prenotifResult.sentAt).toLocaleTimeString()} ·{" "}
              {prenotifResult.coordinatorName
                ? `answered by ${prenotifResult.coordinatorName}`
                : prenotifResult.destinationKind === "demo_override" || prenotifResult.destinationKind === "judge_phone"
                  ? "phone target"
                  : "website simulator"}{" "}
              · call id <span className="font-mono">{prenotifResult.retellCallId.slice(0, 12)}…</span>
            </div>
          )}
          {prenotifState === "error" && (
            <div className="mt-3 rounded-md border border-stop-200 bg-stop-50 p-3 text-[12px] text-stop-800">
              Send failed: {prenotifError ?? "unknown error"}
              <button
                type="button"
                onClick={sendPrenotif}
                className="ml-2 underline"
              >
                Retry
              </button>
            </div>
          )}
        </div>
      )}

      {/* Transfer paperwork — auto-matches healthcare provider / regulatory packet */}
      {!transferred && (
        <div className="mt-4 border-t border-ink-100 pt-4">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onBeginMnTransfer(withTransportMode(c, mode))}
            trailingIcon={<ArrowRightIcon className="h-3.5 w-3.5" />}
          >
            Transfer paperwork ({getTemplateById(recommendTemplateForHospital({
              hospitalId: c.hospitalId,
              name: c.name,
              city: c.city,
              state: c.state,
            })).shortLabel})
          </Button>
        </div>
      )}

      {/* Unused ref so lint doesn't complain about voiceUrl if we
          later render a player outside VoicePanel. */}
      {voiceUrl ? null : null}
    </Card>
  );
}

function TransportStat({
  mode,
  minutes,
  miles,
  distanceNm,
  recommended,
  unavailable,
  breakdown,
}: {
  mode: "ground" | "air";
  minutes: number | null;
  miles?: number | null;
  distanceNm?: number | null;
  recommended: boolean;
  unavailable: boolean;
  breakdown?: TransportBreakdown;
}) {
  const label = mode === "air" ? "Air" : "Ground";
  const sub =
    mode === "air"
      ? typeof distanceNm === "number"
        ? `${distanceNm} nm`
        : undefined
      : typeof miles === "number"
        ? `${miles} mi`
        : undefined;
  const Icon = mode === "air" ? PlaneIcon : TruckIcon;
  if (unavailable) {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-eyebrow text-ink-400">
          <Icon className="h-3.5 w-3.5" /> {label}
        </div>
        <div className="font-display text-[18px] font-semibold text-ink-300">NA</div>
      </div>
    );
  }
  // `group` + `relative` let us attach an absolutely-positioned breakdown
  // tooltip (HEMS penalties for air, road + traffic chip for ground) that
  // pops on hover/focus. When this mode is the ranker's pick we also promote
  // the tile with an emergency-toned ring + background and an explicit
  // "Recommended" pill so non-clinical viewers immediately grok the plan.
  return (
    <div
      tabIndex={0}
      className={`group relative flex flex-col gap-1 focus:outline-none ${recommended
        ? "-m-1 rounded-lg bg-emergency-50/70 p-3 ring-1 ring-emergency-200"
        : ""
        }`}
    >
      <div
        className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-eyebrow ${recommended ? "text-emergency-700" : "text-ink-400"
          }`}
      >
        <Icon className="h-3.5 w-3.5" /> {label}
        {recommended && (
          <span className="ml-1 rounded-full bg-emergency-600 px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wider text-white">
            Recommended
          </span>
        )}
      </div>
      <Stat
        value={minutes !== null ? minutes : "—"}
        unit={minutes !== null ? "min" : undefined}
        tone={recommended ? "emergency" : "neutral"}
      />
      {sub && (
        <span className={`text-[11px] ${recommended ? "text-emergency-700" : "text-ink-400"}`}>
          {sub}
        </span>
      )}
      {/* Spec §3.4 "routing source" line — made visible on the card so the
          dispatcher can see whether the ground number came from a live
          road router or a Haversine fallback. Air hides this: the HEMS
          model is always the same great-circle calc. */}
      {mode === "ground" && breakdown?.routingSource && (
        breakdown.routingSource === "Haversine" ? (
          <Badge
            tone="warn"
            size="sm"
            icon={<AlertIcon className="h-3 w-3" />}
            title="Live road router unavailable — estimated via 1.28× Haversine road-factor fallback"
          >
            Fallback · Haversine
          </Badge>
        ) : (
          <span
            className={`text-[10px] font-bold uppercase tracking-eyebrow ${recommended ? "text-emergency-600/80" : "text-ink-500"
              }`}
            title={
              breakdown.routingSource === "AWS Location"
                ? "Routed live via Amazon Location Service"
                : "Routed live via OSRM"
            }
          >
            Source: {breakdown.routingSource}
          </span>
        )
      )}
      {mode === "air" && breakdown?.airSubmode === "fixed_wing" && (
        <span
          className={`text-[10px] font-bold uppercase tracking-eyebrow ${recommended ? "text-emergency-600/80" : "text-ink-500"
            }`}
          title={
            breakdown.originAirport && breakdown.destAirport
              ? `${breakdown.originAirport} → ${breakdown.destAirport}`
              : "Fixed-wing air ambulance model"
          }
        >
          Fixed-wing
          {shortAirportCode(breakdown.originAirport) && shortAirportCode(breakdown.destAirport)
            ? ` · ${shortAirportCode(breakdown.originAirport)} → ${shortAirportCode(breakdown.destAirport)}`
            : ""}
        </span>
      )}
      {mode === "air" && breakdown?.airSubmode === "rotor_wing" && (
        <span
          className={`text-[10px] font-bold uppercase tracking-eyebrow ${recommended ? "text-emergency-600/80" : "text-ink-500"
            }`}
          title={breakdown.hemsBaseName ?? "Rotor-wing HEMS model"}
        >
          Rotor-wing · HEMS
        </span>
      )}
      <TransportBreakdownTooltip
        mode={mode}
        minutes={minutes}
        miles={miles ?? null}
        distanceNm={distanceNm ?? null}
        breakdown={breakdown}
      />
    </div>
  );
}

// Hover/focus popover that spells out where the top-line minutes number
// comes from. Pure-CSS (group-hover/group-focus-within), so it's keyboard-
// accessible without any JS state. For ground we show distance + a
// Google-Maps-style traffic chip (defaults to green — we don't have a live
// traffic feed, so "light" is the honest placeholder). For air we show the
// HEMS penalty ladder (dispatch → launch → flight → landing → handoff)
// straight off `transportBreakdown` so the number is auditable.
function TransportBreakdownTooltip({
  mode,
  minutes,
  miles,
  distanceNm,
  breakdown,
}: {
  mode: "ground" | "air";
  minutes: number | null;
  miles: number | null;
  distanceNm: number | null;
  breakdown?: TransportBreakdown;
}) {
  // The stats grid is 2 columns on phones, so the air card sits in the right
  // column there: anchor its popover to the card's right edge, or the 18rem
  // panel runs past the screen edge and widens the whole page. From md up the
  // grid has 4 columns and left-anchoring fits.
  const anchor = mode === "air" ? "right-0 md:left-0 md:right-auto" : "left-0";
  return (
    <div
      role="tooltip"
      className={`pointer-events-none absolute ${anchor} top-full z-30 mt-2 hidden w-72 max-w-[calc(100vw-3rem)] rounded-lg border border-ink-200 bg-white p-3 opacity-0 shadow-xl transition-opacity duration-150 group-hover:block group-hover:opacity-100 group-focus-within:block group-focus-within:opacity-100`}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-eyebrow text-ink-500">
          {mode === "air"
            ? breakdown?.airSubmode === "fixed_wing"
              ? "Fixed-wing air breakdown"
              : "HEMS air breakdown"
            : "Ground transport breakdown"}
        </span>
        {minutes !== null && (
          <span className="font-display text-[13px] font-semibold tabular-nums text-ink-900">
            {minutes} min
          </span>
        )}
      </div>

      {mode === "ground" ? (
        <dl className="space-y-1.5 text-[12px] text-ink-700">
          <BreakdownRow
            label={breakdown?.routingSource === "Haversine" ? "Est. road distance (1.28×)" : "Road distance"}
            value={typeof miles === "number" ? `${miles} mi` : "—"}
          />
          <BreakdownRow
            label="Driving time"
            value={minutes !== null ? `${minutes} min` : "—"}
          />
          {breakdown?.routingSource === "Haversine" ? (
            <BreakdownRow
              label="Mode"
              value={
                <span className="inline-flex items-center gap-1.5 font-semibold text-warn-800">
                  <span aria-hidden className="inline-block h-2 w-2 rounded-full bg-warn-500" />
                  <span>Fallback · Haversine 1.28×</span>
                </span>
              }
            />
          ) : (
            <BreakdownRow
              label="Traffic"
              value={
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="inline-block h-2 w-2 rounded-full bg-[#34a853]"
                  />
                  <span className="text-[#188038]">Light</span>
                </span>
              }
            />
          )}
          <div className="mt-2 border-t border-ink-100 pt-2 text-[11px] text-ink-500">
            {breakdown?.routingSource === "Haversine"
              ? "Live road router unavailable — confirm drive time with EMS dispatch."
              : `Source: ${breakdown?.routingSource ?? "AWS Location / OSRM"}.`}
          </div>
        </dl>
      ) : breakdown?.airSubmode === "fixed_wing" ? (
        (() => {
          const orig = shortAirportCode(breakdown.originAirport) ?? "origin airport";
          const dest = shortAirportCode(breakdown.destAirport) ?? "dest airport";
          return (
            <dl className="space-y-1.5 text-[12px] text-ink-700">
              <BreakdownRow
                label="Dispatch / IFR prep"
                value={`${breakdown.activationMin} min`}
              />
              <BreakdownRow
                label={`Ground EMS to ${orig}`}
                value={`${breakdown.groundToLaunchMin} min`}
              />
              <BreakdownRow
                label={`Flight (${orig} → ${dest})`}
                value={
                  typeof breakdown.airCruiseMinutes === "number"
                    ? `${breakdown.airCruiseMinutes} min`
                    : "—"
                }
                emphasize
              />
              <BreakdownRow
                label={`${dest} unload + ground EMS`}
                value={`${breakdown.landingMin} min`}
              />
              <BreakdownRow
                label="Handoff"
                value={`${breakdown.handoffMin} min`}
              />
              <div className="mt-2 flex items-center justify-between border-t border-ink-100 pt-2 text-[11px] text-ink-500">
                <span>
                  {typeof distanceNm === "number" ? `${distanceNm} nm` : "—"}
                  {breakdown.cruiseKnots ? ` · cruise ${breakdown.cruiseKnots} kts` : ""}
                </span>
                <span>Fixed-wing model</span>
              </div>
            </dl>
          );
        })()
      ) : (
        <dl className="space-y-1.5 text-[12px] text-ink-700">
          <BreakdownRow
            label="Dispatch / spin-up"
            value={`${breakdown?.activationMin ?? 15} min`}
          />
          <BreakdownRow
            label={
              typeof breakdown?.repositionMin === "number" && breakdown.repositionMin > 8
                ? "HEMS fly-in to scene"
                : "Ground to launch site"
            }
            value={`${breakdown?.groundToLaunchMin ?? 8} min`}
          />
          <BreakdownRow
            label="Flight segment"
            value={
              typeof breakdown?.airCruiseMinutes === "number"
                ? `${breakdown.airCruiseMinutes} min`
                : "—"
            }
            emphasize
          />
          <BreakdownRow
            label="Landing to facility"
            value={`${breakdown?.landingMin ?? 6} min`}
          />
          <BreakdownRow
            label="Handoff"
            value={`${breakdown?.handoffMin ?? 8} min`}
          />
          <div className="mt-2 flex items-center justify-between border-t border-ink-100 pt-2 text-[11px] text-ink-500">
            <span>
              {typeof distanceNm === "number" ? `${distanceNm} nm` : "—"}
              {breakdown?.cruiseKnots ? ` · cruise ${breakdown.cruiseKnots} kts` : ""}
            </span>
            <span className="truncate max-w-[140px]" title={breakdown?.hemsBaseName}>
              {breakdown?.hemsBaseName ?? "HEMS model"}
            </span>
          </div>
        </dl>
      )}
    </div>
  );
}

function BreakdownRow({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: ReactNode;
  emphasize?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-ink-500">{label}</dt>
      <dd
        className={`tabular-nums ${emphasize ? "font-semibold text-ink-900" : "font-medium text-ink-800"
          }`}
      >
        {value}
      </dd>
    </div>
  );
}

function CapacityStat({
  candidate: c,
  patientCount,
  onCheckCapacity,
}: {
  candidate: RankedCandidate;
  patientCount: number;
  onCheckCapacity?: () => void;
}) {
  // Confidence % and signal-source label are rendered for every state per
  // spec §3.3 — even "full" / "unknown" payloads still have a source
  // (typically "stale" or "unknown") that dispatchers want to see.
  const confidencePct = Math.round((c.capacityConfidence ?? 0) * 100);
  const sourceLabel = signalSourceLabel(c.capacitySource);
  const sourceKey = c.capacitySource;
  const observedAt = c.capacityObservedAt;
  const checkBtn = onCheckCapacity ? (
    <button
      type="button"
      onClick={onCheckCapacity}
      className="mt-1.5 inline-flex items-center gap-1 self-start rounded-lg border border-ink-200 bg-white px-2 py-1 text-[11px] font-semibold text-ink-700 hover:border-emergency-300 hover:bg-emergency-50/50 hover:text-emergency-800"
    >
      <PhoneIcon className="h-3 w-3 text-emergency-600" />
      {typeof c.bedsAvailable === "number" || c.capacitySource === "retell"
        ? "Re-check beds (Call)"
        : "Check beds (Call)"}
    </button>
  ) : null;

  const etaBadge =
    typeof c.capacityEtaMinutes === "number" ? (
      <div className="text-[11px] font-medium text-ink-600">
        Est. intake wait: <span className="font-semibold tabular-nums">~{c.capacityEtaMinutes} min</span>
      </div>
    ) : null;

  const popover = (
    <CapacityDetailsTooltip
      candidate={c}
      sourceLabel={sourceLabel}
      confidencePct={confidencePct}
    />
  );

  if (c.capacityCallState === "calling") {
    return (
      <div className="group relative flex flex-col gap-1" tabIndex={0}>
        <div className="text-[11px] font-bold uppercase tracking-eyebrow text-warn-700 underline decoration-dotted underline-offset-4">
          Capacity
        </div>
        <div className="font-display text-[18px] font-semibold text-warn-700">Calling…</div>
        <span className="text-[11px] text-warn-700">via Retell AI</span>
        <SignalSourceRow source="Retell call-back" sourceKey="retell" confidencePct={confidencePct} tone="warn" />
        {checkBtn}
        {popover}
      </div>
    );
  }
  const beds = c.bedsAvailable;
  if (typeof beds === "number") {
    const sufficient = c.bedsSufficient !== false;
    return (
      <div className="group relative flex flex-col gap-1" tabIndex={0}>
        <div
          className={`text-[11px] font-bold uppercase tracking-eyebrow underline decoration-dotted underline-offset-4 ${
            sufficient ? "text-go-700" : "text-stop-700"
          }`}
        >
          Capacity
        </div>
        <Stat
          value={beds}
          unit={`bed${beds === 1 ? "" : "s"}`}
          tone={sufficient ? "go" : "stop"}
        />
        <span className={`text-[11px] ${sufficient ? "text-go-700" : "text-stop-700"}`}>
          {sufficient ? (patientCount > 1 ? `${patientCount} needed` : "available") : `${patientCount} needed — short`}
        </span>
        {etaBadge}
        <SignalSourceRow
          source={sourceLabel}
          sourceKey={sourceKey}
          observedAt={observedAt}
          confidencePct={confidencePct}
          tone={sufficient ? "go" : "stop"}
        />
        {checkBtn}
        {popover}
      </div>
    );
  }
  if (c.capacityAvailable === "available") {
    return (
      <div className="group relative flex flex-col gap-1" tabIndex={0}>
        <div className="text-[11px] font-bold uppercase tracking-eyebrow text-go-700 underline decoration-dotted underline-offset-4">
          Confidence
        </div>
        <Stat value={confidencePct} unit="%" tone="go" />
        <span className="text-[11px] text-go-700">beds available</span>
        {etaBadge}
        <SignalSourceRow source={sourceLabel} sourceKey={sourceKey} observedAt={observedAt} tone="go" />
        {checkBtn}
        {popover}
      </div>
    );
  }
  if (c.capacityAvailable === "full") {
    return (
      <div className="group relative flex flex-col gap-1" tabIndex={0}>
        <div className="text-[11px] font-bold uppercase tracking-eyebrow text-stop-700 underline decoration-dotted underline-offset-4">
          Capacity
        </div>
        <div className="font-display text-[18px] font-semibold text-stop-700">No beds</div>
        {etaBadge}
        <SignalSourceRow
          source={sourceLabel}
          sourceKey={sourceKey}
          observedAt={observedAt}
          confidencePct={confidencePct}
          tone="stop"
        />
        {checkBtn}
        {popover}
      </div>
    );
  }
  return (
    <div className="group relative flex flex-col gap-1" tabIndex={0}>
      <div className="text-[11px] font-bold uppercase tracking-eyebrow text-warn-700 underline decoration-dotted underline-offset-4">
        Capacity
      </div>
      <div className="font-display text-[18px] font-semibold text-warn-700">Confirm</div>
      <span className="text-[11px] text-warn-700">call to confirm</span>
      {etaBadge}
      <SignalSourceRow
        source={sourceLabel}
        sourceKey={sourceKey}
        observedAt={observedAt}
        confidencePct={confidencePct}
        tone="warn"
      />
      {checkBtn}
      {popover}
    </div>
  );
}

function CapacityDetailsTooltip({
  candidate: c,
  sourceLabel,
  confidencePct,
}: {
  candidate: RankedCandidate;
  sourceLabel: string;
  confidencePct: number;
}) {
  const turns = c.capacityTranscript ?? [];
  const freshness = c.capacityObservedAt ? formatRelativeFreshness(c.capacityObservedAt) : null;
  const waitText =
    typeof c.capacityEtaMinutes === "number"
      ? `~${c.capacityEtaMinutes} min`
      : c.capacityAvailable === "full"
        ? "Diversion / no ETA"
        : "Not reported";

  return (
    <div
      role="tooltip"
      className="pointer-events-auto absolute left-0 top-full z-40 hidden w-80 max-w-[calc(100vw-2rem)] pt-2 opacity-0 transition-opacity duration-150 group-hover:block group-hover:opacity-100 group-focus-within:block group-focus-within:opacity-100 sm:w-96"
    >
      <div className="rounded-xl border border-ink-200 bg-white p-3.5 text-left shadow-xl">
        <div className="flex items-center justify-between gap-2 border-b border-ink-100 pb-2">
          <span className="text-[11px] font-bold uppercase tracking-eyebrow text-ink-500">
            Capacity &amp; Call Details
          </span>
          <span className="rounded-full bg-nav-50 px-2 py-0.5 text-[11px] font-semibold text-nav-800">
            Intake wait: {waitText}
          </span>
        </div>

        <dl className="mt-2.5 space-y-1 text-[11px] text-ink-600">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-400">Estimated intake wait</dt>
            <dd className="font-semibold text-ink-900 tabular-nums">{waitText}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-400">Signal source</dt>
            <dd className="font-medium text-ink-800">
              {sourceLabel} ({confidencePct}%){freshness ? ` · ${freshness}` : ""}
            </dd>
          </div>
          {c.capacityCoordinator && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-400">Answered by</dt>
              <dd className="font-medium text-ink-800">{c.capacityCoordinator}</dd>
            </div>
          )}
        </dl>

        {c.capacityUnitNote && (
          <div className="mt-2 rounded-lg border border-ink-100 bg-canvas-50 px-2.5 py-2 text-[11px] leading-relaxed text-ink-700">
            {c.capacityUnitNote}
          </div>
        )}

        <div className="mt-2.5 border-t border-ink-100 pt-2">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-400">
              Call Transcript ({turns.length})
            </span>
          </div>
          {turns.length > 0 ? (
            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {turns.map((turn, idx) => {
                const isAgent = turn.speaker === "agent";
                return (
                  <div
                    key={`${turn.speaker}-${idx}`}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] leading-snug ${
                      isAgent
                        ? "border border-ink-100 bg-canvas-50 text-ink-700"
                        : "border border-go-200 bg-go-50/70 text-ink-900"
                    }`}
                  >
                    <div className="text-[9px] font-bold uppercase tracking-eyebrow text-ink-500">
                      {turn.speakerLabel}
                    </div>
                    <div className="mt-0.5">{turn.text}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-ink-400">
              No call transcript recorded yet. Click <span className="font-semibold">Re-check beds (Call)</span> to run a check and view the full transcript.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function CapabilityScoreStat({ candidate: c }: { candidate: RankedCandidate }) {
  const breakdown = c.scoreBreakdown;
  const matchedRules = breakdown?.items.filter((i) => i.category === "clinical_rule" && i.matched) ?? [];
  const unmetRules = breakdown?.items.filter((i) => i.category === "clinical_rule" && !i.matched) ?? [];
  const capItems = breakdown?.items.filter((i) => i.category === "facility_capability") ?? [];
  const penaltyItems = breakdown?.items.filter((i) => i.category === "penalty") ?? [];
  const compositeScore = c.capabilityScore * 100 - c.transportMinutes;

  return (
    <div className="group relative flex flex-col gap-1" tabIndex={0}>
      <div className="text-[11px] font-bold uppercase tracking-eyebrow text-ink-400 underline decoration-dotted underline-offset-4">
        Score
      </div>
      <Stat value={c.capabilityScore} />
      <span className="text-[11px] text-ink-400">ABA + capability</span>

      <div
        role="tooltip"
        className="pointer-events-auto absolute right-0 top-full z-40 hidden w-80 max-w-[calc(100vw-2rem)] pt-2 opacity-0 transition-opacity duration-150 group-hover:block group-hover:opacity-100 group-focus-within:block group-focus-within:opacity-100 sm:w-96"
      >
        <div className="rounded-xl border border-ink-200 bg-white p-3.5 text-left shadow-xl">
          <div className="flex items-center justify-between gap-2 border-b border-ink-100 pb-2">
            <span className="text-[11px] font-bold uppercase tracking-eyebrow text-ink-500">
              Score Breakdown
            </span>
            <span className="font-display text-[13px] font-semibold tabular-nums text-ink-900">
              {c.capabilityScore} pts
            </span>
          </div>

          {breakdown ? (
            <div className="mt-2.5 max-h-64 space-y-2.5 overflow-y-auto pr-1 text-[11px]">
              <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-ink-100 bg-canvas-50 p-2 text-center">
                <div>
                  <div className="text-[9px] font-bold uppercase tracking-eyebrow text-ink-400">Clinical Rules</div>
                  <div className="font-semibold tabular-nums text-ink-900">+{breakdown.rulePoints}</div>
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase tracking-eyebrow text-ink-400">Facility Tags</div>
                  <div className="font-semibold tabular-nums text-ink-900">+{breakdown.capabilityPoints}</div>
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase tracking-eyebrow text-ink-400">Penalty</div>
                  <div className="font-semibold tabular-nums text-ink-900">{breakdown.penaltyPoints}</div>
                </div>
              </div>

              <div>
                <div className="mb-1 text-[10px] font-bold uppercase tracking-eyebrow text-ink-400">
                  Clinical &amp; ABA Rule Hits ({matchedRules.length})
                </div>
                {matchedRules.length > 0 ? (
                  <div className="space-y-1">
                    {matchedRules.map((item, i) => (
                      <div key={`rule-${i}`} className="flex items-start justify-between gap-2 text-ink-700">
                        <span>{item.label}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-go-700">+{item.points}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-ink-400">No case-specific rule bonuses matched.</div>
                )}
                {unmetRules.length > 0 && (
                  <div className="mt-1.5 space-y-1 border-t border-ink-100/70 pt-1.5">
                    {unmetRules.map((item, i) => (
                      <div key={`unmet-${i}`} className="flex items-start justify-between gap-2 text-ink-400">
                        <span>{item.label} (lacks {item.tag?.replace(/_/g, " ")})</span>
                        <span className="shrink-0 tabular-nums">+0</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-ink-100 pt-2">
                <div className="mb-1 text-[10px] font-bold uppercase tracking-eyebrow text-ink-400">
                  Hospital Capability Weighting
                </div>
                <div className="space-y-1">
                  {capItems.map((item, i) => (
                    <div
                      key={`cap-${i}`}
                      className={`flex items-center justify-between gap-2 ${
                        item.matched ? "text-ink-700" : "text-ink-400"
                      }`}
                    >
                      <span>{item.label}</span>
                      <span
                        className={`shrink-0 font-semibold tabular-nums ${
                          item.matched ? "text-go-700" : "text-ink-400"
                        }`}
                      >
                        {item.matched ? `+${item.points}` : "+0"}
                      </span>
                    </div>
                  ))}
                  {penaltyItems.map((item, i) => (
                    <div key={`pen-${i}`} className="flex items-center justify-between gap-2 text-stop-700">
                      <span>{item.label}</span>
                      <span className="shrink-0 font-semibold tabular-nums">{item.points}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-2.5 space-y-1.5 text-[11px] text-ink-600">
              <p>
                Sum of matched ABA referral rule weights plus hospital capability bonuses (ABA Burn +10, Pediatric Burn +6, Level 1 Trauma +4, HEMS +2).
              </p>
              {c.reasoning && (
                <div className="rounded-lg border border-ink-100 bg-canvas-50 px-2.5 py-2 text-ink-700">
                  {c.reasoning}
                </div>
              )}
            </div>
          )}

          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-ink-100 pt-2 text-[10px] text-ink-500">
            <span>Rank composite: ({c.capabilityScore} × 100) − {c.transportMinutes} min</span>
            <span className="font-semibold tabular-nums text-ink-800">{compositeScore.toLocaleString()}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// Spec §3.3 — dispatcher needs to see where a capacity signal came from
// (State dashboard API / TinyFish / Retell / Cache). Tiny two-line block
// slotted at the bottom of any capacity cell; tone matches the parent.
//
// When `observedAt` is present the row also surfaces a "refreshed N min ago"
// subline so dispatchers can tell at a glance whether the signal is fresh
// within the 30-min TTL. For TinyFish rows we add a small "source refreshes
// daily" hint because e.g. the WI DHS dashboard only updates once per weekday
// at 10am CDT — the scrape timestamp is newer than the underlying data.
function SignalSourceRow({
  source,
  sourceKey,
  observedAt,
  confidencePct,
  tone,
}: {
  source: string;
  sourceKey?: string;
  observedAt?: string;
  confidencePct?: number;
  tone: "go" | "warn" | "stop";
}) {
  const toneClass =
    tone === "go" ? "text-go-700/80" : tone === "stop" ? "text-stop-700/80" : "text-warn-700/80";
  const isTinyFish = sourceKey === "tinyfish";
  return (
    <div className={`mt-1 border-t border-ink-100/60 pt-1 text-[10px] leading-tight ${toneClass}`}>
      <div>
        <span className="font-semibold uppercase tracking-eyebrow">Signal:</span> {source}
      </div>
      {isTinyFish && (
        <div className="opacity-80">Source dashboard refreshes daily (WI DHS, 10am CT weekdays)</div>
      )}
      {typeof confidencePct === "number" && (
        <div>
          <span className="font-semibold uppercase tracking-eyebrow">Confidence:</span>{" "}
          <span className="tabular-nums">{confidencePct}%</span>
        </div>
      )}
    </div>
  );
}

// Humanized "N min / hr / day ago" for the signal freshness subline. Kept
// simple — seconds collapse to "just now", >24h collapses to days to keep
// the row short. Returns null for missing / invalid input.
function formatRelativeFreshness(iso: string): string | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const secs = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (secs < 45) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? "" : "s"} ago`;
  const days = Math.round(hrs / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

// Spec §4 "Output States" chip — tells the dispatcher why the ranker
// picked (or rejected) air without making them read the reasoning blob.
function AirStateChip({
  breakdown,
  transportMode,
}: {
  breakdown: TransportBreakdown | undefined;
  transportMode: "ground" | "air";
}) {
  const { state, reason } = deriveAirState(breakdown, transportMode);
  const label = AIR_STATE_LABEL[state] ?? state;
  // Color follows intent: green for ground/adequate, emergency red when
  // air is the pick, warn-amber for the four "blocked" / "not worth"
  // states so the eye scans them as action-required.
  const tone =
    state === "air_recommended"
      ? "bg-emergency-50 text-emergency-800 border-emergency-200"
      : state === "ground_recommended"
        ? "bg-go-50/70 text-go-800 border-go-200"
        : "bg-warn-50 text-warn-800 border-warn-200";
  return (
    <div className={`mt-4 rounded-lg border px-3 py-2 text-[12px] ${tone}`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-[10px] font-bold uppercase tracking-eyebrow">Mode state</span>
        <span className="font-semibold">{label}</span>
      </div>
      <p className="mt-0.5 leading-snug">{reason}</p>
    </div>
  );
}

// Spec §4 required caveat. Compact footnote variant used under the air
// transport stat or above the backup list.
function AirModeCaveat({ className = "" }: { className?: string }) {
  return (
    <p className={`text-[11px] leading-relaxed text-ink-500 ${className}`}>
      <span className="font-semibold text-ink-600">Air transport caveat:</span> {AIR_MODE_CAVEAT}
    </p>
  );
}

function VoicePanel({
  docs,
  loading,
  regenerating,
}: {
  docs: DocumentsResponse | null;
  loading: boolean;
  regenerating: boolean;
}) {
  if (loading && !docs) {
    return (
      <div className="flex items-center gap-3 rounded-clinical border border-ink-100 bg-white/60 px-4 py-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emergency-50 text-emergency-600">
          <PlayIcon className="h-4 w-4" />
        </div>
        <div>
          <div className="text-[13px] font-semibold text-ink-900">
            {regenerating ? "Regenerating voice briefing…" : "Generating voice briefing…"}
          </div>
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-500">
            <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-emergency-500" />
            ElevenLabs narration + transfer packet
          </div>
        </div>
      </div>
    );
  }
  if (!docs) {
    return (
      <div className="flex items-center gap-3 rounded-clinical border border-dashed border-ink-100 bg-white/40 px-4 py-3 text-[12px] text-ink-400">
        Voice briefing will appear here when documents are generated.
      </div>
    );
  }
  const audioUrl = docs.voice?.presignedUrl;
  const audioError = docs.voice?.error;
  const pdfError = docs.pdf?.error;
  return (
    <div className="rounded-clinical border border-ink-100 bg-white px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emergency-600 text-white">
          <PlayIcon className="h-4 w-4" />
        </div>
        <div className="flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="font-display text-[13px] font-semibold text-ink-900">Voice briefing</div>
            {docs.voice?.script && (
              <details className="text-[11px] text-ink-500">
                <summary className="cursor-pointer hover:text-ink-900">transcript</summary>
                <p className="mt-1 max-w-md whitespace-pre-wrap rounded bg-canvas-50 p-2 text-[11px] text-ink-700">
                  {docs.voice.script}
                </p>
              </details>
            )}
          </div>
          {audioUrl ? (
            <audio controls autoPlay src={audioUrl} className="mt-1.5 h-9 w-full" />
          ) : audioError ? (
            <p className="mt-1 text-[12px] text-stop-700">Voice failed: {audioError.slice(0, 120)}</p>
          ) : (
            <p className="mt-1 text-[11px] text-ink-500">Preparing narration…</p>
          )}
          {pdfError && <p className="mt-1 text-[11px] text-stop-700">PDF failed: {pdfError.slice(0, 80)}</p>}
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------
// Secondary / "backup" candidate — more compact, still shows the core
// signals (transport, capacity, score) and lets the physician override.
// -----------------------------------------------------------------------
function BackupCard({
  candidate: c,
  rank,
  patientCount,
  confirmedHospitalId,
  transferred,
  confirmBusy,
  onCheckCapacity,
  onConfirm,
  onBeginMnTransfer,
}: {
  candidate: RankedCandidate;
  rank: number;
  patientCount: number;
  confirmedHospitalId: string | null;
  transferred: boolean;
  confirmBusy: boolean;
  onCheckCapacity: () => void;
  onConfirm: (hospitalId: string, mode: "ground" | "air") => void;
  onBeginMnTransfer: (c: RankedCandidate) => void;
}) {
  const [mode, setMode] = useState<"ground" | "air">(c.transportMode);
  const isConfirmed = confirmedHospitalId === c.hospitalId;
  const isDimmed = confirmedHospitalId !== null && !isConfirmed;
  const bd = c.transportBreakdown;
  const groundMinutes = minutesForMode(c, "ground");
  const airMinutes = minutesForMode(c, "air");
  const displayedMinutes = mode === "air" ? airMinutes : groundMinutes;
  const groundKnownUnavailable = groundMinutes === null;
  const airKnownUnavailable = airMinutes === null;
  const capabilities = derivedCapabilities(c);
  const groundMiles = bd?.groundMiles ?? null;
  const airDistanceNm = bd?.airDistanceNm ?? null;
  const displayedSub =
    mode === "air"
      ? typeof airDistanceNm === "number"
        ? bd?.airSubmode === "fixed_wing"
          ? `${airDistanceNm} nm · Fixed-wing`
          : bd?.airSubmode === "rotor_wing"
            ? `${airDistanceNm} nm · HEMS`
            : `${airDistanceNm} nm`
        : null
      : typeof groundMiles === "number"
        ? `${groundMiles} mi`
        : null;
  const confidencePct = Math.round((c.capacityConfidence ?? 0) * 100);
  const signal = signalSourceLabel(c.capacitySource);
  const signalIsTinyFish = c.capacitySource === "tinyfish";

  return (
    <Card
      padding="md"
      className={`${isConfirmed ? "border-go-300 ring-2 ring-go-200" : ""} ${isDimmed ? "opacity-55" : ""}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-900 font-display text-[13px] font-semibold text-white">
            {rank + 1}
          </div>
          <div>
            <h4 className="font-display text-[17px] font-semibold leading-tight text-ink-900">
              {c.name}
            </h4>
            {(c.city || c.state) && (
              <div className="mt-0.5 text-[12px] text-ink-500">{[c.city, c.state].filter(Boolean).join(", ")}</div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <SmallCapacityBadge cand={c} patientCount={patientCount} />
              <TransportPill
                mode={mode}
                submode={mode === "air" ? bd?.airSubmode : undefined}
                minutes={displayedMinutes}
                knownUnavailable={mode === "air" ? airKnownUnavailable : groundKnownUnavailable}
              />
              <Badge tone="neutral" size="sm" title="Capability score">
                score {c.capabilityScore}
              </Badge>
              <button
                type="button"
                onClick={onCheckCapacity}
                className="inline-flex items-center gap-1 rounded-full border border-ink-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-ink-700 hover:border-emergency-300 hover:bg-emergency-50/50 hover:text-emergency-800"
              >
                <PhoneIcon className="h-3 w-3 text-emergency-600" />
                Check beds
              </button>
              {isConfirmed && (
                <Badge tone="go" size="sm" icon={<CheckIcon className="h-3 w-3" />}>
                  Plan confirmed
                </Badge>
              )}
            </div>
            {/* Spec §3.3 parity — expose the same capability chips the
                primary card shows, so backups aren't mystery options. */}
            {capabilities.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {capabilities.map((cap) => (
                  <Badge key={cap.label} tone={cap.tone} size="sm">
                    {cap.label}
                  </Badge>
                ))}
              </div>
            )}
            {/* Ground miles / air nm + routing source on a micro-row. */}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-ink-500">
              {displayedSub && <span className="tabular-nums">{displayedSub}</span>}
              {mode === "ground" && bd?.routingSource && (
                bd.routingSource === "Haversine" ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border border-warn-200 bg-warn-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-eyebrow text-warn-800"
                    title="Estimated via 1.28× Haversine road-factor fallback"
                  >
                    Fallback · Haversine
                  </span>
                ) : (
                  <span className="font-semibold uppercase tracking-eyebrow">
                    {bd.routingSource}
                  </span>
                )
              )}
              <span>
                <span className="font-semibold uppercase tracking-eyebrow">Signal:</span> {signal}
              </span>
              <span className="tabular-nums">
                <span className="font-semibold uppercase tracking-eyebrow">Confidence:</span>{" "}
                {confidencePct}%
              </span>
            </div>
            {signalIsTinyFish && (
              <div className="mt-0.5 text-[10px] leading-tight text-ink-400">
                Source dashboard refreshes daily (WI DHS, 10am CT weekdays)
              </div>
            )}
          </div>
        </div>
      </div>

      {c.reasoning && (
        <p className="mt-3 text-[13px] leading-relaxed text-ink-700">{c.reasoning}</p>
      )}

      {!transferred && !confirmedHospitalId && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3">
          <div className="inline-flex rounded-lg border border-ink-100 bg-canvas-50 p-0.5 text-[12px]">
            <ModeBtn
              active={mode === "ground"}
              disabled={groundKnownUnavailable}
              recommended={c.transportMode === "ground"}
              onClick={() => setMode("ground")}
            >
              <TruckIcon className="mr-1 h-3.5 w-3.5" />
              Ground
            </ModeBtn>
            <ModeBtn
              active={mode === "air"}
              disabled={airKnownUnavailable}
              recommended={c.transportMode === "air"}
              onClick={() => setMode("air")}
            >
              <PlaneIcon className="mr-1 h-3.5 w-3.5" />
              Air
            </ModeBtn>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={confirmBusy}
            onClick={() => onConfirm(c.hospitalId, mode)}
            trailingIcon={<ArrowRightIcon className="h-3.5 w-3.5" />}
          >
            {confirmBusy ? "Confirming…" : "Confirm this plan"}
          </Button>
        </div>
      )}

      {!transferred && (
        <div className="mt-3 border-t border-ink-100 pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onBeginMnTransfer(withTransportMode(c, mode))}
            trailingIcon={<ArrowRightIcon className="h-3.5 w-3.5" />}
          >
            Transfer paperwork ({getTemplateById(recommendTemplateForHospital({
              hospitalId: c.hospitalId,
              name: c.name,
              city: c.city,
              state: c.state,
            })).shortLabel})
          </Button>
        </div>
      )}
    </Card>
  );
}

function ModeBtn({
  active,
  disabled,
  recommended,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  recommended?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const title = disabled
    ? "mode reported unavailable (HEMS coverage / weather / OSRM)"
    : recommended
      ? "BurnRoute recommends this mode"
      : "override — physician selects alternate mode";
  // Recommended + selected → filled emergency pill (unmistakable).
  // Recommended + not selected → subtle emergency tint so clinicians see
  // which direction the ranker is pointing without hiding the override path.
  const stateClasses = active
    ? recommended
      ? "bg-emergency-600 text-white shadow-sm"
      : "bg-white text-ink-900 shadow-sm"
    : recommended
      ? "text-emergency-700 hover:text-emergency-800"
      : "text-ink-500 hover:text-ink-800";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`relative inline-flex min-h-[32px] items-center rounded-md px-2.5 font-semibold capitalize transition ${stateClasses} ${disabled ? "cursor-not-allowed opacity-40" : ""
        }`}
    >
      {children}
      {recommended && !disabled && !active && (
        <span
          aria-hidden
          className="absolute -top-1 -right-1 inline-flex h-2 w-2 rounded-full bg-emergency-500 ring-2 ring-white"
        />
      )}
    </button>
  );
}

function TransportPill({
  mode,
  submode,
  minutes,
  knownUnavailable,
}: {
  mode: "ground" | "air";
  submode?: "rotor_wing" | "fixed_wing";
  minutes: number | null;
  knownUnavailable: boolean;
}) {
  const modeLabel =
    mode === "air"
      ? submode === "fixed_wing"
        ? "fixed-wing"
        : submode === "rotor_wing"
          ? "HEMS"
          : "air"
      : "ground";
  if (knownUnavailable) {
    return (
      <Badge tone="stop" size="sm">
        {mode} NA
      </Badge>
    );
  }
  if (minutes === null) {
    return (
      <Badge tone="neutral" size="sm" icon={<ClockIcon className="h-3 w-3" />}>
        {mode} ETA pending
      </Badge>
    );
  }
  return (
    <Badge tone="info" size="sm" icon={mode === "air" ? <PlaneIcon className="h-3 w-3" /> : <TruckIcon className="h-3 w-3" />}>
      {minutes} min {modeLabel}
    </Badge>
  );
}

function SmallCapacityBadge({ cand, patientCount }: { cand: RankedCandidate; patientCount: number }) {
  if (cand.capacityCallState === "calling") {
    return <LiveBadge tone="warn">Calling</LiveBadge>;
  }
  const beds = cand.bedsAvailable;
  if (typeof beds === "number") {
    const sufficient = cand.bedsSufficient !== false;
    return (
      <Badge tone={sufficient ? "go" : "stop"} size="sm">
        {beds} bed{beds === 1 ? "" : "s"}
        {patientCount > 1 && !sufficient ? ` / ${patientCount} needed` : ""}
      </Badge>
    );
  }
  if (cand.capacityAvailable === "available") {
    return (
      <Badge tone="go" size="sm">
        {Math.round((cand.capacityConfidence ?? 0) * 100)}% confidence
      </Badge>
    );
  }
  if (cand.capacityAvailable === "full") {
    return <Badge tone="stop" size="sm">No beds</Badge>;
  }
  if (cand.callToConfirm) {
    return <Badge tone="warn" size="sm">Call to confirm</Badge>;
  }
  return null;
}

// The 10 ABA referral criteria (paraphrased from
// data/aba-criteria/aba_referral_criteria.md) — surfaced in the expandable
// "What would warrant transfer?" section so clinicians reading an
// "optional transfer" banner can see the gate they missed.
const ABA_CRITERIA_SHORT: string[] = [
  "Partial-thickness burns >10% TBSA",
  "Burns involving face, hands, feet, genitalia, perineum, or major joints",
  "Full-thickness (third-degree) burns, any age",
  "Electrical burns (including lightning)",
  "Chemical burns",
  "Inhalation injury (suspected or confirmed)",
  "Preexisting medical disorders that could complicate management",
  "Concomitant trauma when the burn poses the greater risk",
  "Burned children at facilities without pediatric burn capability",
  "Burn injury requiring special social, emotional, or rehab needs",
];

// Banner shown when no ABA criterion fires — clarifies that the ranked
// list is a courtesy proximity recommendation, not a mandated transfer.
// Uses the nav (info) tone so it reads as guidance rather than an error.
function OptionalTransferBanner({ reason }: { reason: string }) {
  return (
    <Card className="border border-nav-200 bg-nav-50 text-nav-800" padding="md">
      <div className="flex items-start gap-3">
        <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="flex-1">
          <div className="font-display text-[14px] font-semibold">
            Optional transfer — ABA criteria not met
          </div>
          <div className="mt-0.5 text-[13px] opacity-90">{reason}</div>
          <details className="group mt-2">
            <summary className="cursor-pointer list-none text-[12px] font-medium text-nav-700 underline-offset-2 hover:underline">
              <span className="group-open:hidden">What would warrant transfer?</span>
              <span className="hidden group-open:inline">Hide ABA criteria</span>
            </summary>
            <ul className="mt-2 space-y-1 text-[12px] text-nav-800/90">
              {ABA_CRITERIA_SHORT.map((c) => (
                <li key={c} className="flex gap-2">
                  <span className="mt-[6px] inline-block h-1 w-1 shrink-0 rounded-full bg-nav-500" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </div>
    </Card>
  );
}

function tierBanner(tier: string): { title: string; body: string; className: string } | null {
  const letter = tier.charAt(0);
  if (letter === "B") {
    return {
      title: "No ideal match",
      body: "Closest capable facilities shown — call to confirm capacity before transfer.",
      className: "border border-warn-100 border-l-4 border-l-warn-600 !bg-warn-50 text-warn-800",
    };
  }
  if (letter === "C") {
    return {
      title: "Location only",
      body: "No clinical parameters provided. Ranked by proximity. Complete clinical fields to get a criteria-based match.",
      className: "border border-nav-100 border-l-4 border-l-nav-600 !bg-nav-50 text-nav-800",
    };
  }
  if (letter === "D") {
    return {
      title: "System degraded",
      body: "These are national reference centers — confirm capacity by phone before transfer.",
      className: "border border-stop-100 border-l-4 border-l-stop-600 !bg-stop-50 text-stop-800",
    };
  }
  return null;
}
