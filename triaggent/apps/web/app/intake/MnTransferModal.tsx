"use client";

import { useEffect, useState, type FormEvent } from "react";

import { DatePicker } from "./DatePicker";
import { HospitalSearchField, suggestContactName } from "./HospitalSearchField";
import { Badge, Button, CheckIcon, CloseIcon, SectionLabel } from "../components/ui";

// Modal shown when the user clicks "Begin transfer paperwork" on a
// Minnesota-destination candidate. Collects the subset of MHA Patient
// Transfer Form fields that are actually required for a safe clinical
// handoff. Remaining fields in the docx are left blank ("____") and can be
// written on the printed form at scene.

interface CaseContext {
  caseId: string;
  ageYears: number;
  tbsaPercent: number;
  mechanism: string;
  additionalMechanisms?: string[];
  inhalationInjury: boolean;
  comorbidities: string[];
  notes?: string;
}

function formatMechanisms(c: CaseContext): string {
  const extras = c.additionalMechanisms ?? [];
  if (extras.length === 0) return c.mechanism;
  return `${c.mechanism} (primary), ${extras.join(", ")}`;
}

interface HospitalContext {
  hospitalId: string;
  name: string;
  city?: string;
  state?: string;
}

export interface MnTransferResponse {
  caseId: string;
  hospitalId: string;
  hospitalName?: string;
  presignedUrl: string;
  key: string;
}

interface Props {
  caseCtx: CaseContext;
  hospital: HospitalContext;
  apiBase: string;
  onClose(): void;
}

export function MnTransferModal({ caseCtx, hospital, apiBase, onClose }: Props) {
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const timeStr = today.toTimeString().slice(0, 5);

  const autoReason = buildAutoReason(caseCtx);

  const [fields, setFields] = useState({
    patientLastName: "",
    patientFirstName: "",
    patientDob: "",
    patientSex: "",
    dateOfTransfer: todayStr,
    transferringFacility: "",
    transferringContactName: "",
    transferringPhone: "",
    nurseGivingReport: "",
    primaryDiagnosis: `Burn — TBSA ${caseCtx.tbsaPercent}%, ${formatMechanisms(caseCtx)}${caseCtx.inhalationInjury ? " with inhalation injury" : ""}`,
    allergies: "",
    codeStatus: "Full Code",
    vitalsAtTransfer: "",
    reasonForTransfer: autoReason,
    formCompletedBy: "",
    formCompletionDateTime: `${todayStr} ${timeStr}`,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MnTransferResponse | null>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  function bind<K extends keyof typeof fields>(k: K) {
    return {
      value: fields[k],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        setFields((p) => ({ ...p, [k]: e.target.value })),
    };
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    // Our custom DatePicker is a button-based control, so the browser's
    // native `required` validation doesn't cover it. Enforce manually.
    if (!fields.patientDob) {
      setError("Please select the patient's date of birth.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/render-mn-transfer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          caseId: caseCtx.caseId,
          hospitalId: hospital.hospitalId,
          hospitalName: hospital.name,
          fields: {
            ...fields,
            // Derived fields the Lambda fills in as the default.
            receivingFacility: hospital.name,
            patientAge: String(caseCtx.ageYears),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `HTTP ${res.status}`);
        return;
      }
      setResult(data as MnTransferResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Minnesota Patient Transfer Form"
      className="fixed inset-0 z-[1100] flex items-end justify-center overflow-y-auto bg-ink-900/50 backdrop-blur-sm sm:items-start sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-ink-100 bg-white shadow-2xl sm:my-8 sm:max-h-none sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-ink-100 bg-canvas-50 px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <SectionLabel tone="accent">MN MHA Transfer Form</SectionLabel>
              <Badge tone="info" size="sm">Paperwork</Badge>
            </div>
            <h2 className="mt-1 font-display text-[17px] font-semibold text-ink-900 sm:text-lg">
              Receiving: {hospital.name}
            </h2>
            {hospital.city && (
              <p className="text-[12px] text-ink-500">
                {hospital.city}, MN
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close transfer form"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink-200 bg-white text-ink-500 hover:bg-ink-50 hover:text-ink-900"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </header>

        {result ? (
          <div className="grid gap-4 p-5">
            <div className="flex items-start gap-2.5 rounded-2xl border border-go-200 bg-go-50 p-4 text-[13px] text-go-900">
              <CheckIcon className="mt-0.5 h-5 w-5 shrink-0 text-go-700" />
              <div>
                <strong>Transfer packet ready.</strong> The MHA Patient Transfer Form has been
                filled with the details you provided and uploaded for this case.
              </div>
            </div>
            <a
              href={result.presignedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-ink-900 px-4 text-sm font-semibold text-white shadow-sm hover:bg-ink-700"
            >
              Download filled .docx
            </a>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="grid gap-4 p-5 sm:gap-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldRow label="Patient last name" required><input className="input" {...bind("patientLastName")} required /></FieldRow>
              <FieldRow label="Patient first name" required><input className="input" {...bind("patientFirstName")} required /></FieldRow>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FieldRow label="DOB" required>
                <DatePicker
                  value={fields.patientDob}
                  onChange={(v) => setFields((p) => ({ ...p, patientDob: v }))}
                  mode="dob"
                  required
                  ariaLabel="Date of birth"
                  placeholder="mm/dd/yyyy"
                />
              </FieldRow>
              <FieldRow label="Sex" required>
                <select className="input" {...bind("patientSex")} required>
                  <option value="">—</option>
                  <option value="F">Female</option>
                  <option value="M">Male</option>
                  <option value="Other">Other</option>
                </select>
              </FieldRow>
              <FieldRow label="Date of transfer">
                <DatePicker
                  value={fields.dateOfTransfer}
                  onChange={(v) => setFields((p) => ({ ...p, dateOfTransfer: v }))}
                  mode="today"
                  ariaLabel="Date of transfer"
                  placeholder="Today"
                />
              </FieldRow>
            </div>

            <FieldRow label="Transferring facility" required>
              <HospitalSearchField
                value={fields.transferringFacility}
                onChange={(v) => setFields((p) => ({ ...p, transferringFacility: v }))}
                onSelect={(h) => {
                  setFields((p) => ({
                    ...p,
                    transferringContactName: p.transferringContactName || suggestContactName(h.id),
                    transferringPhone: p.transferringPhone || (h.phone ?? ""),
                  }));
                }}
                state="MN"
                required
              />
            </FieldRow>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldRow label="Transferring contact name"><input className="input" {...bind("transferringContactName")} /></FieldRow>
              <FieldRow label="Transferring phone"><input className="input" type="tel" {...bind("transferringPhone")} /></FieldRow>
            </div>
            <FieldRow label="Nurse giving report"><input className="input" {...bind("nurseGivingReport")} /></FieldRow>

            <FieldRow label="Primary diagnosis"><textarea rows={2} className="input" {...bind("primaryDiagnosis")} /></FieldRow>
            <FieldRow label="Reason for transfer / continued care"><textarea rows={2} className="input" {...bind("reasonForTransfer")} /></FieldRow>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldRow label="Allergies (or NKA)"><input className="input" {...bind("allergies")} /></FieldRow>
              <FieldRow label="Code status">
                <select className="input" {...bind("codeStatus")}>
                  <option value="Full Code">Full Code</option>
                  <option value="DNR">DNR</option>
                  <option value="DNI">DNI</option>
                  <option value="DNR/DNI">DNR/DNI</option>
                </select>
              </FieldRow>
            </div>
            <FieldRow label="Vitals at transfer (BP / HR / T / RR / SpO2)"><input className="input" placeholder="e.g. 132/84 / 98 / 37.1 / 18 / 96%" {...bind("vitalsAtTransfer")} /></FieldRow>

            <FieldRow label="Form completed by"><input className="input" {...bind("formCompletedBy")} /></FieldRow>

            {error && (
              <div className="rounded-xl border border-stop-200 bg-stop-50 p-3 text-sm text-stop-800">
                Error: {error}
              </div>
            )}

            <div
              className="flex flex-col-reverse gap-2 border-t border-ink-100 pt-4 sm:flex-row sm:items-center sm:justify-end"
              style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
            >
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="emergency"
                size="md"
                disabled={loading}
              >
                {loading ? "Filling form…" : "Generate transfer form"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function FieldRow({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-semibold text-ink-700">
        {label}{required && <span className="ml-0.5 text-stop-600">*</span>}
      </span>
      {children}
    </label>
  );
}

function buildAutoReason(c: CaseContext): string {
  const parts = [
    `Acute burn injury — TBSA ${c.tbsaPercent}%, mechanism ${formatMechanisms(c)}`,
  ];
  if (c.inhalationInjury) parts.push("inhalation injury suspected");
  if (c.comorbidities.length > 0) parts.push(`comorbidities: ${c.comorbidities.join(", ")}`);
  parts.push("meeting ABA transfer criteria — requires burn-center level of care");
  return parts.join("; ");
}
