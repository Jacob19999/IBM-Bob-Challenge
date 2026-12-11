"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildCohortPrenotifScript,
  buildPrenotifScript,
  type CaseInput,
  type Mechanism,
  type PrenotifCaseFields,
  type PrenotifRagSummary,
} from "@triaggent/shared";
import type { ClinicalTriageBundle } from "@triaggent/clinical-rag/types";
import {
  AlertIcon,
  Badge,
  Button,
  CheckIcon,
  CloseIcon,
  LiveBadge,
  PhoneIcon,
  PlayIcon,
  SectionLabel,
} from "./ui";
import {
  loadCallDeliveryMode,
  loadJudgePhone,
  playRingbackTone,
  saveCallDeliveryMode,
  saveJudgePhone,
  speak,
  stopSpeaking,
  subscribeCallSettings,
  type CallDeliveryMode,
  type SpeechRole,
} from "./speech";

export type HospitalCallType = "capacity" | "prenotify" | "transfer_center";

export interface CallModalHospital {
  id: string;
  name: string;
  city?: string | null;
  state?: string | null;
  tierLabel?: string;
  capabilities?: string[];
  transportMinutes?: number;
  transportMode?: "ground" | "air";
  transferProtocol?: {
    acceptsCriteria?: string;
    requiredFields?: string[];
    sourceUrl?: string;
  };
}

export interface SimulatedCapacityUpdatePayload {
  hospitalId: string;
  hospitalName: string;
  tierLabel?: string;
  bedTypeLabel?: string;
  available: "available" | "full";
  bedsAvailable: number;
  pediatricBedsAvailable: number | null;
  etaMinutes: number | null;
  confidence: number;
  coordinatorName: string;
  coordinatorRole: string;
  unitNote: string;
  observedAt: string;
  expiresAt: string;
  transcriptTurns?: SimulatedCallTurnPayload[];
}

export interface SimulatedCallTurnPayload {
  speaker: "hospital" | "agent" | "clinician";
  speakerLabel: string;
  text: string;
  revealsCapacity?: boolean;
  guardrailTriggered?: boolean;
}

export interface PrenotifCompletePayload {
  retellCallId: string;
  sentAt: string;
  destinationKind: string;
  outcome?: string;
  coordinatorName?: string;
  turns?: SimulatedCallTurnPayload[];
}

export interface LoggedCallEntry {
  id: string;
  timestamp: string;
  callType: HospitalCallType;
  deliveryMode: CallDeliveryMode;
  hospitalId: string;
  hospitalName: string;
  coordinatorName?: string;
  summary: string;
  bedsAvailable?: number | null;
  available?: "available" | "full";
  etaMinutes?: number | null;
  outcome?: string;
}

interface VoiceCapabilitiesResponse {
  livePhoneCapacity: boolean;
  livePhonePrenotif: boolean;
  elevenLabsTts: boolean;
  graniteLlm: boolean;
  defaultOverrideConfigured: boolean;
}

type LineStatus = "ready" | "ringing" | "connected" | "polling" | "ended";

// Minimal Web Speech API typings (not in lib.dom)
interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const CALL_TYPE_TITLE: Record<HospitalCallType, string> = {
  capacity: "Bed Capacity Checkup Call",
  prenotify: "Automated Pre-Notification Call",
  transfer_center: "Receiving Hospital Transfer Desk",
};

const CALLER_LABEL: Record<HospitalCallType, string> = {
  capacity: "Triaggent AI Capacity Agent",
  prenotify: "Triaggent Pre-Notification Agent",
  transfer_center: "Referring Physician / EMS",
};

function deriveClientTierLabel(h: CallModalHospital): string {
  if (h.tierLabel) return h.tierLabel;
  const caps = new Set(h.capabilities ?? []);
  const lower = h.name.toLowerCase();
  if (caps.has("aba_verified_burn") || lower.includes("burn center")) return "ABA Verified Burn Center";
  if (caps.has("pediatric_burn") || caps.has("pediatric_trauma_l1") || lower.includes("children")) {
    return "Pediatric Burn / PICU";
  }
  if (caps.has("level_1_trauma")) return "Level 1 Trauma Center";
  if (caps.has("level_2_trauma") || caps.has("pediatric_trauma_l2")) return "Level 2 Trauma Center";
  if (caps.has("level_3_trauma") || caps.has("pediatric_trauma_l3")) return "Level 3 Trauma Center";
  if (caps.has("level_4_trauma") || caps.has("level_5_trauma")) return "Level 4/5 Trauma Center";
  if (caps.has("critical_access") || lower.includes("critical access")) return "Critical Access Hospital";
  if (caps.has("emergency_department")) return "Community Emergency Dept";
  return "Receiving Center";
}

export function HospitalCallModal({
  open,
  embedded = false,
  onClose,
  callType: initialCallType,
  hospital,
  caseId,
  caseFields,
  caseInput,
  triageBundle,
  patientCount = 1,
  patientSummary,
  patients,
  sceneTotalPatients,
  initialDeliveryMode,
  initialJudgePhone,
  onDeliverySettingsChange,
  onCapacityUpdate,
  onPrenotifComplete,
  onCallLogged,
  onLiveCallStarted,
}: {
  open: boolean;
  embedded?: boolean;
  onClose?: () => void;
  callType: HospitalCallType;
  hospital: CallModalHospital;
  caseId: string;
  caseFields?: {
    ageYears: number;
    tbsaPercent: number;
    mechanism: Mechanism;
    additionalMechanisms?: Mechanism[];
    inhalationInjury: boolean;
    ragSummary?: PrenotifRagSummary;
  };
  caseInput?: Partial<CaseInput>;
  triageBundle?: ClinicalTriageBundle | null;
  patientCount?: number;
  patientSummary?: string;
  patients?: PrenotifCaseFields[];
  sceneTotalPatients?: number;
  initialDeliveryMode?: CallDeliveryMode;
  initialJudgePhone?: string;
  onDeliverySettingsChange?: (mode: CallDeliveryMode, phone: string) => void;
  onCapacityUpdate?: (update: SimulatedCapacityUpdatePayload) => void;
  onPrenotifComplete?: (payload: PrenotifCompletePayload) => void;
  onCallLogged?: (entry: LoggedCallEntry) => void;
  onLiveCallStarted?: (info: {
    retellCallId: string;
    hospitalId: string;
    hospitalName: string;
    callType: HospitalCallType;
  }) => void;
}) {
  const [callType, setCallType] = useState<HospitalCallType>(initialCallType);
  const [deliveryMode, setDeliveryMode] = useState<CallDeliveryMode>(
    () => initialDeliveryMode ?? loadCallDeliveryMode(),
  );
  const [judgePhone, setJudgePhone] = useState<string>(
    () => initialJudgePhone ?? loadJudgePhone(),
  );
  const [simSubMode, setSimSubMode] = useState<"auto" | "roleplay">("auto");
  const [scenario, setScenario] = useState<"random" | "available" | "tight" | "full">("random");
  const [simulateDeflection, setSimulateDeflection] = useState(false);

  const [capabilities, setCapabilities] = useState<VoiceCapabilitiesResponse | null>(null);
  const [lineStatus, setLineStatus] = useState<LineStatus>("ready");
  const [elapsed, setElapsed] = useState(0);
  const [audioMuted, setAudioMuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [turns, setTurns] = useState<SimulatedCallTurnPayload[]>([]);
  const [coordinator, setCoordinator] = useState<{ name: string; role: string } | null>(null);
  const [capacityResult, setCapacityResult] = useState<SimulatedCapacityUpdatePayload | null>(null);
  const [prenotifOutcome, setPrenotifOutcome] = useState<string | null>(null);
  const [liveCallMeta, setLiveCallMeta] = useState<{
    callId: string;
    maskedPhone?: string | null;
    retellCallId?: string;
    phase?: "active" | "analyzing";
  } | null>(null);

  // Interactive conversation / roleplay state
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [roleplayActive, setRoleplayActive] = useState(false);
  const [deflectedBefore, setDeflectedBefore] = useState(false);
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;
  const skipPlaybackRef = useRef(false);
  const cancelledRef = useRef(false);
  const startedAtRef = useRef<number>(0);
  const pollTimerRef = useRef<number | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const ringStopRef = useRef<(() => void) | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCallType(initialCallType);
  }, [initialCallType]);

  useEffect(() => {
    if (initialDeliveryMode) setDeliveryMode(initialDeliveryMode);
  }, [initialDeliveryMode]);

  useEffect(() => {
    if (typeof initialJudgePhone === "string" && initialJudgePhone !== judgePhone) {
      setJudgePhone(initialJudgePhone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialJudgePhone]);

  // Keep synced with global judge phone override changes across components
  useEffect(() => {
    return subscribeCallSettings(() => {
      setJudgePhone(loadJudgePhone());
      setDeliveryMode(loadCallDeliveryMode());
    });
  }, []);

  // Fetch voice capabilities once when opened
  useEffect(() => {
    if (!open && !embedded) return;
    let active = true;
    fetch("/api/voice/capabilities")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: VoiceCapabilitiesResponse | null) => {
        if (active && d) setCapabilities(d);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, embedded]);

  const resetCallState = useCallback(() => {
    cancelledRef.current = true;
    skipPlaybackRef.current = true;
    ringStopRef.current?.();
    ringStopRef.current = null;
    stopSpeaking();
    recRef.current?.abort();
    recRef.current = null;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setLineStatus("ready");
    setElapsed(0);
    setBusy(false);
    setError(null);
    setNotice(null);
    setTurns([]);
    setCoordinator(null);
    setCapacityResult(null);
    setPrenotifOutcome(null);
    setLiveCallMeta(null);
    setActiveCallId(null);
    setRoleplayActive(false);
    setDeflectedBefore(false);
    setListening(false);
    setMicError(null);
  }, []);

  // Cleanup any in-flight modal timer/audio if the dialog unmounts
  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      ringStopRef.current?.();
      stopSpeaking();
      recRef.current?.abort();
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  // Reset when modal closes or target hospital / callType changes
  useEffect(() => {
    if (!open && !embedded) {
      resetCallState();
      return;
    }
    resetCallState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hospital.id, callType]);

  // Elapsed timer when call is connected
  useEffect(() => {
    if (lineStatus !== "connected" && lineStatus !== "polling") return;
    if (!startedAtRef.current) startedAtRef.current = Date.now();
    const t = window.setInterval(() => {
      setElapsed(Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000)));
    }, 1000);
    return () => window.clearInterval(t);
  }, [lineStatus]);

  // Auto-scroll transcript
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  // Escape key closes modal
  useEffect(() => {
    if (!open || embedded || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        resetCallState();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, embedded, onClose, resetCallState]);

  const prenotifPreviewScript = useMemo(() => {
    const baseFields: PrenotifCaseFields = caseFields ?? {
      ageYears: 34,
      tbsaPercent: 24,
      mechanism: "flame",
      additionalMechanisms: [],
      inhalationInjury: false,
    };
    const hospObj = {
      name: hospital.name,
      transportMinutes: hospital.transportMinutes ?? 25,
      transportMode: hospital.transportMode ?? ("ground" as const),
      transferProtocol: hospital.transferProtocol,
    };
    if (patients && patients.length > 0) {
      return buildCohortPrenotifScript(
        patients,
        hospObj,
        "the referring facility",
        Math.max(sceneTotalPatients ?? patients.length, patients.length),
      );
    }
    return buildPrenotifScript(baseFields, hospObj, "the referring facility");
  }, [caseFields, hospital, patients, sceneTotalPatients]);

  const derivedPatientSummary = useMemo(() => {
    if (patientSummary?.trim()) return patientSummary.trim();
    if (!caseFields) return undefined;
    return `${caseFields.ageYears} year old, ${caseFields.tbsaPercent}% TBSA ${caseFields.mechanism}${caseFields.inhalationInjury ? ", inhalation suspected" : ""}`;
  }, [patientSummary, caseFields]);

  function updateDeliveryMode(next: CallDeliveryMode) {
    setDeliveryMode(next);
    saveCallDeliveryMode(next);
    onDeliverySettingsChange?.(next, judgePhone);
  }

  function updateJudgePhone(next: string) {
    setJudgePhone(next);
    saveJudgePhone(next);
    onDeliverySettingsChange?.(deliveryMode, next);
  }

  const playTurnsSequentially = useCallback(
    async (
      allTurns: SimulatedCallTurnPayload[],
      onRevealCapacity?: () => void,
    ) => {
      skipPlaybackRef.current = false;
      for (let i = 0; i < allTurns.length; i++) {
        if (cancelledRef.current) return;
        const turn = allTurns[i]!;
        setTurns((prev) => [...prev, turn]);
        if (turn.revealsCapacity) onRevealCapacity?.();

        if (!audioMutedRef.current && !skipPlaybackRef.current) {
          const role: SpeechRole =
            turn.speaker === "hospital"
              ? "hospital"
              : turn.speaker === "clinician"
                ? "clinician"
                : "agent";
          const h = await speak(turn.text, { role });
          await h.done;
        } else if (!skipPlaybackRef.current) {
          await new Promise((r) => setTimeout(r, 420));
        }
      }
    },
    [],
  );

  const speakSingleLine = useCallback(async (text: string, role: SpeechRole) => {
    if (audioMutedRef.current || cancelledRef.current) return;
    const h = await speak(text, { role });
    await h.done;
  }, []);

  const pollLiveCallStatus = useCallback(
    (retellCallId: string, hospitalId: string, hospitalName: string, activeType: HospitalCallType) => {
      const deadline = Date.now() + 180_000;
      const tick = async () => {
        if (cancelledRef.current) return;
        if (Date.now() > deadline) {
          if (!cancelledRef.current) {
            setNotice("Timed out waiting for post-call analysis. Check Regional Ops or retry.");
            setLineStatus("ended");
          }
          return;
        }
        try {
          const url = new URL("/api/voice/call-status", window.location.origin);
          url.searchParams.set("callId", retellCallId);
          url.searchParams.set("hospitalId", hospitalId);
          url.searchParams.set("hospitalName", hospitalName);
          url.searchParams.set("callType", activeType);
          url.searchParams.set("_t", String(Date.now()));
          const res = await fetch(url.toString(), { cache: "no-store" });
          if (res.ok) {
            const json = (await res.json()) as {
              status: "in_progress" | "analyzing" | "completed";
              outcome?: string;
              durationSeconds?: number | null;
              callSummary?: string | null;
              transcriptTurns?: SimulatedCallTurnPayload[];
              capacityUpdate?: SimulatedCapacityUpdatePayload;
              prenotifOutcome?: string;
            };
            if (cancelledRef.current) return;

            if (Array.isArray(json.transcriptTurns) && json.transcriptTurns.length > 0) {
              setTurns(json.transcriptTurns);
            }

            if (json.status === "analyzing") {
              setLiveCallMeta((prev) => (prev ? { ...prev, phase: "analyzing" } : prev));
              setNotice("Call ended — extracting bed capacity & transcript…");
            } else if (json.status === "completed") {
              if (json.capacityUpdate) {
                const enrichedUpdate: SimulatedCapacityUpdatePayload = {
                  ...json.capacityUpdate,
                  transcriptTurns: json.transcriptTurns,
                };
                setCapacityResult(enrichedUpdate);
                setCoordinator({
                  name: enrichedUpdate.coordinatorName,
                  role: enrichedUpdate.coordinatorRole,
                });
                onCapacityUpdate?.(enrichedUpdate);
                onCallLogged?.({
                  id: retellCallId,
                  timestamp: new Date().toISOString(),
                  callType: activeType,
                  deliveryMode: "dial_phone",
                  hospitalId,
                  hospitalName,
                  coordinatorName: json.capacityUpdate.coordinatorName,
                  summary:
                    json.capacityUpdate.available === "full"
                      ? "0 beds (Full / diversion)"
                      : `${json.capacityUpdate.bedsAvailable} bed(s) open · ${json.capacityUpdate.etaMinutes ?? "—"}m ETA`,
                  bedsAvailable: json.capacityUpdate.bedsAvailable,
                  available: json.capacityUpdate.available,
                  etaMinutes: json.capacityUpdate.etaMinutes,
                });
              }
              if (json.prenotifOutcome) {
                setPrenotifOutcome(json.prenotifOutcome);
                onPrenotifComplete?.({
                  retellCallId,
                  sentAt: new Date().toISOString(),
                  destinationKind: "judge_phone",
                  outcome: json.prenotifOutcome,
                  turns: json.transcriptTurns,
                });
                onCallLogged?.({
                  id: retellCallId,
                  timestamp: new Date().toISOString(),
                  callType: "prenotify",
                  deliveryMode: "dial_phone",
                  hospitalId,
                  hospitalName,
                  summary:
                    json.prenotifOutcome === "prenotif_deflected"
                      ? "Clinical Q deflected → Acknowledged"
                      : `Phone pre-notification (${json.prenotifOutcome})`,
                  outcome: json.prenotifOutcome,
                });
              }
              setNotice(json.callSummary ? `Call complete: ${json.callSummary}` : "Live phone call completed and saved.");
              setLineStatus("ended");
              return;
            }
          }
        } catch {
          /* continue polling */
        }
        pollTimerRef.current = window.setTimeout(() => void tick(), 2500);
      };
      pollTimerRef.current = window.setTimeout(() => void tick(), 2500);
    },
    [onCapacityUpdate, onCallLogged, onPrenotifComplete],
  );

  const startCall = useCallback(async () => {
    resetCallState();
    cancelledRef.current = false;
    setBusy(true);
    setError(null);
    setNotice(null);

    if (deliveryMode === "dial_phone" && !judgePhone.trim() && !capabilities?.defaultOverrideConfigured) {
      setError("Enter your phone number above to receive a call, or switch to Website Call Simulator.");
      setBusy(false);
      return;
    }

    // Ringback sound for website simulation
    if (deliveryMode === "simulate_web") {
      setLineStatus("ringing");
      const ring = playRingbackTone(audioMutedRef.current ? 500 : 1400);
      ringStopRef.current = ring.stop;
      await ring.done;
      ringStopRef.current = null;
      if (cancelledRef.current) return;
    } else {
      setLineStatus("ringing");
    }

    startedAtRef.current = Date.now();

    try {
      // 1. Transfer Center Call — if Global Phone Override / dial_phone is active and Retell is live,
      // dial the judge's phone with the case summary; otherwise simulate the receiving hospital answering in browser.
      if (callType === "transfer_center") {
        if (deliveryMode === "dial_phone") {
          const res = await fetch("/api/capacity/check", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              caseId,
              hospitalId: hospital.id,
              hospitalName: hospital.name,
              deliveryMode: "dial_phone",
              judgePhone: judgePhone.trim() || undefined,
              callPurpose: "transfer_center",
              scenario: "random",
              patientSummary: derivedPatientSummary,
              patientCount,
              previousBeds: capacityResult?.bedsAvailable ?? null,
            }),
          });
          const json = (await res.json()) as {
            mode: string;
            callId: string;
            retellCallId?: string;
            maskedPhone?: string;
            reason?: string;
            capacityUpdate?: SimulatedCapacityUpdatePayload;
            turns?: SimulatedCallTurnPayload[];
            error?: string;
          };
          if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);

          if (json.mode === "live_retell" && json.retellCallId) {
            setActiveCallId(json.callId);
            setLineStatus("polling");
            setLiveCallMeta({
              callId: json.callId,
              maskedPhone: json.maskedPhone,
              retellCallId: json.retellCallId,
              phase: "active",
            });
            setNotice(
              `Dialing ${json.maskedPhone ?? "your phone"} via Retell AI for ${hospital.name}${derivedPatientSummary ? ` (${derivedPatientSummary})` : ""}. Answer to speak with the triage agent — the capacity board will update as soon as you hang up.`,
            );
            setBusy(false);
            onLiveCallStarted?.({
              retellCallId: json.retellCallId,
              hospitalId: hospital.id,
              hospitalName: hospital.name,
              callType: "transfer_center",
            });
            pollLiveCallStatus(json.retellCallId, hospital.id, hospital.name, "transfer_center");
            return;
          }
          if (json.reason) setNotice(json.reason);
        }

        const res = await fetch("/api/voice/hospital-sim", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            callRole: "transfer_center",
            action: "answer",
            caseId,
            hospitalId: hospital.id,
            hospitalName: hospital.name,
            patientSummary: derivedPatientSummary,
            patientCount,
          }),
        });
        const json = (await res.json()) as {
          callId?: string;
          coordinator?: { name: string; role: string };
          reply?: string;
          error?: string;
        };
        if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);

        setActiveCallId(json.callId ?? null);
        if (json.coordinator) setCoordinator(json.coordinator);
        setLineStatus("connected");
        setRoleplayActive(true);
        const answerText = json.reply ?? `${hospital.name} transfer desk speaking.`;
        const firstTurn: SimulatedCallTurnPayload = {
          speaker: "hospital",
          speakerLabel: `${json.coordinator?.name ?? "Transfer Coordinator"} (${json.coordinator?.role ?? "Transfer Desk"} · ${hospital.name})`,
          text: answerText,
        };
        setTurns([firstTurn]);
        setBusy(false);
        await speakSingleLine(answerText, "hospital");
        return;
      }

      // 2. Bed Capacity Checkup
      if (callType === "capacity") {
        const isRoleplay = deliveryMode === "simulate_web" && simSubMode === "roleplay";
        const res = await fetch("/api/capacity/check", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            caseId,
            hospitalId: hospital.id,
            hospitalName: hospital.name,
            deliveryMode,
            judgePhone: deliveryMode === "dial_phone" ? judgePhone.trim() : undefined,
            hospitalRoleplay: isRoleplay,
            callPurpose: "capacity",
            scenario,
            patientSummary: derivedPatientSummary,
            patientCount,
            previousBeds: capacityResult?.bedsAvailable ?? null,
          }),
        });
        const json = (await res.json()) as {
          mode: string;
          callId: string;
          retellCallId?: string;
          maskedPhone?: string;
          reason?: string;
          openingAgentLine?: string;
          capacityUpdate?: SimulatedCapacityUpdatePayload;
          turns?: SimulatedCallTurnPayload[];
          error?: string;
        };
        if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);

        setActiveCallId(json.callId);

        if (json.mode === "live_retell") {
          setLineStatus("polling");
          setLiveCallMeta({
            callId: json.callId,
            maskedPhone: json.maskedPhone,
            retellCallId: json.retellCallId,
            phase: "active",
          });
          setNotice(
            `Dialing ${json.maskedPhone ?? "your phone"} via Retell AI. Answer to act as ${hospital.name}'s transfer coordinator — the routing card and transcript will update automatically when you hang up.`,
          );
          setBusy(false);
          if (json.retellCallId) {
            onLiveCallStarted?.({
              retellCallId: json.retellCallId,
              hospitalId: hospital.id,
              hospitalName: hospital.name,
              callType: "capacity",
            });
            pollLiveCallStatus(json.retellCallId, hospital.id, hospital.name, "capacity");
          }
          return;
        }

        if (json.mode === "roleplay_ready" && json.openingAgentLine) {
          setLineStatus("connected");
          setRoleplayActive(true);
          const openTurn: SimulatedCallTurnPayload = {
            speaker: "agent",
            speakerLabel: "Triaggent AI Capacity Agent",
            text: json.openingAgentLine,
          };
          setTurns([openTurn]);
          setBusy(false);
          await speakSingleLine(json.openingAgentLine, "agent");
          return;
        }

        if (json.reason) setNotice(json.reason);
        setLineStatus("connected");
        if (json.capacityUpdate) {
          setCoordinator({
            name: json.capacityUpdate.coordinatorName,
            role: json.capacityUpdate.coordinatorRole,
          });
        }
        const simTurns = json.turns ?? [];
        setBusy(false);
        await playTurnsSequentially(simTurns, () => {
          if (json.capacityUpdate) {
            const enrichedUpdate: SimulatedCapacityUpdatePayload = {
              ...json.capacityUpdate,
              transcriptTurns: simTurns,
            };
            setCapacityResult(enrichedUpdate);
            onCapacityUpdate?.(enrichedUpdate);
          }
        });
        if (!cancelledRef.current && json.capacityUpdate) {
          const enrichedUpdate: SimulatedCapacityUpdatePayload = {
            ...json.capacityUpdate,
            transcriptTurns: simTurns,
          };
          setCapacityResult(enrichedUpdate);
          onCapacityUpdate?.(enrichedUpdate);
          onCallLogged?.({
            id: json.callId,
            timestamp: new Date().toISOString(),
            callType: "capacity",
            deliveryMode,
            hospitalId: hospital.id,
            hospitalName: hospital.name,
            coordinatorName: json.capacityUpdate.coordinatorName,
            summary:
              json.capacityUpdate.available === "full"
                ? "0 beds (Full / diversion)"
                : `${json.capacityUpdate.bedsAvailable} bed(s) open · ${json.capacityUpdate.etaMinutes ?? "—"}m ETA`,
            bedsAvailable: json.capacityUpdate.bedsAvailable,
            available: json.capacityUpdate.available,
            etaMinutes: json.capacityUpdate.etaMinutes,
          });
          setLineStatus("ended");
        }
        return;
      }

      // 3. Automated Pre-Notification
      const isRoleplay = deliveryMode === "simulate_web" && simSubMode === "roleplay";
      if (isRoleplay) {
        const callId = `sim_pn_${Date.now().toString(36)}`;
        setActiveCallId(callId);
        setLineStatus("connected");
        setRoleplayActive(true);
        const promptLine = `${prenotifPreviewScript} Did you hear the pre-notification?`;
        setTurns([
          {
            speaker: "agent",
            speakerLabel: "Triaggent Pre-Notification Agent",
            text: promptLine,
          },
        ]);
        setBusy(false);
        await speakSingleLine(promptLine, "agent");
        return;
      }

      const body = {
        caseId,
        hospitalId: hospital.id,
        hospitalName: hospital.name,
        transportMinutes: hospital.transportMinutes ?? 25,
        transportMode: hospital.transportMode ?? "ground",
        caseFields: caseFields ?? {
          ageYears: 34,
          tbsaPercent: 24,
          mechanism: "flame",
          additionalMechanisms: [],
          inhalationInjury: false,
        },
        transferProtocol: hospital.transferProtocol,
        triageBundle: triageBundle ?? undefined,
        caseInput: caseInput ?? undefined,
        patients: patients?.map((p) => ({
          ageYears: p.ageYears,
          tbsaPercent: p.tbsaPercent,
          mechanism: p.mechanism,
          additionalMechanisms: p.additionalMechanisms ?? [],
          inhalationInjury: p.inhalationInjury,
          ragSummary: p.ragSummary,
        })),
        sceneTotalPatients,
        deliveryMode,
        judgePhone: deliveryMode === "dial_phone" ? judgePhone.trim() : undefined,
        simulateDeflection,
      };
      const res = await fetch("/api/voice/prenotify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as {
        mode: string;
        callLogId?: string;
        retellCallId?: string;
        maskedPhone?: string | null;
        phoneFallbackReason?: string | null;
        destinationKind?: string;
        sentAt?: string;
        simulatedOutcome?: string;
        coordinator?: { name: string; role: string };
        turns?: SimulatedCallTurnPayload[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);

      if (json.mode === "live_retell") {
        setLineStatus("polling");
        setLiveCallMeta({
          callId: json.callLogId ?? "live",
          maskedPhone: json.maskedPhone,
          retellCallId: json.retellCallId,
          phase: "active",
        });
        setNotice(
          `Dialing ${json.maskedPhone ?? "your phone"} with the locked-down Triaggent Pre-Notification Agent.`,
        );
        onPrenotifComplete?.({
          retellCallId: json.retellCallId ?? json.callLogId ?? "live",
          sentAt: json.sentAt ?? new Date().toISOString(),
          destinationKind: json.destinationKind ?? "judge_phone",
        });
        setBusy(false);
        if (json.retellCallId) {
          onLiveCallStarted?.({
            retellCallId: json.retellCallId,
            hospitalId: hospital.id,
            hospitalName: hospital.name,
            callType: "prenotify",
          });
          pollLiveCallStatus(json.retellCallId, hospital.id, hospital.name, "prenotify");
        }
        return;
      }

      if (json.phoneFallbackReason) setNotice(json.phoneFallbackReason);
      setLineStatus("connected");
      if (json.coordinator) setCoordinator(json.coordinator);
      setBusy(false);
      await playTurnsSequentially(json.turns ?? []);
      if (!cancelledRef.current) {
        const outcome = json.simulatedOutcome ?? "prenotif_acknowledged";
        setPrenotifOutcome(outcome);
        onPrenotifComplete?.({
          retellCallId: json.retellCallId ?? json.callLogId ?? "sim",
          sentAt: json.sentAt ?? new Date().toISOString(),
          destinationKind: json.destinationKind ?? "web_simulator",
          outcome,
          coordinatorName: json.coordinator?.name,
          turns: json.turns,
        });
        onCallLogged?.({
          id: json.callLogId ?? `pn_${Date.now()}`,
          timestamp: new Date().toISOString(),
          callType: "prenotify",
          deliveryMode,
          hospitalId: hospital.id,
          hospitalName: hospital.name,
          coordinatorName: json.coordinator?.name,
          summary:
            outcome === "prenotif_deflected"
              ? "Clinical Q deflected → Acknowledged"
              : "Pre-notification acknowledged",
          outcome,
        });
        setLineStatus("ended");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLineStatus("ready");
      setBusy(false);
    }
  }, [
    resetCallState,
    deliveryMode,
    judgePhone,
    capabilities,
    callType,
    caseId,
    hospital,
    derivedPatientSummary,
    patientCount,
    simSubMode,
    scenario,
    capacityResult?.bedsAvailable,
    speakSingleLine,
    pollLiveCallStatus,
    playTurnsSequentially,
    onCapacityUpdate,
    onLiveCallStarted,
    onCallLogged,
    prenotifPreviewScript,
    caseFields,
    triageBundle,
    caseInput,
    patients,
    sceneTotalPatients,
    simulateDeflection,
    onPrenotifComplete,
  ]);

  const sendInteractiveMessage = useCallback(
    async (rawText: string, forceRefreshCapacity = false) => {
      const text = rawText.trim();
      if (!text || busy) return;
      setBusy(true);
      setError(null);
      stopSpeaking();

      const speaker: SimulatedCallTurnPayload["speaker"] =
        callType === "transfer_center" ? "clinician" : "hospital";
      const speakerLabel =
        callType === "transfer_center"
          ? "Referring Clinician (You)"
          : `${hospital.name} Transfer Desk (You)`;

      const userTurn: SimulatedCallTurnPayload = { speaker, speakerLabel, text };
      const nextHistory = [...turns, userTurn];
      setTurns(nextHistory);
      setDraft("");

      try {
        const res = await fetch("/api/voice/hospital-sim", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            callRole: callType === "transfer_center" ? "transfer_center" : "judge_as_hospital",
            action: "message",
            purpose: callType === "prenotify" ? "prenotification" : "capacity",
            callId: activeCallId ?? undefined,
            caseId,
            hospitalId: hospital.id,
            hospitalName: hospital.name,
            patientSummary: derivedPatientSummary,
            patientCount,
            coordinator: coordinator ?? undefined,
            currentCapacity: capacityResult,
            history: nextHistory.map((t) => ({ speaker: t.speaker, text: t.text })),
            message: text,
            forceRefreshCapacity,
            deflectedBefore,
          }),
        });
        const json = (await res.json()) as {
          reply: string;
          coordinator?: { name: string; role: string };
          capacityUpdate?: SimulatedCapacityUpdatePayload | null;
          capacityUpdatedNow?: boolean;
          ended?: boolean;
          guardrailTriggered?: boolean;
          outcome?: string | null;
          error?: string;
        };
        if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);

        if (json.coordinator) setCoordinator(json.coordinator);
        if (json.guardrailTriggered) setDeflectedBefore(true);

        const aiSpeaker: SimulatedCallTurnPayload["speaker"] =
          callType === "transfer_center" ? "hospital" : "agent";
        const aiLabel =
          callType === "transfer_center"
            ? `${json.coordinator?.name ?? coordinator?.name ?? "Transfer Desk"} (${json.coordinator?.role ?? coordinator?.role ?? "RN"} · ${hospital.name})`
            : CALLER_LABEL[callType];

        const aiTurn: SimulatedCallTurnPayload = {
          speaker: aiSpeaker,
          speakerLabel: aiLabel,
          text: json.reply,
          revealsCapacity: Boolean(json.capacityUpdatedNow),
          guardrailTriggered: Boolean(json.guardrailTriggered),
        };
        setTurns((prev) => [...prev, aiTurn]);

        if (json.capacityUpdate && json.capacityUpdatedNow) {
          const enrichedUpdate: SimulatedCapacityUpdatePayload = {
            ...json.capacityUpdate,
            transcriptTurns: [...nextHistory, aiTurn],
          };
          setCapacityResult(enrichedUpdate);
          onCapacityUpdate?.(enrichedUpdate);
          onCallLogged?.({
            id: `${activeCallId ?? "sim"}_${Date.now()}`,
            timestamp: new Date().toISOString(),
            callType,
            deliveryMode: "simulate_web",
            hospitalId: hospital.id,
            hospitalName: hospital.name,
            coordinatorName: json.capacityUpdate.coordinatorName,
            summary:
              json.capacityUpdate.available === "full"
                ? "0 beds (Full / diversion)"
                : `${json.capacityUpdate.bedsAvailable} bed(s) open · ${json.capacityUpdate.etaMinutes ?? "—"}m ETA`,
            bedsAvailable: json.capacityUpdate.bedsAvailable,
            available: json.capacityUpdate.available,
            etaMinutes: json.capacityUpdate.etaMinutes,
          });
        }

        if (json.outcome) {
          setPrenotifOutcome(json.outcome);
          onPrenotifComplete?.({
            retellCallId: activeCallId ?? `sim_${Date.now()}`,
            sentAt: new Date().toISOString(),
            destinationKind: "judge_roleplay",
            outcome: json.outcome,
          });
          onCallLogged?.({
            id: activeCallId ?? `pn_${Date.now()}`,
            timestamp: new Date().toISOString(),
            callType: "prenotify",
            deliveryMode: "simulate_web",
            hospitalId: hospital.id,
            hospitalName: hospital.name,
            summary:
              json.outcome === "prenotif_deflected"
                ? "Clinical Q deflected → Acknowledged"
                : "Pre-notification acknowledged",
            outcome: json.outcome,
          });
        }

        setBusy(false);
        await speakSingleLine(json.reply, aiSpeaker === "hospital" ? "hospital" : "agent");

        if (json.ended) {
          setRoleplayActive(false);
          setLineStatus("ended");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setBusy(false);
      }
    },
    [
      busy,
      callType,
      hospital.id,
      hospital.name,
      turns,
      activeCallId,
      caseId,
      derivedPatientSummary,
      patientCount,
      coordinator,
      capacityResult,
      deflectedBefore,
      onCapacityUpdate,
      onCallLogged,
      onPrenotifComplete,
      speakSingleLine,
    ],
  );

  function toggleVoiceMic() {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setMicError("Voice recognition is not supported in this browser — type your message below.");
      return;
    }
    stopSpeaking();
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = "en-US";
    let finalText = "";
    rec.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        if (r.isFinal) finalText += r[0].transcript;
        else live += r[0].transcript;
      }
      setDraft(live || finalText);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setMicError("Microphone permission denied — type your reply below.");
      }
      setListening(false);
    };
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      const q = finalText.trim();
      if (q) void sendInteractiveMessage(q);
    };
    recRef.current = rec;
    setMicError(null);
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }

  function hangUp() {
    cancelledRef.current = true;
    skipPlaybackRef.current = true;
    ringStopRef.current?.();
    stopSpeaking();
    recRef.current?.abort();
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setRoleplayActive(false);
    setBusy(false);
    setLineStatus("ended");
  }

  if (!open && !embedded) return null;

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");
  const hospitalTierLabel = deriveClientTierLabel(hospital);
  const isPhoneLiveReady =
    callType === "prenotify"
      ? Boolean(capabilities?.livePhonePrenotif)
      : Boolean(capabilities?.livePhoneCapacity);

  const bodyContent = (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-ink-100 bg-canvas-50 px-5 py-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {lineStatus === "ringing" ? (
              <LiveBadge tone="warn">Ringing…</LiveBadge>
            ) : lineStatus === "connected" ? (
              <LiveBadge tone="go">Connected · {mm}:{ss}</LiveBadge>
            ) : lineStatus === "polling" ? (
              <LiveBadge tone="info">
                {liveCallMeta?.phase === "analyzing"
                  ? `Extracting capacity… · ${mm}:${ss}`
                  : `Live phone call · ${mm}:${ss}`}
              </LiveBadge>
            ) : lineStatus === "ended" ? (
              <Badge tone="neutral" size="sm">Call ended · {mm}:{ss}</Badge>
            ) : (
              <Badge tone="neutral" size="sm">Ready to place call</Badge>
            )}
            <Badge tone="emergency" size="sm">
              {callType === "capacity"
                ? "Bed Capacity Check"
                : callType === "prenotify"
                  ? "Pre-Notification"
                  : "Transfer Desk"}
            </Badge>
            <Badge tone="info" size="sm">{hospitalTierLabel}</Badge>
          </div>
          <h3 className="font-display text-[17px] font-semibold text-ink-900">
            {CALL_TYPE_TITLE[callType]}
          </h3>
          <div className="text-[12px] text-ink-500">
            {hospital.name}
            {hospital.city || hospital.state
              ? ` · ${[hospital.city, hospital.state].filter(Boolean).join(", ")}`
              : ""}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setAudioMuted((m) => {
                if (!m) stopSpeaking();
                return !m;
              });
            }}
            className="rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-700 hover:bg-ink-50"
          >
            {audioMuted ? "Unmute audio" : "Mute audio"}
          </button>
          {!embedded && onClose && (
            <button
              type="button"
              onClick={() => {
                resetCallState();
                onClose();
              }}
              aria-label="Close call simulator"
              className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Dual-Party Call Stage + Delivery Switcher */}
      <div className="space-y-3 border-b border-ink-100 bg-white px-5 py-3.5">
        <div className="grid gap-2.5 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <div className="rounded-xl border border-ink-100 bg-canvas-50 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-400">Caller</div>
            <div className="text-[13px] font-semibold text-ink-900">{CALLER_LABEL[callType]}</div>
          </div>
          <div className="hidden text-center font-mono text-[11px] font-semibold text-ink-400 sm:block">
            {lineStatus === "ringing"
              ? "··· ringing ···"
              : lineStatus === "connected" || lineStatus === "polling"
                ? "━━ live audio ━━"
                : "──"}
          </div>
          <div className="min-w-0 rounded-xl border border-ink-100 bg-canvas-50 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-400">
              Receiving Hospital
            </div>
            <div className="truncate text-[13px] font-semibold text-ink-900">{hospital.name}</div>
            <div className="truncate text-[11px] text-ink-500">{hospitalTierLabel}</div>
            {coordinator && (
              <div className="truncate text-[11px] text-go-700">
                Answered: {coordinator.name} ({coordinator.role})
              </div>
            )}
          </div>
        </div>

        {derivedPatientSummary && (
          <div className="rounded-xl border border-nav-200 bg-nav-50/70 px-3 py-2 text-[12px] text-nav-900">
            <span className="font-semibold">Case brief shared on call:</span> {derivedPatientSummary}
            {patientCount > 1 ? ` · ${patientCount} patients` : ""}
          </div>
        )}

        {/* Delivery mode switcher: Website Simulator vs Judge Phone */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-100 bg-canvas-50 p-2">
          <div className="inline-flex rounded-lg border border-ink-100 bg-white p-0.5 text-[12px]">
            <button
              type="button"
              onClick={() => updateDeliveryMode("simulate_web")}
              className={`min-h-[34px] rounded-md px-3 font-semibold transition ${
                deliveryMode === "simulate_web"
                  ? "bg-ink-900 text-white shadow-sm"
                  : "text-ink-600 hover:text-ink-900"
              }`}
            >
              Website Call Simulator
            </button>
            <button
              type="button"
              onClick={() => updateDeliveryMode("dial_phone")}
              className={`min-h-[34px] rounded-md px-3 font-semibold transition ${
                deliveryMode === "dial_phone"
                  ? "bg-emergency-600 text-white shadow-sm"
                  : "text-ink-600 hover:text-ink-900"
              }`}
            >
              Call My Phone
            </button>
          </div>
          <div className="text-[11px] text-ink-500">
            {deliveryMode === "simulate_web" ? (
              <span>Simulated receiving hospital answers live in browser</span>
            ) : isPhoneLiveReady ? (
              <span className="font-medium text-go-700">Retell PSTN live dialing ready</span>
            ) : (
              <span className="text-warn-700">
                Retell PSTN not configured — falls back cleanly to browser simulation
              </span>
            )}
          </div>
        </div>

        {/* Mode-specific configuration strip */}
        {deliveryMode === "dial_phone" ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="tel"
              value={judgePhone}
              onChange={(e) => updateJudgePhone(e.target.value)}
              placeholder="Enter judge phone (e.g. 612-555-0199 or +16125550199)"
              className="min-h-[40px] flex-1 rounded-xl border border-ink-200 px-3 text-[13px] focus:border-emergency-400 focus:outline-none"
            />
            {lineStatus === "ready" || lineStatus === "ended" ? (
              <Button
                type="button"
                variant="emergency"
                size="md"
                disabled={busy}
                leadingIcon={<PhoneIcon className="h-4 w-4" />}
                onClick={() => void startCall()}
              >
                {busy ? "Dialing…" : "Dial My Phone"}
              </Button>
            ) : (
              <Button type="button" variant="secondary" size="md" onClick={hangUp}>
                End Call
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {callType !== "transfer_center" && (
                <div className="inline-flex rounded-lg border border-ink-200 bg-white p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSimSubMode("auto")}
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      simSubMode === "auto" ? "bg-nav-600 text-white" : "text-ink-600"
                    }`}
                  >
                    Auto-Simulate Hospital
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimSubMode("roleplay")}
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      simSubMode === "roleplay" ? "bg-nav-600 text-white" : "text-ink-600"
                    }`}
                  >
                    Answer as Hospital
                  </button>
                </div>
              )}

              {callType === "capacity" && simSubMode === "auto" && (
                <select
                  aria-label="Bed availability scenario"
                  value={scenario}
                  onChange={(e) =>
                    setScenario(e.target.value as "random" | "available" | "tight" | "full")
                  }
                  className="min-h-[32px] rounded-lg border border-ink-200 bg-white px-2.5 text-[12px] font-medium text-ink-700"
                >
                  <option value="random">Random Realistic Update</option>
                  <option value="available">Available (2–5 beds)</option>
                  <option value="tight">Tight (1 bed)</option>
                  <option value="full">Full / Diversion (0 beds)</option>
                </select>
              )}

              {callType === "prenotify" && simSubMode === "auto" && (
                <label className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-700">
                  <input
                    type="checkbox"
                    checked={simulateDeflection}
                    onChange={(e) => setSimulateDeflection(e.target.checked)}
                  />
                  Test clinical-question guardrail
                </label>
              )}
            </div>

            <div className="flex items-center gap-2">
              {lineStatus === "ready" || lineStatus === "ended" ? (
                <Button
                  type="button"
                  variant="emergency"
                  size="md"
                  disabled={busy}
                  leadingIcon={<PhoneIcon className="h-4 w-4" />}
                  onClick={() => void startCall()}
                >
                  {lineStatus === "ended"
                    ? callType === "capacity"
                      ? "Run New Random Checkup"
                      : "Call Again"
                    : callType === "capacity"
                      ? "Start Capacity Checkup"
                      : callType === "prenotify"
                        ? "Start Pre-Notification Call"
                        : "Call Hospital Desk"}
                </Button>
              ) : (
                <>
                  {!roleplayActive && (
                    <button
                      type="button"
                      onClick={() => {
                        skipPlaybackRef.current = true;
                        stopSpeaking();
                      }}
                      className="rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-600 hover:bg-ink-50"
                    >
                      Skip audio
                    </button>
                  )}
                  <Button type="button" variant="secondary" size="md" onClick={hangUp}>
                    Hang up
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Notices & Errors */}
      {(error || notice) && (
        <div className="space-y-2 border-b border-ink-100 px-5 py-2.5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-stop-200 bg-stop-50 px-3 py-2 text-[12px] text-stop-800">
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-warn-200 bg-warn-50 px-3 py-2 text-[12px] text-warn-900">
              <span>{notice}</span>
              {lineStatus === "polling" && (
                <button
                  type="button"
                  onClick={() => {
                    resetCallState();
                    updateDeliveryMode("simulate_web");
                  }}
                  className="shrink-0 font-semibold underline"
                >
                  Switch to Simulator
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Live Transcript Area */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-2.5 overflow-y-auto bg-canvas-50/60 px-5 py-4"
        style={{ minHeight: embedded ? 260 : 220, maxHeight: embedded ? 440 : 340 }}
      >
        {turns.length === 0 && lineStatus === "ready" && (
          <div className="rounded-xl border border-dashed border-ink-200 bg-white p-4 text-[12px] leading-relaxed text-ink-600">
            {callType === "capacity" && (
              <>
                <strong className="font-semibold text-ink-900">How this works:</strong> Start a
                capacity checkup to hear {hospital.name} answer with a realistic, randomized bed
                capacity update (or choose <em>Answer as Hospital</em> to roleplay the transfer
                coordinator yourself, or <em>Call My Phone</em> to dial your number).
              </>
            )}
            {callType === "transfer_center" && (
              <>
                <strong className="font-semibold text-ink-900">Live Hospital Desk Simulation:</strong>{" "}
                Click <em>Call Hospital Desk</em> to ring {hospital.name}. A simulated burn transfer
                coordinator will answer live — ask for bed capacity, acceptance ETA, or fresh
                census updates by voice or text.
              </>
            )}
            {callType === "prenotify" && (
              <>
                <strong className="font-semibold text-ink-900">Deterministic Brief:</strong>{" "}
                &ldquo;{prenotifPreviewScript}&rdquo;
              </>
            )}
          </div>
        )}

        {turns.length === 0 && lineStatus === "ringing" && (
          <div className="flex items-center justify-center py-8 text-[13px] font-medium text-ink-500">
            Ringing {hospital.name} transfer desk…
          </div>
        )}

        {turns.length === 0 && lineStatus === "polling" && liveCallMeta && (
          <div className="rounded-xl border border-nav-200 bg-nav-50 p-4 text-[12px] text-nav-900">
            <div className="font-semibold">
              {liveCallMeta.phase === "analyzing"
                ? `Call ended with ${liveCallMeta.maskedPhone ?? "your phone"} — extracting bed update…`
                : `Outbound call placed to ${liveCallMeta.maskedPhone ?? "your phone"}`}
            </div>
            <div className="mt-1 text-nav-700">
              Call ID <span className="font-mono">{liveCallMeta.retellCallId ?? liveCallMeta.callId}</span> ·{" "}
              {liveCallMeta.phase === "analyzing"
                ? "Reading Retell post-call analysis & transcript…"
                : "Checking call status & transcript every 2.5s…"}
            </div>
          </div>
        )}

        {turns.map((t, idx) => {
          const isHospital = t.speaker === "hospital";
          return (
            <div key={idx} className={`flex ${isHospital ? "justify-start" : "justify-end"}`}>
              <div
                className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-sm ${
                  isHospital
                    ? t.revealsCapacity
                      ? "border border-go-200 bg-go-50 text-ink-900"
                      : "border border-ink-100 bg-white text-ink-900"
                    : t.guardrailTriggered
                      ? "border border-warn-300 bg-warn-50 text-warn-900"
                      : "bg-nav-600 text-white"
                }`}
              >
                <div
                  className={`mb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-eyebrow ${
                    isHospital
                      ? "text-ink-500"
                      : t.guardrailTriggered
                        ? "text-warn-800"
                        : "text-white/80"
                  }`}
                >
                  <span>{t.speakerLabel}</span>
                  {t.revealsCapacity && <Badge tone="go" size="sm">Capacity Update</Badge>}
                  {t.guardrailTriggered && <Badge tone="warn" size="sm">Guardrail Enforced</Badge>}
                </div>
                <div>{t.text}</div>
              </div>
            </div>
          );
        })}

        {busy && lineStatus === "connected" && (
          <div className="text-[12px] italic text-ink-500">Connecting response…</div>
        )}
      </div>

      {/* Structured Outcome Card */}
      {capacityResult && (
        <div className="border-t border-go-200 bg-go-50/70 px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <SectionLabel>Live Bed Capacity Update Saved</SectionLabel>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <span className="font-display text-[18px] font-semibold text-ink-900">
                  {capacityResult.available === "full" || capacityResult.bedsAvailable === 0
                    ? "0 beds open — Full / Diversion"
                    : `${capacityResult.bedsAvailable} open burn ${capacityResult.bedsAvailable === 1 ? "bed" : "beds"}`}
                </span>
                {typeof capacityResult.pediatricBedsAvailable === "number" && (
                  <Badge tone="info" size="sm">
                    {capacityResult.pediatricBedsAvailable} pediatric-ready
                  </Badge>
                )}
                {typeof capacityResult.etaMinutes === "number" && (
                  <Badge tone="go" size="sm">
                    ~{capacityResult.etaMinutes} min decision ETA
                  </Badge>
                )}
              </div>
              <div className="mt-1 text-[12px] text-ink-700">
                <strong className="font-semibold">{capacityResult.coordinatorName}</strong> (
                {capacityResult.coordinatorRole}): {capacityResult.unitNote}
              </div>
            </div>
            <Badge tone="go" size="sm" icon={<CheckIcon className="h-3 w-3" />}>
              Routing Board Updated
            </Badge>
          </div>
        </div>
      )}

      {prenotifOutcome && (
        <div className="border-t border-go-200 bg-go-50/70 px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-go-900">
            <div className="flex items-center gap-2 font-semibold">
              <CheckIcon className="h-4 w-4 text-go-700" />
              <span>
                {prenotifOutcome === "prenotif_deflected"
                  ? "Pre-notification acknowledged (clinical question safely deflected)"
                  : "Pre-notification acknowledged by receiving facility"}
              </span>
            </div>
            <Badge tone="go" size="sm">{prenotifOutcome}</Badge>
          </div>
        </div>
      )}

      {/* Interactive Input / Quick Chips when roleplay or transfer_center is live */}
      {roleplayActive && lineStatus === "connected" && (
        <div
          className="space-y-2 border-t border-ink-100 bg-white px-5 py-3"
          style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
        >
          {micError && <div className="text-[11px] text-stop-700">{micError}</div>}

          {/* Quick prompts / roleplay replies */}
          <div className="flex flex-wrap gap-1.5">
            {callType === "transfer_center" ? (
              <>
                {[
                  "Do you have burn beds available right now?",
                  "Can you accept this patient?",
                  "What is your acceptance ETA?",
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={busy}
                    onClick={() => void sendInteractiveMessage(q)}
                    className="rounded-full border border-ink-200 bg-canvas-50 px-2.5 py-1 text-[11px] font-medium text-ink-700 hover:border-emergency-300 hover:bg-emergency-50 disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void sendInteractiveMessage(
                      "Could you re-check your live burn census for a fresh bed update?",
                      true,
                    )
                  }
                  className="rounded-full border border-go-200 bg-go-50 px-2.5 py-1 text-[11px] font-semibold text-go-800 hover:bg-go-100 disabled:opacity-50"
                >
                  Check census again (fresh random update)
                </button>
              </>
            ) : callType === "capacity" ? (
              <>
                {[
                  "Yes, we have 2 open burn beds and can decide in 10 minutes.",
                  "We have 1 acute burn bed left right now, ETA 15 minutes.",
                  "Sorry, we are completely full and on burn diversion.",
                ].map((r) => (
                  <button
                    key={r}
                    type="button"
                    disabled={busy}
                    onClick={() => void sendInteractiveMessage(r)}
                    className="rounded-full border border-ink-200 bg-canvas-50 px-2.5 py-1 text-[11px] font-medium text-ink-700 hover:border-go-300 hover:bg-go-50 disabled:opacity-50"
                  >
                    {r}
                  </button>
                ))}
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void sendInteractiveMessage("What is the patient's weight and potassium level?")
                  }
                  className="rounded-full border border-warn-200 bg-warn-50 px-2.5 py-1 text-[11px] font-medium text-warn-900 hover:bg-warn-100 disabled:opacity-50"
                >
                  Test guardrail (ask clinical question)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void sendInteractiveMessage("Yes, we heard the pre-notification and are prepping a bay.")
                  }
                  className="rounded-full border border-go-200 bg-go-50 px-2.5 py-1 text-[11px] font-semibold text-go-800 hover:bg-go-100 disabled:opacity-50"
                >
                  Acknowledge pre-notification
                </button>
              </>
            )}
          </div>

          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void sendInteractiveMessage(draft);
            }}
          >
            <button
              type="button"
              onClick={toggleVoiceMic}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl px-3 text-[12px] font-semibold text-white transition ${
                listening ? "bg-go-600 hover:bg-go-700" : "bg-ink-800 hover:bg-ink-900"
              }`}
            >
              <PlayIcon className="h-3.5 w-3.5" />
              {listening ? "Stop mic" : "Speak"}
            </button>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                callType === "transfer_center"
                  ? "Ask the receiving hospital (e.g. 'How many burn beds are open?')…"
                  : "Reply as the receiving hospital coordinator…"
              }
              maxLength={800}
              className="min-h-[40px] flex-1 rounded-xl border border-ink-200 px-3 text-[13px] focus:border-nav-400 focus:outline-none"
            />
            <Button type="submit" variant="primary" size="md" disabled={busy || !draft.trim()}>
              Send
            </Button>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div className="overflow-hidden rounded-card border border-ink-100 bg-white shadow-card">
        {bodyContent}
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={CALL_TYPE_TITLE[callType]}
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 backdrop-blur-[2px] sm:items-center"
      onClick={() => {
        resetCallState();
        onClose?.();
      }}
    >
      <div
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {bodyContent}
      </div>
    </div>
  );
}
