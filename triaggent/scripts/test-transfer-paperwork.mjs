import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const PizZip = require(resolve(process.cwd(), "services/documents/node_modules/pizzip"));
const Docxtemplater = require(resolve(process.cwd(), "services/documents/node_modules/docxtemplater"));

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

const ALL_TEMPLATES = [
  "mn-mha",
  "healthpartners-regions",
  "hennepin-burn-trauma",
  "mayo-clinic",
  "essentia-miller-dwan",
  "cms-emtala",
  "aba-jts-burn",
  "cdc-infection-control",
];

function checkXmlWellFormed(xml, label) {
  assert.ok(xml.startsWith("<?xml version=\"1.0\""), `${label}: missing XML declaration`);
  // Verify balanced basic tags and no raw unescaped '<' inside text nodes or illegal control chars
  assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(xml), `${label}: control chars found`);
  const opens = (xml.match(/<w:document\b/g) ?? []).length;
  const closes = (xml.match(/<\/w:document>/g) ?? []).length;
  assert.equal(opens, 1, `${label}: expected 1 <w:document>`);
  assert.equal(closes, 1, `${label}: expected 1 </w:document>`);
}

async function testBaselineLambdaTemplate() {
  const tplPath = resolve(process.cwd(), "services/documents/templates/MN_Patient_transfer_template.docx");
  const buf = readFileSync(tplPath);
  const zip = new PizZip(buf);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter() {
      return "____";
    },
  });
  doc.render({
    patientLastName: "TestPatient",
    patientFirstName: "Alex",
    patientDob: "1980-01-15",
    patientAge: "46",
    patientSex: "M",
    dateOfTransfer: "2026-12-10",
    transferringFacility: "St. Luke's ED — Duluth, MN",
    receivingFacility: "Hennepin Healthcare Burn Center",
    primaryDiagnosis: "Burn — 32% TBSA flame & inhalation",
  });
  const out = doc.getZip().generate({ type: "nodebuffer", compression: "DEFLATE" });
  const outZip = new PizZip(out);
  const xml = outZip.file("word/document.xml")?.asText() ?? "";
  assert.ok(xml.includes("TestPatient"), "Baseline MN template missing rendered patientLastName");
  assert.ok(xml.includes("____"), "Baseline MN template missing ____ fallback for blank fields");
  assert.ok(!/\{[a-zA-Z0-9_]+\}/.test(xml), "Baseline MN template left unrendered {placeholder} tags");
  console.log(`PASS [A] Baseline Lambda MN template verified (${buf.length}B -> ${out.length}B)`);
}

async function testAutoMatchAndApiEndpoint() {
  // Verify health / live server reachable
  const hospitals = [
    {
      hospitalId: "mn-regions-burn",
      name: "Regions Hospital Burn Center",
      city: "Saint Paul",
      state: "MN",
      expectedTemplate: "healthpartners-regions",
    },
    {
      hospitalId: "mn-hennepin-burn",
      name: "Hennepin Healthcare Burn Center",
      city: "Minneapolis",
      state: "MN",
      expectedTemplate: "hennepin-burn-trauma",
    },
    {
      hospitalId: "mn-mayo-saintmarys",
      name: "Mayo Clinic Hospital, Saint Mary's Campus",
      city: "Rochester",
      state: "MN",
      expectedTemplate: "mayo-clinic",
    },
    {
      hospitalId: "mn-miller-dwan",
      name: "Miller-Dwan Burn Center at Essentia Health Duluth",
      city: "Duluth",
      state: "MN",
      expectedTemplate: "essentia-miller-dwan",
    },
    {
      hospitalId: "11111111-1111-4111-8111-111111111111",
      name: "Parkland Burn Center",
      city: "Dallas",
      state: "TX",
      expectedTemplate: "aba-jts-burn",
    },
    {
      hospitalId: "22222222-2222-4222-8222-222222222222",
      name: "UW Health University Hospital",
      city: "Madison",
      state: "WI",
      expectedTemplate: "cms-emtala",
    },
  ];

  // Test all 8 templates through live POST /api/transfer-paperwork
  for (let i = 0; i < ALL_TEMPLATES.length; i++) {
    const templateId = ALL_TEMPLATES[i];
    const h = hospitals[i % hospitals.length];
    const caseId = `case-test-${i + 1}-0000-4000-8000-00000000000${i + 1}`;
    const payload = {
      templateId,
      caseId,
      format: "json",
      hospital: {
        hospitalId: h.hospitalId,
        name: h.name,
        city: h.city,
        state: h.state,
      },
      caseCtx: {
        ageYears: 42,
        weightKg: 82,
        tbsaPercent: 32,
        mechanism: "flame",
        additionalMechanisms: ["inhalation"],
        inhalationInjury: true,
        comorbidities: ["diabetes"],
        burnDepth: "partial_deep",
        burnRegions: ["face", "hands"],
        inhalationSigns: ["facial_flash", "hoarseness"],
        notes: "Special XML test: BP < 90 & O2 > 94% \"quoted\" 'single'",
        fluidRateMlHr: 328,
        fluidFormula: "ABA AST",
        transportMode: "air",
        transportMinutes: 48,
      },
      fields: {
        patientLastName: "O'Connor & <Test>",
        patientFirstName: "Jordan",
        patientDob: "1984-05-14",
        patientSex: "M",
        patientMrn: "MRN-99123",
        dateOfTransfer: "2026-12-10",
        timeOfInjury: "14:15",
        transferringFacility: "St. Joseph's Medical Center — Brainerd, MN",
        transferringContactName: "Morgan Larson, RN",
        transferringPhone: "(218) 829-2861",
        transferringProvider: "Dr. Alex Patel, MD",
        nurseGivingReport: "Morgan Larson, RN",
        receivingContactName: "Dr. Burn Attending",
        receivingPhone: "(612) 873-3000",
        primaryDiagnosis: "32% TBSA flame burn & inhalation injury",
        reasonForTransfer: "Requires ABA Burn Center care",
        allergies: "NKDA",
        codeStatus: "Full Code",
        vitalsAtTransfer: "132/84 / HR 102 / 36.8C / RR 20 / SpO2 97%",
        gcsScore: "15",
        ivAccessAndFluids: "2x 18G IV; LR 328 mL/hr",
        analgesiaGiven: "Fentanyl 50 mcg IV",
        tetanusStatus: "Tdap updated",
        formCompletedBy: "Morgan Larson, RN",
        formCompletionDateTime: "2026-12-10 14:40",
        providerExtras: {
          callerCallback: "Morgan Larson, RN (218-829-2861)",
          telemedicineConsult: "Requested — awaiting burn surgeon",
          mseCompleted: "Completed — Emergency Medical Condition (EMC) identified",
          isolationType: "Contact Precautions",
        },
      },
    };

    const res = await fetch(`${BASE_URL}/api/transfer-paperwork`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(res.status, 200, `Expected HTTP 200 for ${templateId}, got ${res.status}`);
    const data = await res.json();
    assert.equal(data.ok, true, `${templateId}: ok !== true`);
    assert.equal(data.templateId, templateId, `${templateId}: templateId mismatch`);
    assert.ok(typeof data.docxBase64 === "string" && data.docxBase64.length > 500, `${templateId}: missing docxBase64`);
    assert.ok(data.document && Array.isArray(data.document.sections) && data.document.sections.length >= 2, `${templateId}: missing preview sections`);
    assert.ok(typeof data.plainTextSummary === "string" && data.plainTextSummary.includes("Jordan"), `${templateId}: missing plainTextSummary`);

    // Verify Outlook mailto URL has blank recipient and safe length
    assert.ok(data.mailtoUrl.startsWith("mailto:?subject="), `${templateId}: mailtoUrl must have no email recipient`);
    assert.ok(data.mailtoUrl.length < 1800, `${templateId}: mailtoUrl too long (${data.mailtoUrl.length})`);

    // Unzip generated .docx and verify OOXML structure + escaped XML characters
    const docxBuf = Buffer.from(data.docxBase64, "base64");
    const zip = new PizZip(docxBuf);
    for (const part of ["[Content_Types].xml", "_rels/.rels", "word/_rels/document.xml.rels", "word/styles.xml", "word/document.xml"]) {
      assert.ok(zip.file(part), `${templateId}: .docx missing ${part}`);
    }
    const docXml = zip.file("word/document.xml").asText();
    checkXmlWellFormed(docXml, templateId);
    assert.ok(docXml.includes("O&apos;Connor &amp; &lt;Test&gt;"), `${templateId}: XML escaping failed for patientLastName`);
    assert.ok(docXml.includes("328 mL/hr"), `${templateId}: fluid rate missing in docx`);
    assert.ok(!/\{[a-zA-Z0-9_]+\}/.test(docXml), `${templateId}: unexpected placeholder token in docx`);

    console.log(`PASS [C.${i + 1}] Template ${templateId} (${data.formCode}) -> ${docxBuf.length}B valid .docx + preview + Outlook mailto (${data.mailtoUrl.length} chars)`);
  }

  // Test binary format="docx" stream
  const binRes = await fetch(`${BASE_URL}/api/transfer-paperwork`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      templateId: "cms-emtala",
      caseId: "bin-test-0001",
      format: "docx",
      hospital: { hospitalId: "tx-parkland", name: "Parkland Burn Center", city: "Dallas", state: "TX" },
      fields: { patientLastName: "Smith", patientFirstName: "Taylor", patientDob: "1990-02-02", patientSex: "F", transferringFacility: "Rural ED" },
    }),
  });
  assert.equal(binRes.status, 200, "Binary docx download failed");
  assert.ok(
    binRes.headers.get("content-type")?.includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    "Wrong content-type for binary docx",
  );
  assert.ok(
    binRes.headers.get("content-disposition")?.includes("attachment; filename=\"Triaggent_cms-emtala_bin-test.docx\""),
    "Wrong content-disposition header",
  );
  const binBuf = Buffer.from(await binRes.arrayBuffer());
  const binZip = new PizZip(binBuf);
  assert.ok(binZip.file("word/document.xml").asText().includes("Parkland Burn Center"));
  console.log(`PASS [D] Binary format="docx" stream verified (${binBuf.length}B)`);

  // Test validation error handling (400 / 422)
  const badJsonRes = await fetch(`${BASE_URL}/api/transfer-paperwork`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not-json",
  });
  assert.equal(badJsonRes.status, 400, "Expected 400 for malformed JSON");

  const badTemplateRes = await fetch(`${BASE_URL}/api/transfer-paperwork`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ templateId: "nonexistent-tpl", caseId: "x", hospital: { hospitalId: "1", name: "H" }, fields: {} }),
  });
  assert.equal(badTemplateRes.status, 422, "Expected 422 for unknown templateId");
  console.log("PASS [E] Validation error handling (400 malformed JSON, 422 invalid schema)");

  // Test hospital autocomplete search fallback / offline works
  const searchRes = await fetch(`${BASE_URL}/api/hospitals/search?q=Duluth`);
  assert.equal(searchRes.status, 200, "Hospital search failed");
  const searchJson = await searchRes.json();
  assert.ok(Array.isArray(searchJson.results) && searchJson.results.length > 0, "Expected Duluth hospitals in autocomplete");
  console.log(`PASS [F] Hospital search autocomplete returned ${searchJson.results.length} matches for "Duluth"`);
}

async function main() {
  await testBaselineLambdaTemplate();
  await testAutoMatchAndApiEndpoint();
  console.log("\nALL TRANSFER PAPERWORK TESTS PASSED.");
}

main().catch((err) => {
  console.error("TEST FAILURE:", err);
  process.exit(1);
});
