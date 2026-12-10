import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildOutlookMailtoUrl,
  buildPlainTextSummary,
  buildRenderedDocument,
  getTemplateById,
  type TransferCaseCtx,
  type TransferFormValues,
  type TransferHospitalCtx,
  type TransferTemplateId,
} from "../../intake/transferTemplates";
import { auditNonBlocking } from "../_lib/audit";
import { buildTransferDocxBuffer } from "./docx-builder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TemplateIdSchema = z.enum([
  "mn-mha",
  "healthpartners-regions",
  "hennepin-burn-trauma",
  "mayo-clinic",
  "essentia-miller-dwan",
  "cms-emtala",
  "aba-jts-burn",
  "cdc-infection-control",
]);

const RequestSchema = z.object({
  templateId: TemplateIdSchema.default("mn-mha"),
  caseId: z.string().min(1).max(120),
  format: z.enum(["json", "docx"]).default("json"),
  hospital: z.object({
    hospitalId: z.string().min(1).max(120),
    name: z.string().min(1).max(200),
    city: z.string().max(120).optional(),
    state: z.string().max(20).optional(),
    transferProtocol: z
      .object({
        acceptsCriteria: z.string().optional(),
        requiredFields: z.array(z.string()).optional(),
        sourceUrl: z.string().optional(),
      })
      .optional(),
  }),
  caseCtx: z
    .object({
      ageYears: z.number().nonnegative().default(0),
      weightKg: z.number().positive().optional(),
      tbsaPercent: z.number().min(0).max(100).default(0),
      mechanism: z.string().default("flame"),
      additionalMechanisms: z.array(z.string()).optional(),
      inhalationInjury: z.boolean().default(false),
      comorbidities: z.array(z.string()).default([]),
      burnDepth: z.string().optional(),
      burnRegions: z.array(z.string()).optional(),
      electricalVoltage: z.string().optional(),
      inhalationSigns: z.array(z.string()).optional(),
      chemicalAgent: z.string().optional(),
      notes: z.string().optional(),
      fluidRateMlHr: z.number().nonnegative().optional(),
      fluidFormula: z.string().optional(),
      transportMode: z.enum(["ground", "air"]).optional(),
      transportMinutes: z.number().nonnegative().optional(),
    })
    .optional(),
  fields: z.object({
    patientLastName: z.string().default(""),
    patientFirstName: z.string().default(""),
    patientDob: z.string().default(""),
    patientSex: z.string().default(""),
    patientMrn: z.string().default(""),
    dateOfTransfer: z.string().default(""),
    timeOfInjury: z.string().default(""),
    transferringFacility: z.string().default(""),
    transferringContactName: z.string().default(""),
    transferringPhone: z.string().default(""),
    transferringProvider: z.string().default(""),
    nurseGivingReport: z.string().default(""),
    receivingContactName: z.string().default(""),
    receivingPhone: z.string().default(""),
    primaryDiagnosis: z.string().default(""),
    reasonForTransfer: z.string().default(""),
    allergies: z.string().default(""),
    codeStatus: z.string().default("Full Code"),
    vitalsAtTransfer: z.string().default(""),
    gcsScore: z.string().default("15"),
    ivAccessAndFluids: z.string().default(""),
    analgesiaGiven: z.string().default(""),
    tetanusStatus: z.string().default(""),
    formCompletedBy: z.string().default(""),
    formCompletionDateTime: z.string().default(""),
    providerExtras: z.record(z.string(), z.string()).default({}),
  }),
});

function buildSafeFilename(templateId: TransferTemplateId, caseId: string): string {
  const shortCase = caseId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 8) || "case";
  const safeTpl = templateId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `Triaggent_${safeTpl}_${shortCase}.docx`;
}

export async function POST(req: Request) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation failed", details: parsed.error.flatten() },
      { status: 422 },
    );
  }

  const data = parsed.data;
  const tpl = getTemplateById(data.templateId);

  const hospital: TransferHospitalCtx = {
    hospitalId: data.hospital.hospitalId,
    name: data.hospital.name,
    city: data.hospital.city,
    state: data.hospital.state,
    transferProtocol: data.hospital.transferProtocol,
  };

  const caseCtx: TransferCaseCtx = {
    caseId: data.caseId,
    ageYears: data.caseCtx?.ageYears ?? 0,
    weightKg: data.caseCtx?.weightKg,
    tbsaPercent: data.caseCtx?.tbsaPercent ?? 0,
    mechanism: data.caseCtx?.mechanism ?? "flame",
    additionalMechanisms: data.caseCtx?.additionalMechanisms,
    inhalationInjury: data.caseCtx?.inhalationInjury ?? false,
    comorbidities: data.caseCtx?.comorbidities ?? [],
    burnDepth: data.caseCtx?.burnDepth,
    burnRegions: data.caseCtx?.burnRegions,
    electricalVoltage: data.caseCtx?.electricalVoltage,
    inhalationSigns: data.caseCtx?.inhalationSigns,
    chemicalAgent: data.caseCtx?.chemicalAgent,
    notes: data.caseCtx?.notes,
    fluidRateMlHr: data.caseCtx?.fluidRateMlHr,
    fluidFormula: data.caseCtx?.fluidFormula,
    transportMode: data.caseCtx?.transportMode,
    transportMinutes: data.caseCtx?.transportMinutes,
  };

  const values: TransferFormValues = data.fields;
  const doc = buildRenderedDocument(tpl.id, values, hospital, caseCtx);
  const docxBuf = buildTransferDocxBuffer(doc);
  const filename = buildSafeFilename(tpl.id, data.caseId);
  const plainTextSummary = buildPlainTextSummary(doc);
  const mailtoUrl = buildOutlookMailtoUrl(doc, filename);

  auditNonBlocking(
    "transfer_paperwork_generated",
    {
      template_id: tpl.id,
      form_code: tpl.formCode,
      provider_name: tpl.providerName,
      hospital_id: hospital.hospitalId,
      hospital_name: hospital.name,
      hospital_state: hospital.state ?? null,
      size_bytes: docxBuf.length,
    },
    data.caseId,
  );

  if (data.format === "docx") {
    return new NextResponse(new Uint8Array(docxBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json({
    ok: true,
    templateId: tpl.id,
    templateName: tpl.formTitle,
    providerName: tpl.providerName,
    formCode: tpl.formCode,
    filename,
    generatedAt: doc.generatedAt,
    sizeBytes: docxBuf.length,
    docxBase64: docxBuf.toString("base64"),
    document: doc,
    plainTextSummary,
    mailtoUrl,
  });
}
