// Catalog of real-world healthcare service provider & regulatory transfer
// paperwork templates used by BurnRoute / Triaggent.
//
// Shared cleanly between the client UI (live preview, form fields, Outlook
// handoff link) and the Next.js server route (/api/transfer-paperwork) that
// builds the downloadable .docx packet. Zero Node-only imports so it runs in
// both browser and Node runtimes.

export type TransferTemplateId =
  | "mn-mha"
  | "healthpartners-regions"
  | "hennepin-burn-trauma"
  | "mayo-clinic"
  | "essentia-miller-dwan"
  | "cms-emtala"
  | "aba-jts-burn"
  | "cdc-infection-control";

export type TemplateScope = "Minnesota" | "Upper Midwest" | "Nationwide";

export interface TransferHospitalCtx {
  hospitalId: string;
  name: string;
  city?: string;
  state?: string;
  transferProtocol?: {
    acceptsCriteria?: string;
    requiredFields?: string[];
    sourceUrl?: string;
  };
}

export interface TransferCaseCtx {
  caseId: string;
  ageYears: number;
  weightKg?: number;
  tbsaPercent: number;
  mechanism: string;
  additionalMechanisms?: string[];
  inhalationInjury: boolean;
  comorbidities: string[];
  burnDepth?: string;
  burnRegions?: string[];
  electricalVoltage?: string;
  inhalationSigns?: string[];
  chemicalAgent?: string;
  notes?: string;
  fluidRateMlHr?: number;
  fluidFormula?: string;
  transportMode?: "ground" | "air";
  transportMinutes?: number;
}

export interface TransferFormValues {
  // Core demographics & handoff
  patientLastName: string;
  patientFirstName: string;
  patientDob: string;
  patientSex: string;
  patientMrn: string;
  dateOfTransfer: string;
  timeOfInjury: string;
  transferringFacility: string;
  transferringContactName: string;
  transferringPhone: string;
  transferringProvider: string;
  nurseGivingReport: string;
  receivingContactName: string;
  receivingPhone: string;
  // Clinical handoff
  primaryDiagnosis: string;
  reasonForTransfer: string;
  allergies: string;
  codeStatus: string;
  vitalsAtTransfer: string;
  gcsScore: string;
  ivAccessAndFluids: string;
  analgesiaGiven: string;
  tetanusStatus: string;
  formCompletedBy: string;
  formCompletionDateTime: string;
  // Provider-specific extension bag
  providerExtras: Record<string, string>;
}

export interface TransferTemplateFieldDef {
  key: string;
  label: string;
  type: "text" | "textarea" | "select";
  placeholder?: string;
  options?: string[];
  defaultValue?: string | ((caseCtx: TransferCaseCtx, hospital: TransferHospitalCtx) => string);
}

export interface PaperworkFieldEntry {
  label: string;
  value: string;
  fullWidth?: boolean;
}

export interface PaperworkChecklistEntry {
  label: string;
  checked: boolean;
  note?: string;
}

export interface PaperworkSection {
  title: string;
  kind: "fields" | "checklist" | "narrative";
  fields?: PaperworkFieldEntry[];
  checklist?: PaperworkChecklistEntry[];
  narrative?: string;
}

export interface RenderedPaperworkDocument {
  templateId: TransferTemplateId;
  providerName: string;
  shortLabel: string;
  formTitle: string;
  formCode: string;
  scope: TemplateScope;
  authorityBadge: string;
  caseId: string;
  generatedAt: string;
  receivingHospital: {
    name: string;
    cityState: string;
  };
  alertBanner?: {
    title: string;
    body: string;
  };
  sections: PaperworkSection[];
  signatures: Array<{
    role: string;
    printedName: string;
    timestamp: string;
  }>;
  footer: string;
}

export interface TransferTemplateDef {
  id: TransferTemplateId;
  providerName: string;
  shortLabel: string;
  formTitle: string;
  formCode: string;
  scope: TemplateScope;
  authorityBadge: string;
  summary: string;
  sourceNote: string;
  matchHospital: (hospital: TransferHospitalCtx) => boolean;
  providerFields: TransferTemplateFieldDef[];
  buildSections: (
    values: TransferFormValues,
    caseCtx: TransferCaseCtx,
    hospital: TransferHospitalCtx,
  ) => {
    alertBanner?: { title: string; body: string };
    sections: PaperworkSection[];
  };
}

function v(raw: string | undefined | null, fallback = "________________"): string {
  const trimmed = (raw ?? "").trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function extra(values: TransferFormValues, key: string, fallback = "________________"): string {
  return v(values.providerExtras?.[key], fallback);
}

export function formatCaseMechanisms(c: Pick<TransferCaseCtx, "mechanism" | "additionalMechanisms">): string {
  const extras = c.additionalMechanisms ?? [];
  if (extras.length === 0) return c.mechanism;
  return `${c.mechanism} (primary), ${extras.join(", ")}`;
}

export function buildAutoDiagnosis(c: TransferCaseCtx): string {
  const depth = c.burnDepth && c.burnDepth !== "unknown" ? `, ${c.burnDepth.replace(/_/g, " ")}` : "";
  const chem = c.chemicalAgent ? ` (${c.chemicalAgent})` : "";
  const inh = c.inhalationInjury ? " with suspected inhalation injury" : "";
  return `Burn — TBSA ${c.tbsaPercent}%${depth}, ${formatCaseMechanisms(c)}${chem}${inh}`;
}

export function buildAutoReason(c: TransferCaseCtx): string {
  const parts = [`Acute burn injury — TBSA ${c.tbsaPercent}%, mechanism ${formatCaseMechanisms(c)}`];
  if (c.burnRegions && c.burnRegions.length > 0) {
    parts.push(`regions: ${c.burnRegions.map((r) => r.replace(/_/g, " ")).join(", ")}`);
  }
  if (c.inhalationInjury) parts.push("inhalation injury suspected");
  if (c.comorbidities.length > 0) parts.push(`comorbidities: ${c.comorbidities.join(", ")}`);
  parts.push("meeting ABA transfer criteria — requires burn-center level of care");
  return parts.join("; ");
}

function coreDemographicsSection(values: TransferFormValues, caseCtx: TransferCaseCtx, hospital: TransferHospitalCtx): PaperworkSection {
  const cityState = [hospital.city, hospital.state].filter(Boolean).join(", ");
  return {
    title: "Patient & Transfer Routing Core Elements",
    kind: "fields",
    fields: [
      { label: "Patient Last Name", value: v(values.patientLastName) },
      { label: "Patient First Name", value: v(values.patientFirstName) },
      { label: "Date of Birth", value: v(values.patientDob) },
      { label: "Age / Sex", value: `${caseCtx.ageYears} yr / ${v(values.patientSex, "—")}` },
      { label: "Weight (kg)", value: caseCtx.weightKg ? `${caseCtx.weightKg} kg` : "Not recorded — verify on scale" },
      { label: "Medical Record # (MRN)", value: v(values.patientMrn) },
      { label: "Date of Transfer", value: v(values.dateOfTransfer) },
      { label: "Time of Burn / Injury", value: v(values.timeOfInjury) },
      { label: "Transferring Facility", value: v(values.transferringFacility), fullWidth: true },
      { label: "Transferring Provider", value: v(values.transferringProvider) },
      { label: "Transferring Contact & Phone", value: `${v(values.transferringContactName)} · ${v(values.transferringPhone, "—")}` },
      { label: "Nurse Giving Report", value: v(values.nurseGivingReport) },
      { label: "Receiving Facility", value: cityState ? `${hospital.name} (${cityState})` : hospital.name, fullWidth: true },
      { label: "Receiving Contact / Surgeon", value: v(values.receivingContactName) },
      { label: "Receiving Transfer Phone", value: v(values.receivingPhone) },
      {
        label: "Mode & Estimated ETA",
        value: caseCtx.transportMode
          ? `${caseCtx.transportMode.toUpperCase()}${typeof caseCtx.transportMinutes === "number" ? ` (~${caseCtx.transportMinutes} min)` : ""}`
          : "Per EMS / Air Dispatch",
      },
      { label: "Code Status / Allergies", value: `${v(values.codeStatus, "Full Code")} · Allergies: ${v(values.allergies, "NKA / Verify")}` },
    ],
  };
}

function clinicalSummarySection(values: TransferFormValues, caseCtx: TransferCaseCtx): PaperworkSection {
  const fluidDefault =
    typeof caseCtx.fluidRateMlHr === "number"
      ? `${caseCtx.fluidRateMlHr} mL/hr LR (${caseCtx.fluidFormula ?? "ABA AST"}) — confirm patent IV/IO`
      : "________________";
  return {
    title: "Clinical Impression & Stabilization Handoff",
    kind: "fields",
    fields: [
      { label: "Primary Diagnosis", value: v(values.primaryDiagnosis), fullWidth: true },
      { label: "Reason for Transfer", value: v(values.reasonForTransfer), fullWidth: true },
      { label: "Vitals at Transfer (BP/HR/T/RR/SpO2)", value: v(values.vitalsAtTransfer) },
      { label: "Neuro / GCS", value: v(values.gcsScore, "15 (or verify)") },
      { label: "IV Access & Fluids Initiated", value: v(values.ivAccessAndFluids, fluidDefault), fullWidth: true },
      { label: "Analgesia Given (Med/Dose/Time)", value: v(values.analgesiaGiven) },
      { label: "Tetanus Status", value: v(values.tetanusStatus) },
      {
        label: "Inhalation / Airway Screen",
        value: caseCtx.inhalationInjury
          ? `POSITIVE ALERT (${(caseCtx.inhalationSigns ?? []).join(", ") || "suspected inhalation"})`
          : "No inhalation signs reported — verify prior to departure",
        fullWidth: true,
      },
      ...(caseCtx.notes ? [{ label: "Scene / ED Notes", value: caseCtx.notes, fullWidth: true }] : []),
    ],
  };
}

export const TRANSFER_TEMPLATES: readonly TransferTemplateDef[] = [
  {
    id: "mn-mha",
    providerName: "Minnesota Hospital Association (MHA)",
    shortLabel: "MN MHA Standard Form",
    formTitle: "Patient Transfer Form — Safe Transitions of Care",
    formCode: "MHA-TRANS-2011",
    scope: "Minnesota",
    authorityBadge: "State Association Standard",
    summary:
      "Minnesota statewide standardized interfacility handoff covering Core Safety Elements, pain, skin/wound care, meds/labs, ADLs, and transfer summary.",
    sourceNote: "Grounded in Minnesota Hospital Association standard Patient Transfer Form & MN Stat. §144.604.",
    matchHospital: (h) => (h.state ?? "").toUpperCase() === "MN",
    providerFields: [
      { key: "responsibleProvider24h", label: "Responsible provider (first 24h after transfer)", type: "text", placeholder: "Accepting burn/trauma attending" },
      { key: "mdroIsolation", label: "Infection / MDRO / Isolation status", type: "text", placeholder: "e.g. None known / Contact precautions" },
      { key: "painAssessment", label: "Pain score (1-10) & last assessment time", type: "text", placeholder: "e.g. 7/10 at 14:20" },
      { key: "woundCare", label: "Skin / wound dressings applied prior to transfer", type: "text", placeholder: "Dry sterile sheet; avoid wet/ice dressings" },
      { key: "recentLabsPending", label: "Recent labs & pending radiology / carboxyhemoglobin", type: "text", placeholder: "e.g. CBC, BMP, VBG, COHb pending" },
    ],
    buildSections: (values, caseCtx, hospital) => ({
      alertBanner: caseCtx.inhalationInjury
        ? {
            title: "AIRWAY / INHALATION ALERT — PRIORITIZE PRE-DEPARTURE EVALUATION",
            body: "Document vocal changes, stridor, or early intubation status on the MHA Respiratory Care line before EMS departure.",
          }
        : undefined,
      sections: [
        coreDemographicsSection(values, caseCtx, hospital),
        clinicalSummarySection(values, caseCtx),
        {
          title: "MHA Safe Transitions Clinical Elements",
          kind: "fields",
          fields: [
            { label: "Responsible Provider (First 24h)", value: extra(values, "responsibleProvider24h") },
            { label: "Infection / MDRO / Isolation", value: extra(values, "mdroIsolation", "Verify MDRO / isolation status") },
            { label: "Pain Assessment & Timing", value: extra(values, "painAssessment") },
            { label: "Skin & Burn Wound Care", value: extra(values, "woundCare", "Clean dry sterile sheet; maintain normothermia") },
            { label: "Recent Labs & Pending Results", value: extra(values, "recentLabsPending"), fullWidth: true },
          ],
        },
        {
          title: "MHA Transfer Packet Attachments Checklist",
          kind: "checklist",
          checklist: [
            { label: "ED physician & nursing handoff notes", checked: true },
            { label: "Medication Administration Record (MAR) & analgesia timing", checked: Boolean(values.analgesiaGiven.trim()) },
            { label: "Fluid resuscitation start time & hourly rate log", checked: Boolean(values.ivAccessAndFluids.trim() || caseCtx.fluidRateMlHr) },
            { label: "Demographic face sheet & advance directive / code status", checked: Boolean(values.codeStatus.trim()) },
          ],
        },
      ],
    }),
  },
  {
    id: "healthpartners-regions",
    providerName: "HealthPartners / Regions Hospital Burn Center",
    shortLabel: "Regions Burn Center",
    formTitle: "Regions Burn Center Acute Transfer & Telemedicine Intake",
    formCode: "HP-REGIONS-BURN",
    scope: "Upper Midwest",
    authorityBadge: "ABA Burn Center Protocol",
    summary:
      "Tailored to HealthPartners Regions Hospital Burn Center (Saint Paul, MN) intake requirements including caller callback, telemedicine consult, pre-transfer treatments, and Holman Field vs Regions helipad routing.",
    sourceNote: "Grounded in Regions Hospital Burn Center transfer protocol (MN, WI, IA, ND, SD).",
    matchHospital: (h) => /regions|healthpartners/i.test(h.name),
    providerFields: [
      { key: "callerCallback", label: "Caller name & direct callback number", type: "text", placeholder: "Referring MD / Charge RN direct line" },
      { key: "telemedicineConsult", label: "Burn telemedicine consult completed?", type: "select", options: ["Not yet requested", "Requested — awaiting burn surgeon", "Completed — photos/video reviewed"] },
      { key: "preTransferTreatments", label: "Pre-transfer treatments & airway/fluid interventions", type: "textarea", placeholder: "Intubation, LR rate, escharotomy consult, dry warm dressings" },
      {
        key: "airLandingPlan",
        label: "Landing / arrival coordination",
        type: "select",
        options: ["Ground EMS to Regions ED/Burn", "Helicopter direct to Regions Helipad", "Fixed-wing to Holman Field (5 min to Regions)"],
        defaultValue: (_c, _h) => "Ground EMS to Regions ED/Burn",
      },
    ],
    buildSections: (values, caseCtx, hospital) => ({
      alertBanner: {
        title: "REGIONS HOSPITAL BURN CENTER — 24/7 BURN SURGEON HANDOFF",
        body: "Direct surgeon acceptance & acute burn telemedicine consult available 24/7. Confirm pre-transfer airway, LR resuscitation, tetanus, and analgesia.",
      },
      sections: [
        coreDemographicsSection(values, caseCtx, hospital),
        clinicalSummarySection(values, caseCtx),
        {
          title: "Regions Burn Center Required Intake Fields",
          kind: "fields",
          fields: [
            { label: "Caller & Direct Callback", value: extra(values, "callerCallback", `${v(values.transferringContactName)} · ${v(values.transferringPhone)}`) },
            { label: "Telemedicine Burn Consult", value: extra(values, "telemedicineConsult", "Not yet requested") },
            { label: "Arrival / Landing Plan", value: extra(values, "airLandingPlan", caseCtx.transportMode === "air" ? "Helicopter direct to Regions Helipad" : "Ground EMS to Regions ED/Burn"), fullWidth: true },
            { label: "Pre-Transfer Treatments Rendered", value: extra(values, "preTransferTreatments"), fullWidth: true },
          ],
        },
        {
          title: "Regions Acceptance Criteria Verification",
          kind: "checklist",
          checklist: [
            { label: "Patient demographics, DOB & MRN confirmed", checked: Boolean(values.patientLastName && values.patientFirstName && values.patientDob) },
            { label: "Estimated %TBSA & mechanism relayed", checked: true, note: `${caseCtx.tbsaPercent}% TBSA · ${formatCaseMechanisms(caseCtx)}` },
            { label: "Airway / inhalation signs screened", checked: true },
            { label: "IV access, fluid rate, tetanus & analgesia documented", checked: Boolean(values.ivAccessAndFluids.trim() || caseCtx.fluidRateMlHr) },
          ],
        },
      ],
    }),
  },
  {
    id: "hennepin-burn-trauma",
    providerName: "Hennepin Healthcare (HCMC) Burn & Trauma",
    shortLabel: "Hennepin Burn & Trauma",
    formTitle: "Hennepin Burn Center & Level 1 Trauma Transfer Packet",
    formCode: "HCMC-BURN-L1",
    scope: "Upper Midwest",
    authorityBadge: "ABA Burn + Level 1 Trauma",
    summary:
      "Designed for Hennepin Healthcare Burn Center (Minneapolis, MN) adult & pediatric acute burns and combined trauma-burn transfers requiring ABCDE primary survey and neurovascular checks.",
    sourceNote: "Grounded in Hennepin Healthcare Burn Center acceptance criteria (Adult/Peds Burn + Level 1 Trauma).",
    matchHospital: (h) => /hennepin|hcmc/i.test(h.name),
    providerFields: [
      { key: "traumaPrimarySurvey", label: "Concomitant trauma / ABCDE primary survey", type: "textarea", placeholder: "C-spine status, chest/pelvis exam, FAST/imaging, hemorrhage control" },
      { key: "neurovascularCheck", label: "Circumferential / distal neurovascular & compartment check", type: "text", placeholder: "Cap refill, Doppler pulses, chest wall excursion" },
      { key: "pedsWeightSource", label: "Pediatric / Adult weight verification method", type: "select", options: ["Measured scale weight", "Broselow / EMS estimate", "Family-reported — re-weigh on arrival"] },
    ],
    buildSections: (values, caseCtx, hospital) => ({
      sections: [
        coreDemographicsSection(values, caseCtx, hospital),
        clinicalSummarySection(values, caseCtx),
        {
          title: "Hennepin Combined Burn & Level 1 Trauma Assessment",
          kind: "fields",
          fields: [
            { label: "Concomitant Trauma / ABCDE Survey", value: extra(values, "traumaPrimarySurvey", "No concomitant blunt/penetrating trauma reported"), fullWidth: true },
            { label: "Distal Neurovascular / Circumferential Check", value: extra(values, "neurovascularCheck", "Check pulses, cap refill, and chest compliance") },
            { label: "Weight Verification Method", value: extra(values, "pedsWeightSource", caseCtx.weightKg ? "Measured scale weight" : "Pending scale weight") },
          ],
        },
        {
          title: "Hennepin Burn & Trauma Handoff Readiness",
          kind: "checklist",
          checklist: [
            { label: "Age, confirmed weight (kg), and injury time documented", checked: Boolean(caseCtx.weightKg && values.timeOfInjury.trim()) },
            { label: "Airway patency / inhalation risk assessed", checked: true },
            { label: "Concomitant trauma / neuro status cleared or staged", checked: true },
            { label: "Large-bore IV/IO access and warmed LR initiated", checked: Boolean(values.ivAccessAndFluids.trim() || caseCtx.fluidRateMlHr) },
          ],
        },
      ],
    }),
  },
  {
    id: "mayo-clinic",
    providerName: "Mayo Clinic Referring Physician Service",
    shortLabel: "Mayo Clinic Transfer",
    formTitle: "Mayo Clinic Emergency Communications Transfer Packet",
    formCode: "MAYO-EMCOMM-TR",
    scope: "Upper Midwest",
    authorityBadge: "Mayo Clinic Transfer Center",
    summary:
      "Structured for Mayo Clinic (Saint Mary's / Rochester & Mayo Clinic Health System) emergency ED-to-ED referrals, Mayo One air/ground transport coordination, and accompanying clinical documentation.",
    sourceNote: "Grounded in Mayo Clinic Referring Physician Service & Emergency Communications transfer workflows.",
    matchHospital: (h) => /mayo/i.test(h.name),
    providerFields: [
      { key: "acceptingService", label: "Accepting Mayo specialty service", type: "text", placeholder: "e.g. Trauma / Critical Care / Plastic & Reconstructive Surgery" },
      { key: "mayoTransportTeam", label: "Transport coordination", type: "select", options: ["Local EMS Ground", "Mayo One Helicopter", "Mayo Clinic Ambulance Fixed-Wing", "Critical Care Ground"] },
      { key: "imagingAndEhrStatus", label: "Imaging / Care Everywhere / PACS push status", type: "text", placeholder: "e.g. Epic Care Everywhere linked; CT disc sent" },
    ],
    buildSections: (values, caseCtx, hospital) => ({
      sections: [
        coreDemographicsSection(values, caseCtx, hospital),
        clinicalSummarySection(values, caseCtx),
        {
          title: "Mayo Clinic Emergency Communications & Transport",
          kind: "fields",
          fields: [
            { label: "Accepting Specialty Service", value: extra(values, "acceptingService", "Emergency / Trauma Critical Care") },
            { label: "Transport Coordination", value: extra(values, "mayoTransportTeam", caseCtx.transportMode === "air" ? "Mayo One Helicopter" : "Local EMS Ground") },
            { label: "Imaging & EHR Sharing (Care Everywhere)", value: extra(values, "imagingAndEhrStatus", "Send imaging & ED chart with transport"), fullWidth: true },
          ],
        },
        {
          title: "Mayo Referring Provider Packet Checklist",
          kind: "checklist",
          checklist: [
            { label: "Physician-to-physician acceptance confirmed via Mayo Transfer Center", checked: Boolean(values.receivingContactName.trim()) },
            { label: "Hemodynamic stability & transport risk/benefit reviewed", checked: true },
            { label: "ED notes, labs, imaging, and MAR attached or pushed", checked: true },
          ],
        },
      ],
    }),
  },
  {
    id: "essentia-miller-dwan",
    providerName: "Essentia Health / Miller-Dwan Burn Center",
    shortLabel: "Miller-Dwan / Essentia",
    formTitle: "Miller-Dwan Regional Burn & Chemical/Cold Injury Transfer",
    formCode: "ESSENTIA-MD-BURN",
    scope: "Upper Midwest",
    authorityBadge: "ABA Regional Burn Center",
    summary:
      "Built for Miller-Dwan Burn Center at Essentia Health Duluth serving northern MN & WI, emphasizing chemical decontamination, cold/frostbite exposure, core temperature, and St. Mary's Level 1 trauma/PICU coordination.",
    sourceNote: "Grounded in Miller-Dwan Burn Center & Essentia Health St. Mary's Duluth referral protocol.",
    matchHospital: (h) => /miller[- ]?dwan|essentia/i.test(h.name),
    providerFields: [
      { key: "deconStatus", label: "Chemical / hazmat decontamination status", type: "select", options: ["Thermal burn — N/A", "Dry brush + copious water irrigation completed", "Calcium gluconate gel applied (HF exposure)", "Decontamination in progress — alert receiving ED"] },
      { key: "coreTempWarming", label: "Core temperature & hypothermia prevention", type: "text", placeholder: "e.g. 36.8°C; warm blankets & warmed LR" },
      { key: "traumaPicuCoordination", label: "Essentia St. Mary's L1 Trauma / PICU coordination needed?", type: "select", options: ["No — isolated adult burn", "Yes — pediatric ICU co-management", "Yes — Level 1 trauma co-management"] },
    ],
    buildSections: (values, caseCtx, hospital) => ({
      alertBanner:
        caseCtx.mechanism === "chemical" || Boolean(caseCtx.chemicalAgent)
          ? {
              title: "CHEMICAL BURN DECONTAMINATION VERIFICATION",
              body: `Agent: ${caseCtx.chemicalAgent || "Unspecified chemical"}. Confirm clothing removal, dry brushing if powdered, and irrigation/antidote status before transport.`,
            }
          : undefined,
      sections: [
        coreDemographicsSection(values, caseCtx, hospital),
        clinicalSummarySection(values, caseCtx),
        {
          title: "Miller-Dwan / Essentia Regional Protocol Fields",
          kind: "fields",
          fields: [
            { label: "Decontamination / Chemical Protocol", value: extra(values, "deconStatus", caseCtx.mechanism === "chemical" ? "Irrigation completed — verify agent" : "Thermal burn — N/A"), fullWidth: true },
            { label: "Core Temperature & Active Warming", value: extra(values, "coreTempWarming", "Maintain normothermia (dry sterile cover)") },
            { label: "St. Mary's L1 Trauma / PICU Escalation", value: extra(values, "traumaPicuCoordination", caseCtx.ageYears < 18 ? "Yes — pediatric ICU co-management" : "No — isolated adult burn") },
          ],
        },
      ],
    }),
  },
  {
    id: "cms-emtala",
    providerName: "CMS Federal EMTALA Compliance",
    shortLabel: "CMS EMTALA Transfer",
    formTitle: "EMTALA Memorandum of Transfer & Physician Certification",
    formCode: "CMS-EMTALA-489.24",
    scope: "Nationwide",
    authorityBadge: "42 CFR §489.24 Federal",
    summary:
      "Nationwide federal EMTALA interfacility transfer record covering Medical Screening Exam (MSE), physician risk-vs-benefit certification for unstabilized transfers, patient/representative consent, receiving hospital acceptance, and qualified transport.",
    sourceNote: "Grounded in CMS State Operations Manual Appendix V (42 CFR §489.24 & §489.20).",
    matchHospital: (h) => (h.state ?? "").toUpperCase() !== "MN" && !/burn/i.test(h.name),
    providerFields: [
      { key: "mseCompleted", label: "Medical Screening Examination (MSE) status", type: "select", options: ["Completed — Emergency Medical Condition (EMC) identified", "Completed — Stabilized prior to transfer"] },
      { key: "stabilizationStatus", label: "Stabilization status at departure", type: "select", options: ["Unstabilized — specialized burn/trauma capability unavailable here; benefits outweigh risks", "Stabilized within capability of transferring facility"] },
      { key: "patientConsent", label: "Patient / legal representative consent", type: "select", options: ["Informed consent signed (risks & benefits explained)", "Patient incapacitated — emergency physician certification under §489.24(e)", "Patient requested transfer in writing"] },
      { key: "qualifiedTransport", label: "Qualified personnel & life-support equipment", type: "text", placeholder: "e.g. ALS Paramedic / Flight RN-Medic crew with airway & infusion pumps" },
    ],
    buildSections: (values, caseCtx, hospital) => ({
      alertBanner: {
        title: "FEDERAL EMTALA §489.24 CERTIFICATION & RECEIVING ACCEPTANCE REQUIRED",
        body: "Before departure, document receiving hospital acceptance, physician risk/benefit certification, stabilizing treatment rendered, and all pertinent ED records.",
      },
      sections: [
        coreDemographicsSection(values, caseCtx, hospital),
        clinicalSummarySection(values, caseCtx),
        {
          title: "EMTALA 42 CFR §489.24 Statutory Requirements",
          kind: "fields",
          fields: [
            { label: "Medical Screening Exam (MSE)", value: extra(values, "mseCompleted", "Completed — Emergency Medical Condition (EMC) identified"), fullWidth: true },
            { label: "Stabilization & Risk/Benefit Certification", value: extra(values, "stabilizationStatus", "Unstabilized — specialized burn/trauma capability unavailable here; benefits outweigh risks"), fullWidth: true },
            { label: "Patient / Representative Consent", value: extra(values, "patientConsent", "Informed consent signed (risks & benefits explained)"), fullWidth: true },
            { label: "Qualified Personnel & Equipment", value: extra(values, "qualifiedTransport", caseCtx.transportMode === "air" ? "Critical Care Flight Team (RN/Paramedic)" : "ALS / Critical Care Ground EMS"), fullWidth: true },
          ],
        },
        {
          title: "EMTALA §489.24(e)(2) Mandatory Records Sent",
          kind: "checklist",
          checklist: [
            { label: "Copy of medical screening exam & stabilizing treatment record", checked: true },
            { label: "Signed physician certification of transfer benefits vs risks", checked: Boolean(values.transferringProvider.trim()) },
            { label: "Written consent or emergency medical necessity documentation", checked: true },
            { label: "Receiving hospital acceptance name, time & bed confirmation", checked: Boolean(values.receivingContactName.trim()) },
            { label: "Labs, imaging, ECG, MAR & tetanus/analgesia log", checked: Boolean(values.analgesiaGiven.trim()) },
          ],
        },
      ],
    }),
  },
  {
    id: "aba-jts-burn",
    providerName: "ABA / Joint Trauma System (JTS) Burn Standard",
    shortLabel: "ABA / JTS Burn Flowsheet",
    formTitle: "Burn Center Referral & 24-Hour Resuscitation Transfer Sheet",
    formCode: "ABA-JTS-BURN-CPG",
    scope: "Nationwide",
    authorityBadge: "ABA + JTS Burn CPG",
    summary:
      "Nationwide clinical burn transfer flowsheet combining American Burn Association (ABA) referral triggers with the JTS Burn Resuscitation Worksheet (Parkland/Modified Brooke start rate, time-of-burn clock, pre-transfer intake/output).",
    sourceNote: "Grounded in ABA Burn Center Referral Guidelines & JTS Burn Care Clinical Practice Guideline.",
    matchHospital: (h) => (h.state ?? "").toUpperCase() !== "MN" && /burn/i.test(h.name),
    providerFields: [
      { key: "burnDepthAndRegions", label: "Confirmed burn depth & anatomic distribution", type: "text", placeholder: "e.g. Deep partial / full thickness; face, hands, circumferential chest" },
      { key: "totalFluidsInfused", label: "Total IV fluids infused since burn injury (mL)", type: "text", placeholder: "e.g. 1,200 mL Lactated Ringer's prior to departure" },
      { key: "urineOutputHourly", label: "Foley placed & hourly urine output (mL/hr)", type: "text", placeholder: "Target 30–50 mL/hr adult (0.5–1 mL/kg/hr peds)" },
      { key: "coCyanideScreen", label: "Carboxyhemoglobin / lactate / cyanide exposure screen", type: "text", placeholder: "e.g. Enclosed-space smoke; COHb 12%, hydroxocobalamin considered" },
    ],
    buildSections: (values, caseCtx, hospital) => {
      const rateSummary =
        typeof caseCtx.fluidRateMlHr === "number"
          ? `${caseCtx.fluidRateMlHr} mL/hr LR (${caseCtx.fluidFormula ?? "ABA AST 2 mL × kg × %TBSA / 16"})`
          : "Withheld — confirm patient weight (kg) on calibrated scale";
      return {
        sections: [
          coreDemographicsSection(values, caseCtx, hospital),
          clinicalSummarySection(values, caseCtx),
          {
            title: "ABA Referral Criteria & JTS Resuscitation Flowsheet",
            kind: "fields",
            fields: [
              {
                label: "Burn Depth & Anatomic Involvement",
                value: extra(
                  values,
                  "burnDepthAndRegions",
                  `${caseCtx.burnDepth ?? "unspecified"} · Regions: ${(caseCtx.burnRegions ?? []).join(", ") || "verify exam"}`,
                ),
                fullWidth: true,
              },
              { label: "Verified AST Starting Fluid Rate (First 8h)", value: rateSummary, fullWidth: true },
              { label: "Total Fluid Infused Since Injury", value: extra(values, "totalFluidsInfused") },
              { label: "Foley & Hourly Urine Output", value: extra(values, "urineOutputHourly", "Target 30-50 mL/hr (adult) / 0.5-1 mL/kg/hr (peds)") },
              { label: "COHb / Lactate / Cyanide Screen", value: extra(values, "coCyanideScreen"), fullWidth: true },
            ],
          },
        ],
      };
    },
  },
  {
    id: "cdc-infection-control",
    providerName: "CDC / State Health Inter-Facility Standard",
    shortLabel: "CDC Infection Control",
    formTitle: "Inter-Facility Infection Control & MDRO Transfer Form",
    formCode: "CDC-IC-TRANSFER",
    scope: "Nationwide",
    authorityBadge: "CDC Public Health Standard",
    summary:
      "Nationwide CDC-modeled interfacility infection control packet used by Allina, M Health Fairview, Sanford, UW Health, Kaiser, and HCA facilities to relay isolation precautions, MDRO history, and indwelling lines/devices.",
    sourceNote: "Grounded in CDC Inter-Facility Infection Control Transfer Form template.",
    matchHospital: () => false,
    providerFields: [
      { key: "isolationType", label: "Current isolation precautions", type: "select", options: ["Standard Precautions only", "Contact Precautions", "Droplet Precautions", "Airborne Precautions", "Contact + Airborne (Burn/MDRO)"] },
      { key: "mdroHistory", label: "Known colonization or active infection (MRSA / VRE / C. diff / CRE / C. auris)", type: "text", placeholder: "None known, or list organism + culture date" },
      { key: "indwellingDevices", label: "Indwelling lines, tubes & catheters", type: "text", placeholder: "e.g. 2x 18G peripheral IV, Foley catheter, ETT" },
      { key: "activeAntimicrobials", label: "Active antimicrobials & pending microbiology cultures", type: "text", placeholder: "e.g. None / Cefazolin prophylaxis / Blood cx pending" },
    ],
    buildSections: (values, caseCtx, hospital) => ({
      sections: [
        coreDemographicsSection(values, caseCtx, hospital),
        clinicalSummarySection(values, caseCtx),
        {
          title: "CDC Infection Control & Device Handoff",
          kind: "fields",
          fields: [
            { label: "Current Isolation Precautions", value: extra(values, "isolationType", "Standard Precautions only") },
            { label: "MDRO Colonization / Infection History", value: extra(values, "mdroHistory", "None reported at referring ED") },
            { label: "Indwelling Lines & Devices", value: extra(values, "indwellingDevices", "Peripheral IV(s) — verify patency"), fullWidth: true },
            { label: "Active Antimicrobials & Pending Cultures", value: extra(values, "activeAntimicrobials", "None"), fullWidth: true },
          ],
        },
        {
          title: "CDC Infection Prevention Checklist",
          kind: "checklist",
          checklist: [
            { label: "Receiving bed / isolation room requirement communicated", checked: true },
            { label: "Microbiology culture reports & sensitivities enclosed if positive", checked: Boolean(extra(values, "mdroHistory", "").trim()) },
            { label: "All vascular access & urinary catheters dated and documented", checked: Boolean(extra(values, "indwellingDevices", "").trim()) },
          ],
        },
      ],
    }),
  },
];

export function getTemplateById(id: TransferTemplateId | string | undefined): TransferTemplateDef {
  return TRANSFER_TEMPLATES.find((t) => t.id === id) ?? TRANSFER_TEMPLATES[0]!;
}

export function recommendTemplateForHospital(hospital: TransferHospitalCtx): TransferTemplateId {
  // Prefer specific MN health-system burn/trauma centers before the generic MN MHA form,
  // and specific out-of-state burn center protocols before generic CMS EMTALA.
  const priorityOrder: TransferTemplateId[] = [
    "healthpartners-regions",
    "hennepin-burn-trauma",
    "mayo-clinic",
    "essentia-miller-dwan",
    "mn-mha",
    "aba-jts-burn",
    "cms-emtala",
  ];
  for (const id of priorityOrder) {
    const def = getTemplateById(id);
    if (def.matchHospital(hospital)) return def.id;
  }
  return (hospital.state ?? "").toUpperCase() === "MN" ? "mn-mha" : "cms-emtala";
}

export function buildInitialFormValues(caseCtx: TransferCaseCtx, hospital: TransferHospitalCtx): TransferFormValues {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const timeStr = now.toTimeString().slice(0, 5);
  const templateId = recommendTemplateForHospital(hospital);
  const tpl = getTemplateById(templateId);

  const providerExtras: Record<string, string> = {};
  for (const pf of tpl.providerFields) {
    if (typeof pf.defaultValue === "function") {
      providerExtras[pf.key] = pf.defaultValue(caseCtx, hospital);
    } else if (typeof pf.defaultValue === "string") {
      providerExtras[pf.key] = pf.defaultValue;
    }
  }

  const fluidStr =
    typeof caseCtx.fluidRateMlHr === "number"
      ? `${caseCtx.fluidRateMlHr} mL/hr Lactated Ringer's (${caseCtx.fluidFormula ?? "ABA AST"})`
      : "";

  return {
    patientLastName: "",
    patientFirstName: "",
    patientDob: "",
    patientSex: "",
    patientMrn: "",
    dateOfTransfer: todayStr,
    timeOfInjury: "",
    transferringFacility: "",
    transferringContactName: "",
    transferringPhone: "",
    transferringProvider: "",
    nurseGivingReport: "",
    receivingContactName: "",
    receivingPhone: "",
    primaryDiagnosis: buildAutoDiagnosis(caseCtx),
    reasonForTransfer: buildAutoReason(caseCtx),
    allergies: "",
    codeStatus: "Full Code",
    vitalsAtTransfer: "",
    gcsScore: "15",
    ivAccessAndFluids: fluidStr,
    analgesiaGiven: "",
    tetanusStatus: "",
    formCompletedBy: "",
    formCompletionDateTime: `${todayStr} ${timeStr}`,
    providerExtras,
  };
}

export function buildDemoFormValues(current: TransferFormValues, caseCtx: TransferCaseCtx): TransferFormValues {
  const now = new Date();
  const timeStr = now.toTimeString().slice(0, 5);
  return {
    ...current,
    patientLastName: current.patientLastName || "Doe",
    patientFirstName: current.patientFirstName || "Jordan",
    patientDob: current.patientDob || "1984-05-14",
    patientSex: current.patientSex || "M",
    patientMrn: current.patientMrn || "MRN-840514",
    timeOfInjury: current.timeOfInjury || `${current.dateOfTransfer} ${timeStr}`,
    transferringFacility: current.transferringFacility || "Essentia Health St. Joseph's Medical Center — Brainerd, MN",
    transferringContactName: current.transferringContactName || "Morgan Larson, RN",
    transferringPhone: current.transferringPhone || "(218) 829-2861",
    transferringProvider: current.transferringProvider || "Dr. Alex Patel, MD (ED Attending)",
    nurseGivingReport: current.nurseGivingReport || "Morgan Larson, RN",
    receivingContactName: current.receivingContactName || "Burn Attending On-Call",
    receivingPhone: current.receivingPhone || "(612) 873-3000",
    allergies: current.allergies || "NKDA",
    vitalsAtTransfer: current.vitalsAtTransfer || "134/82 mmHg · HR 104 · 36.7°C · RR 20 · SpO2 97% on 4L NC",
    gcsScore: current.gcsScore || "15",
    ivAccessAndFluids:
      current.ivAccessAndFluids ||
      (typeof caseCtx.fluidRateMlHr === "number"
        ? `2x 18G IV; Lactated Ringer's at ${caseCtx.fluidRateMlHr} mL/hr`
        : "2x 18G IV; Lactated Ringer's running"),
    analgesiaGiven: current.analgesiaGiven || "Fentanyl 50 mcg IV x2 prior to transport",
    tetanusStatus: current.tetanusStatus || "Tdap updated in ED",
    formCompletedBy: current.formCompletedBy || "Morgan Larson, RN",
  };
}

export function buildRenderedDocument(
  templateId: TransferTemplateId,
  values: TransferFormValues,
  hospital: TransferHospitalCtx,
  caseCtx: TransferCaseCtx,
): RenderedPaperworkDocument {
  const tpl = getTemplateById(templateId);
  const built = tpl.buildSections(values, caseCtx, hospital);
  const cityState = [hospital.city, hospital.state].filter(Boolean).join(", ");
  const generatedAt = new Date().toISOString();

  return {
    templateId: tpl.id,
    providerName: tpl.providerName,
    shortLabel: tpl.shortLabel,
    formTitle: tpl.formTitle,
    formCode: tpl.formCode,
    scope: tpl.scope,
    authorityBadge: tpl.authorityBadge,
    caseId: caseCtx.caseId,
    generatedAt,
    receivingHospital: {
      name: hospital.name,
      cityState,
    },
    alertBanner: built.alertBanner,
    sections: built.sections,
    signatures: [
      {
        role: "Transferring Physician / QMP",
        printedName: v(values.transferringProvider),
        timestamp: v(values.formCompletionDateTime),
      },
      {
        role: "Nurse Giving Report / Completed By",
        printedName: v(values.nurseGivingReport || values.formCompletedBy),
        timestamp: v(values.formCompletionDateTime),
      },
      {
        role: "Receiving Center Acceptance",
        printedName: v(values.receivingContactName),
        timestamp: "Confirm at handoff",
      },
    ],
    footer: `${tpl.sourceNote} Generated by Triaggent BurnRoute (${tpl.formCode}) to assist clinical handoff — verify final orders & signatures with treating clinicians.`,
  };
}

export function buildPlainTextSummary(doc: RenderedPaperworkDocument): string {
  const lines: string[] = [
    `=== ${doc.providerName} — ${doc.formTitle} (${doc.formCode}) ===`,
    `Case: ${doc.caseId} | Receiving: ${doc.receivingHospital.name}${doc.receivingHospital.cityState ? ` (${doc.receivingHospital.cityState})` : ""}`,
    `Generated: ${doc.generatedAt}`,
    "",
  ];
  if (doc.alertBanner) {
    lines.push(`[!] ${doc.alertBanner.title}: ${doc.alertBanner.body}`, "");
  }
  for (const sec of doc.sections) {
    lines.push(`-- ${sec.title.toUpperCase()} --`);
    if (sec.fields) {
      for (const f of sec.fields) {
        lines.push(`${f.label}: ${f.value}`);
      }
    }
    if (sec.checklist) {
      for (const item of sec.checklist) {
        lines.push(`[${item.checked ? "X" : " "}] ${item.label}${item.note ? ` (${item.note})` : ""}`);
      }
    }
    if (sec.narrative) {
      lines.push(sec.narrative);
    }
    lines.push("");
  }
  lines.push("-- SIGNATURES --");
  for (const sig of doc.signatures) {
    lines.push(`${sig.role}: ${sig.printedName} (${sig.timestamp})`);
  }
  return lines.join("\n");
}

export function buildOutlookMailtoUrl(doc: RenderedPaperworkDocument, filename: string): string {
  // Intentionally omit any recipient email address before '?' so Outlook opens a
  // fresh compose window ready for the clinician to type the transfer center address.
  const patientName = doc.sections[0]?.fields
    ? `${doc.sections[0].fields[0]?.value ?? "Patient"}, ${doc.sections[0].fields[1]?.value ?? ""}`.replace(/,\s*$/, "")
    : "Burn Transfer Patient";
  const subject = `[Transfer Paperwork] ${doc.receivingHospital.name} — ${doc.formCode} (Case ${doc.caseId.slice(0, 8)})`;

  const core = doc.sections[0]?.fields ?? [];
  const clin = doc.sections[1]?.fields ?? [];
  const pick = (arr: PaperworkFieldEntry[], key: string) =>
    arr.find((f) => f.label.toLowerCase().includes(key.toLowerCase()))?.value ?? "—";

  const bodyLines = [
    `Transfer Paperwork Packet: ${doc.providerName} — ${doc.formTitle} (${doc.formCode})`,
    `Receiving Hospital: ${doc.receivingHospital.name}${doc.receivingHospital.cityState ? ` (${doc.receivingHospital.cityState})` : ""}`,
    `Case ID: ${doc.caseId.slice(0, 8)}`,
    "",
    `Patient: ${patientName} | DOB: ${pick(core, "date of birth")} | Age/Sex: ${pick(core, "age / sex")} | Weight: ${pick(core, "weight")}`,
    `Transferring Facility: ${pick(core, "transferring facility")}`,
    `Transferring Contact: ${pick(core, "transferring contact")} | Provider: ${pick(core, "transferring provider")}`,
    `Mode / ETA: ${pick(core, "mode")}`,
    "",
    `Primary Diagnosis: ${pick(clin, "primary diagnosis")}`,
    `Vitals: ${pick(clin, "vitals")}`,
    `IV / Fluids: ${pick(clin, "iv access")}`,
    `Airway Screen: ${pick(clin, "inhalation")}`,
    "",
    `Please attach downloaded file: ${filename}`,
  ];

  // Keep total mailto URI safely under Windows Outlook's ~2000-character URI limit.
  let body = bodyLines.join("\n");
  let url = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  while (url.length > 1750 && body.length > 200) {
    body = `${body.slice(0, Math.floor(body.length * 0.85))}\n...[truncated — see attached ${filename}]`;
    url = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
  return url;
}
