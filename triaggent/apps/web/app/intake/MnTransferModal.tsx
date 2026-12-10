"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

import { DatePicker } from "./DatePicker";
import { HospitalSearchField, suggestContactName } from "./HospitalSearchField";
import { PaperworkPreview, openPrintablePaperworkWindow } from "./PaperworkPreview";
import {
  TRANSFER_TEMPLATES,
  buildDemoFormValues,
  buildInitialFormValues,
  buildOutlookMailtoUrl,
  buildPlainTextSummary,
  buildRenderedDocument,
  getTemplateById,
  recommendTemplateForHospital,
  type RenderedPaperworkDocument,
  type TransferCaseCtx,
  type TransferFormValues,
  type TransferHospitalCtx,
  type TransferTemplateId,
} from "./transferTemplates";
import {
  Badge,
  Button,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  MailIcon,
  PrinterIcon,
  SectionLabel,
} from "../components/ui";

export interface MnTransferResponse {
  ok?: boolean;
  caseId?: string;
  hospitalId?: string;
  hospitalName?: string;
  templateId?: TransferTemplateId;
  templateName?: string;
  providerName?: string;
  formCode?: string;
  filename?: string;
  sizeBytes?: number;
  docxBase64?: string;
  document?: RenderedPaperworkDocument;
  plainTextSummary?: string;
  mailtoUrl?: string;
  presignedUrl?: string;
  key?: string;
}

interface Props {
  caseCtx: TransferCaseCtx;
  hospital: TransferHospitalCtx;
  apiBase?: string;
  onClose(): void;
}

type ModalTab = "form" | "preview";

function base64ToBlob(base64: string, mime: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function TransferPaperworkModal({ caseCtx, hospital, onClose }: Props) {
  const recommendedTemplateId = useMemo(
    () => recommendTemplateForHospital(hospital),
    [hospital],
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<TransferTemplateId>(
    recommendedTemplateId,
  );
  const [activeTab, setActiveTab] = useState<ModalTab>("form");
  const [fields, setFields] = useState<TransferFormValues>(() =>
    buildInitialFormValues(caseCtx, hospital),
  );
  const [searchAllStates, setSearchAllStates] = useState(
    (hospital.state ?? "").toUpperCase() !== "MN",
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<MnTransferResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [outlookLaunchedAt, setOutlookLaunchedAt] = useState<string | null>(null);
  const [printBlocked, setPrintBlocked] = useState(false);

  const selectedTemplate = useMemo(
    () => getTemplateById(selectedTemplateId),
    [selectedTemplateId],
  );

  // Live document model updates immediately as fields or provider template change
  const liveDocument = useMemo(
    () => buildRenderedDocument(selectedTemplateId, fields, hospital, caseCtx),
    [selectedTemplateId, fields, hospital, caseCtx],
  );

  const filename =
    generated?.filename ??
    `Triaggent_${selectedTemplateId}_${caseCtx.caseId.slice(0, 8) || "case"}.docx`;

  const mailtoUrl = useMemo(
    () => buildOutlookMailtoUrl(generated?.document ?? liveDocument, filename),
    [generated?.document, liveDocument, filename],
  );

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

  function handleSelectTemplate(nextId: TransferTemplateId) {
    setSelectedTemplateId(nextId);
    setGenerated(null);
    const tpl = getTemplateById(nextId);
    setFields((prev) => {
      const nextExtras = { ...prev.providerExtras };
      for (const pf of tpl.providerFields) {
        if (!nextExtras[pf.key]) {
          if (typeof pf.defaultValue === "function") {
            nextExtras[pf.key] = pf.defaultValue(caseCtx, hospital);
          } else if (typeof pf.defaultValue === "string") {
            nextExtras[pf.key] = pf.defaultValue;
          }
        }
      }
      return { ...prev, providerExtras: nextExtras };
    });
  }

  function bind<K extends Exclude<keyof TransferFormValues, "providerExtras">>(k: K) {
    return {
      value: fields[k],
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
      ) => {
        setGenerated(null);
        setFields((p) => ({ ...p, [k]: e.target.value }));
      },
    };
  }

  function bindExtra(key: string) {
    return {
      value: fields.providerExtras[key] ?? "",
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
      ) => {
        setGenerated(null);
        const val = e.target.value;
        setFields((p) => ({
          ...p,
          providerExtras: { ...p.providerExtras, [key]: val },
        }));
      },
    };
  }

  async function requestPaperworkGeneration(): Promise<MnTransferResponse | null> {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/transfer-paperwork", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          templateId: selectedTemplateId,
          caseId: caseCtx.caseId,
          format: "json",
          hospital: {
            hospitalId: hospital.hospitalId,
            name: hospital.name,
            city: hospital.city,
            state: hospital.state,
            transferProtocol: hospital.transferProtocol,
          },
          caseCtx,
          fields,
        }),
      });
      const data = (await res.json()) as MnTransferResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `HTTP ${res.status}`);
        return null;
      }
      setGenerated(data);
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!fields.patientDob) {
      setError("Please select the patient's date of birth.");
      return;
    }
    const data = await requestPaperworkGeneration();
    if (data) {
      setActiveTab("preview");
    }
  }

  async function handleDownloadDocx() {
    let payload = generated;
    if (!payload?.docxBase64) {
      payload = await requestPaperworkGeneration();
    }
    if (!payload?.docxBase64) return;
    const blob = base64ToBlob(
      payload.docxBase64,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    triggerBlobDownload(blob, payload.filename ?? filename);
  }

  async function handleCopySummary() {
    const text =
      generated?.plainTextSummary ?? buildPlainTextSummary(generated?.document ?? liveDocument);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Clipboard permission denied — select and copy text from the preview instead.");
    }
  }

  function handlePrintPdf() {
    setPrintBlocked(false);
    const ok = openPrintablePaperworkWindow(generated?.document ?? liveDocument);
    if (!ok) setPrintBlocked(true);
  }

  function handleFillDemo() {
    setGenerated(null);
    setError(null);
    setFields((prev) => buildDemoFormValues(prev, caseCtx));
  }

  const cityState = [hospital.city, hospital.state].filter(Boolean).join(", ");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Transfer Paperwork Packet"
      className="fixed inset-0 z-[1100] flex items-end justify-center overflow-y-auto bg-ink-900/50 backdrop-blur-sm sm:items-start sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-t-3xl border border-ink-100 bg-white shadow-2xl sm:my-6 sm:max-h-[92dvh] sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky modal header + Form / Preview & Send tabs */}
        <header className="sticky top-0 z-10 border-b border-ink-100 bg-canvas-50 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <SectionLabel tone="accent">Transfer Paperwork</SectionLabel>
                <Badge tone="info" size="sm">{selectedTemplate.formCode}</Badge>
                <Badge tone="neutral" size="sm">{selectedTemplate.scope}</Badge>
              </div>
              <h2 className="mt-1 font-display text-[17px] font-semibold text-ink-900 sm:text-lg">
                Receiving: {hospital.name}
              </h2>
              {cityState && <p className="text-[12px] text-ink-500">{cityState}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close transfer form"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink-200 bg-white text-ink-500 hover:bg-ink-50 hover:text-ink-900"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Paperwork workspace tabs"
            className="mt-3 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="inline-flex rounded-xl border border-ink-200 bg-white p-1 text-[13px]">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "form"}
                onClick={() => setActiveTab("form")}
                className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                  activeTab === "form"
                    ? "bg-ink-900 text-white shadow-sm"
                    : "text-ink-600 hover:text-ink-900"
                }`}
              >
                1. Form &amp; Provider
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "preview"}
                onClick={() => setActiveTab("preview")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-semibold transition ${
                  activeTab === "preview"
                    ? "bg-ink-900 text-white shadow-sm"
                    : "text-ink-600 hover:text-ink-900"
                }`}
              >
                <EyeIcon className="h-3.5 w-3.5" />
                2. Preview &amp; Send
              </button>
            </div>

            {activeTab === "form" && (
              <button
                type="button"
                onClick={handleFillDemo}
                className="rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[12px] font-semibold text-ink-700 hover:border-ink-300 hover:bg-ink-50"
              >
                Fill demo data
              </button>
            )}
          </div>
        </header>

        {activeTab === "form" ? (
          <form onSubmit={onSubmit} className="grid gap-4 p-5 sm:gap-5">
            {/* Healthcare Service Provider Template Picker */}
            <div className="rounded-2xl border border-ink-200 bg-canvas-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="provider-template-select" className="text-[13px] font-semibold text-ink-900">
                  Healthcare provider / regulatory packet
                </label>
                {selectedTemplateId === recommendedTemplateId && (
                  <Badge tone="go" size="sm">Auto-matched for {hospital.name}</Badge>
                )}
              </div>
              <select
                id="provider-template-select"
                className="input mt-2"
                value={selectedTemplateId}
                onChange={(e) => handleSelectTemplate(e.target.value as TransferTemplateId)}
              >
                {TRANSFER_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.providerName} — {tpl.formTitle} ({tpl.scope})
                    {tpl.id === recommendedTemplateId ? " ★ Recommended" : ""}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-600">
                {selectedTemplate.summary}
              </p>
              <p className="mt-1 text-[11px] text-ink-400">
                {selectedTemplate.sourceNote} Health systems such as Allina, M Health Fairview, Sanford, and UW Health exchange transfers via EHR/EpicCare Link alongside MHA, CMS EMTALA, and CDC Infection Control forms.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldRow label="Patient last name" required>
                <input className="input" {...bind("patientLastName")} required />
              </FieldRow>
              <FieldRow label="Patient first name" required>
                <input className="input" {...bind("patientFirstName")} required />
              </FieldRow>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FieldRow label="DOB" required>
                <DatePicker
                  value={fields.patientDob}
                  onChange={(v) => {
                    setGenerated(null);
                    setFields((p) => ({ ...p, patientDob: v }));
                  }}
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
                  onChange={(v) => {
                    setGenerated(null);
                    setFields((p) => ({ ...p, dateOfTransfer: v }));
                  }}
                  mode="today"
                  ariaLabel="Date of transfer"
                  placeholder="Today"
                />
              </FieldRow>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldRow label="Medical record # (MRN)">
                <input className="input" placeholder="Optional" {...bind("patientMrn")} />
              </FieldRow>
              <FieldRow label="Time of burn / injury">
                <input className="input" placeholder="e.g. 13:45 (for 8h fluid window)" {...bind("timeOfInjury")} />
              </FieldRow>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink-700">
                  Transferring facility<span className="ml-0.5 text-stop-600">*</span>
                </span>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11.5px] text-ink-500">
                  <input
                    type="checkbox"
                    checked={searchAllStates}
                    onChange={(e) => setSearchAllStates(e.target.checked)}
                    className="rounded border-ink-300"
                  />
                  Search all US states
                </label>
              </div>
              <HospitalSearchField
                value={fields.transferringFacility}
                onChange={(v) => {
                  setGenerated(null);
                  setFields((p) => ({ ...p, transferringFacility: v }));
                }}
                onSelect={(h) => {
                  setGenerated(null);
                  setFields((p) => ({
                    ...p,
                    transferringContactName: p.transferringContactName || suggestContactName(h.id),
                    transferringPhone: p.transferringPhone || (h.phone ?? ""),
                  }));
                }}
                state={searchAllStates ? undefined : "MN"}
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldRow label="Transferring provider (MD/DO/PA/NP)">
                <input className="input" placeholder="Sending attending" {...bind("transferringProvider")} />
              </FieldRow>
              <FieldRow label="Transferring contact name">
                <input className="input" {...bind("transferringContactName")} />
              </FieldRow>
              <FieldRow label="Transferring phone">
                <input className="input" type="tel" {...bind("transferringPhone")} />
              </FieldRow>
              <FieldRow label="Nurse giving report">
                <input className="input" {...bind("nurseGivingReport")} />
              </FieldRow>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldRow label="Accepting clinician / transfer center contact">
                <input className="input" placeholder="e.g. Burn Surgeon On-Call" {...bind("receivingContactName")} />
              </FieldRow>
              <FieldRow label="Receiving transfer line phone">
                <input className="input" type="tel" placeholder="Optional" {...bind("receivingPhone")} />
              </FieldRow>
            </div>

            <FieldRow label="Primary diagnosis">
              <textarea rows={2} className="input" {...bind("primaryDiagnosis")} />
            </FieldRow>
            <FieldRow label="Reason for transfer / continued care">
              <textarea rows={2} className="input" {...bind("reasonForTransfer")} />
            </FieldRow>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FieldRow label="Allergies (or NKDA)">
                <input className="input" {...bind("allergies")} />
              </FieldRow>
              <FieldRow label="Code status">
                <select className="input" {...bind("codeStatus")}>
                  <option value="Full Code">Full Code</option>
                  <option value="DNR">DNR</option>
                  <option value="DNI">DNI</option>
                  <option value="DNR/DNI">DNR/DNI</option>
                </select>
              </FieldRow>
              <FieldRow label="GCS score">
                <input className="input" placeholder="15" {...bind("gcsScore")} />
              </FieldRow>
            </div>

            <FieldRow label="Vitals at transfer (BP / HR / T / RR / SpO2)">
              <input
                className="input"
                placeholder="e.g. 132/84 / 98 / 37.1 / 18 / 96%"
                {...bind("vitalsAtTransfer")}
              />
            </FieldRow>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FieldRow label="IV access & fluids started">
                <input className="input" placeholder="e.g. 2x 18G IV; LR mL/hr" {...bind("ivAccessAndFluids")} />
              </FieldRow>
              <FieldRow label="Analgesia given">
                <input className="input" placeholder="e.g. Fentanyl 50 mcg IV" {...bind("analgesiaGiven")} />
              </FieldRow>
              <FieldRow label="Tetanus status">
                <input className="input" placeholder="e.g. Tdap given in ED" {...bind("tetanusStatus")} />
              </FieldRow>
            </div>

            {/* Provider-specific fields for the chosen healthcare template */}
            {selectedTemplate.providerFields.length > 0 && (
              <div className="grid gap-3 rounded-2xl border border-ink-200 bg-canvas-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SectionLabel tone="accent">
                    {selectedTemplate.shortLabel} Specific Fields
                  </SectionLabel>
                  <span className="text-[11px] text-ink-500">
                    Included on {selectedTemplate.formCode}
                  </span>
                </div>
                {selectedTemplate.providerFields.map((pf) => (
                  <FieldRow key={pf.key} label={pf.label}>
                    {pf.type === "select" ? (
                      <select className="input" {...bindExtra(pf.key)}>
                        {(pf.options ?? []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : pf.type === "textarea" ? (
                      <textarea
                        rows={2}
                        className="input"
                        placeholder={pf.placeholder}
                        {...bindExtra(pf.key)}
                      />
                    ) : (
                      <input
                        className="input"
                        placeholder={pf.placeholder}
                        {...bindExtra(pf.key)}
                      />
                    )}
                  </FieldRow>
                ))}
              </div>
            )}

            <FieldRow label="Form completed by">
              <input className="input" {...bind("formCompletedBy")} />
            </FieldRow>

            {error && (
              <div className="rounded-xl border border-stop-200 bg-stop-50 p-3 text-sm text-stop-800">
                Error: {error}
              </div>
            )}

            <div
              className="flex flex-col-reverse gap-2 border-t border-ink-100 pt-4 sm:flex-row sm:items-center sm:justify-between"
              style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
            >
              <Button
                type="button"
                variant="ghost"
                size="md"
                leadingIcon={<EyeIcon className="h-4 w-4" />}
                onClick={() => setActiveTab("preview")}
              >
                Preview draft
              </Button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                <Button type="button" variant="secondary" size="md" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" variant="emergency" size="md" disabled={loading}>
                  {loading ? "Generating packet…" : "Generate & Preview Paperwork"}
                </Button>
              </div>
            </div>
          </form>
        ) : (
          <div className="grid gap-4 p-5">
            {generated?.ok ? (
              <div className="flex items-start gap-2.5 rounded-2xl border border-go-200 bg-go-50 p-3.5 text-[13px] text-go-900">
                <CheckIcon className="mt-0.5 h-5 w-5 shrink-0 text-go-700" />
                <div>
                  <strong>Transfer packet generated.</strong>{" "}
                  <span className="font-mono text-[12px]">{filename}</span> (
                  {generated.sizeBytes ? `${Math.round(generated.sizeBytes / 1024)} KB` : "ready"}) is
                  ready to download, print/save as PDF, or send via Outlook.
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink-200 bg-canvas-50 px-4 py-3 text-[12.5px] text-ink-700">
                <span>
                  Live draft preview for <strong>{selectedTemplate.providerName}</strong>. Clicking{" "}
                  <strong>Download .docx</strong> builds the Word file on demand.
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab("form")}
                  className="font-semibold text-emergency-700 underline"
                >
                  Edit fields
                </button>
              </div>
            )}

            {/* Send & Export Action Bar */}
            <div className="rounded-2xl border border-ink-200 bg-canvas-50/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionLabel tone="accent">Send &amp; Export Paperwork</SectionLabel>
                <span className="text-[11px] text-ink-500">
                  Outlook opens with blank recipient — enter receiving transfer desk address
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={mailtoUrl}
                  onClick={() => setOutlookLaunchedAt(new Date().toLocaleTimeString())}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-emergency-600 px-4 text-[13px] font-semibold text-white shadow-sm transition hover:bg-emergency-700"
                >
                  <MailIcon className="h-4 w-4" />
                  Send via Outlook
                </a>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={loading}
                  leadingIcon={<DownloadIcon className="h-4 w-4" />}
                  onClick={handleDownloadDocx}
                >
                  {loading ? "Building .docx…" : "Download .docx"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  leadingIcon={<PrinterIcon className="h-4 w-4" />}
                  onClick={handlePrintPdf}
                >
                  Print / Save PDF
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  leadingIcon={<CopyIcon className="h-4 w-4" />}
                  onClick={handleCopySummary}
                >
                  {copied ? "Copied summary" : "Copy Summary"}
                </Button>
              </div>

              {outlookLaunchedAt && (
                <div className="mt-3 rounded-xl border border-nav-200 bg-nav-50 px-3 py-2 text-[12px] text-nav-900">
                  <strong>Outlook compose launched ({outlookLaunchedAt}).</strong> No recipient email
                  was pre-filled — enter the receiving hospital transfer center email and attach{" "}
                  <span className="font-mono">{filename}</span>.
                </div>
              )}

              {printBlocked && (
                <div className="mt-3 rounded-xl border border-warn-200 bg-warn-50 px-3 py-2 text-[12px] text-warn-900">
                  Browser blocked the print popup — allow popups for this site or use{" "}
                  <strong>Download .docx</strong>.
                </div>
              )}

              {error && (
                <div className="mt-3 rounded-xl border border-stop-200 bg-stop-50 p-3 text-[12px] text-stop-800">
                  Error: {error}
                </div>
              )}
            </div>

            {/* Full formatted clinical document preview */}
            <PaperworkPreview doc={generated?.document ?? liveDocument} />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3">
              <Button type="button" variant="secondary" size="md" onClick={() => setActiveTab("form")}>
                Back to Form
              </Button>
              <Button type="button" variant="ghost" size="md" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export { TransferPaperworkModal as MnTransferModal };

function FieldRow({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-semibold text-ink-700">
        {label}
        {required && <span className="ml-0.5 text-stop-600">*</span>}
      </span>
      {children}
    </label>
  );
}
