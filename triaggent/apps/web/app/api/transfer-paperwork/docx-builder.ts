import { deflateRawSync } from "node:zlib";
import type { RenderedPaperworkDocument } from "../../intake/transferTemplates";

// Zero-dependency OOXML (.docx) generator built over standard Node zlib.
// Avoids adding external npm packages to apps/web while producing valid,
// Microsoft Word / LibreOffice / Google Docs compatible .docx archives.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface ZipInputEntry {
  name: string;
  data: Buffer;
}

function buildZipBuffer(entries: ZipInputEntry[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const raw = entry.data;
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
    localHeader.writeUInt16LE(20, 4); // version needed: 2.0
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // compression method: deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localChunks.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // PK\x01\x02
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12); // mod time
    centralHeader.writeUInt16LE(0x5421, 14); // mod date
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // PK\x05\x06
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // start disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localChunks, centralDir, eocd]);
}

function xmlEscape(text: string): string {
  // Strip XML-illegal ASCII control chars other than \t, \n, \r.
  const cleaned = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ");
  return cleaned
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function runXml(text: string, opts?: { bold?: boolean; italic?: boolean; sizeHalfPt?: number; color?: string }): string {
  const rPr: string[] = [`<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>`];
  if (opts?.bold) rPr.push("<w:b/>");
  if (opts?.italic) rPr.push("<w:i/>");
  if (opts?.sizeHalfPt) {
    rPr.push(`<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>`);
  }
  if (opts?.color) {
    rPr.push(`<w:color w:val="${opts.color}"/>`);
  }
  const lines = text.split(/\r?\n/);
  const parts = lines.map((line, idx) => {
    const br = idx > 0 ? "<w:br/>" : "";
    return `${br}<w:t xml:space="preserve">${xmlEscape(line)}</w:t>`;
  });
  return `<w:r><w:rPr>${rPr.join("")}</w:rPr>${parts.join("")}</w:r>`;
}

function paragraphXml(
  runs: string,
  opts?: {
    align?: "left" | "center" | "right";
    spaceBefore?: number;
    spaceAfter?: number;
    shadingFill?: string;
    borderBottomColor?: string;
  },
): string {
  const pPr: string[] = [];
  if (opts?.spaceBefore !== undefined || opts?.spaceAfter !== undefined) {
    pPr.push(
      `<w:spacing w:before="${opts?.spaceBefore ?? 0}" w:after="${opts?.spaceAfter ?? 80}"/>`,
    );
  } else {
    pPr.push(`<w:spacing w:after="80"/>`);
  }
  if (opts?.align) {
    pPr.push(`<w:jc w:val="${opts.align}"/>`);
  }
  if (opts?.shadingFill) {
    pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shadingFill}"/>`);
  }
  if (opts?.borderBottomColor) {
    pPr.push(
      `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${opts.borderBottomColor}"/></w:pBdr>`,
    );
  }
  return `<w:p><w:pPr>${pPr.join("")}</w:pPr>${runs}</w:p>`;
}

function kvTableRowXml(label: string, value: string): string {
  return (
    `<w:tr>` +
    `<w:tc><w:tcPr><w:tcW w:w="3200" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/></w:tcPr>` +
    paragraphXml(runXml(label, { bold: true, sizeHalfPt: 19, color: "334155" }), { spaceAfter: 40 }) +
    `</w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:w="6160" w:type="dxa"/></w:tcPr>` +
    paragraphXml(runXml(value, { sizeHalfPt: 20, color: "0F172A" }), { spaceAfter: 40 }) +
    `</w:tc>` +
    `</w:tr>`
  );
}

function tableWrapXml(rowsXml: string): string {
  return (
    `<w:tbl>` +
    `<w:tblPr>` +
    `<w:tblW w:w="9360" w:type="dxa"/>` +
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `<w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>` +
    `<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>` +
    `</w:tblBorders>` +
    `<w:tblCellMar>` +
    `<w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/>` +
    `<w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/>` +
    `</w:tblCellMar>` +
    `</w:tblPr>` +
    rowsXml +
    `</w:tbl>`
  );
}

function buildDocumentXml(doc: RenderedPaperworkDocument): string {
  const blocks: string[] = [];

  // Title banner
  blocks.push(
    paragraphXml(
      runXml(doc.providerName.toUpperCase(), { bold: true, sizeHalfPt: 18, color: "C2410C" }),
      { spaceAfter: 40 },
    ),
  );
  blocks.push(
    paragraphXml(
      runXml(doc.formTitle, { bold: true, sizeHalfPt: 32, color: "0F172A" }),
      { spaceAfter: 40 },
    ),
  );
  blocks.push(
    paragraphXml(
      runXml(
        `Form ${doc.formCode} · ${doc.authorityBadge} · Case ${doc.caseId.slice(0, 8)} · Receiving: ${doc.receivingHospital.name}${
          doc.receivingHospital.cityState ? ` (${doc.receivingHospital.cityState})` : ""
        }`,
        { sizeHalfPt: 18, color: "475569" },
      ),
      { spaceAfter: 160, borderBottomColor: "CBD5E1" },
    ),
  );

  // Alert banner
  if (doc.alertBanner) {
    blocks.push(
      paragraphXml(
        runXml(`ALERT: ${doc.alertBanner.title} — `, { bold: true, sizeHalfPt: 20, color: "991B1B" }) +
          runXml(doc.alertBanner.body, { sizeHalfPt: 19, color: "7F1D1D" }),
        { spaceBefore: 80, spaceAfter: 140, shadingFill: "FEE2E2" },
      ),
    );
  }

  // Document sections
  for (const sec of doc.sections) {
    blocks.push(
      paragraphXml(
        runXml(sec.title.toUpperCase(), { bold: true, sizeHalfPt: 21, color: "1E293B" }),
        { spaceBefore: 180, spaceAfter: 80, borderBottomColor: "E2E8F0" },
      ),
    );

    if (sec.fields && sec.fields.length > 0) {
      const rows = sec.fields.map((f) => kvTableRowXml(f.label, f.value)).join("");
      blocks.push(tableWrapXml(rows));
      blocks.push(paragraphXml("", { spaceAfter: 80 }));
    }

    if (sec.checklist && sec.checklist.length > 0) {
      for (const item of sec.checklist) {
        const glyph = item.checked ? "[X] " : "[ ] ";
        const note = item.note ? ` (${item.note})` : "";
        blocks.push(
          paragraphXml(
            runXml(glyph, { bold: true, sizeHalfPt: 20, color: item.checked ? "047857" : "64748B" }) +
              runXml(`${item.label}${note}`, { sizeHalfPt: 20, color: "0F172A" }),
            { spaceAfter: 50 },
          ),
        );
      }
    }

    if (sec.narrative) {
      blocks.push(
        paragraphXml(runXml(sec.narrative, { sizeHalfPt: 20, color: "0F172A" }), { spaceAfter: 100 }),
      );
    }
  }

  // Signature block
  blocks.push(
    paragraphXml(
      runXml("SIGNATURES & HANDOFF ATTESTATION", { bold: true, sizeHalfPt: 21, color: "1E293B" }),
      { spaceBefore: 200, spaceAfter: 80, borderBottomColor: "E2E8F0" },
    ),
  );
  const sigRows = doc.signatures
    .map((s) => kvTableRowXml(s.role, `${s.printedName}   ·   Date/Time: ${s.timestamp}`))
    .join("");
  blocks.push(tableWrapXml(sigRows));

  // Footer note
  blocks.push(
    paragraphXml(
      runXml(doc.footer, { italic: true, sizeHalfPt: 16, color: "64748B" }),
      { spaceBefore: 200, spaceAfter: 40, align: "center" },
    ),
  );

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>` +
    blocks.join("") +
    `<w:sectPr>` +
    `<w:pgSz w:w="12240" w:h="15840"/>` +
    `<w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="360" w:footer="360" w:gutter="0"/>` +
    `</w:sectPr>` +
    `</w:body>` +
    `</w:document>`
  );
}

const CONTENT_TYPES_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
  `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
  `<Default Extension="xml" ContentType="application/xml"/>` +
  `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
  `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
  `</Types>`;

const ROOT_RELS_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
  `</Relationships>`;

const DOC_RELS_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
  `</Relationships>`;

const STYLES_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal">` +
  `<w:name w:val="Normal"/>` +
  `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>` +
  `</w:style>` +
  `</w:styles>`;

export function buildTransferDocxBuffer(doc: RenderedPaperworkDocument): Buffer {
  const documentXml = buildDocumentXml(doc);
  return buildZipBuffer([
    { name: "[Content_Types].xml", data: Buffer.from(CONTENT_TYPES_XML, "utf8") },
    { name: "_rels/.rels", data: Buffer.from(ROOT_RELS_XML, "utf8") },
    { name: "word/_rels/document.xml.rels", data: Buffer.from(DOC_RELS_XML, "utf8") },
    { name: "word/styles.xml", data: Buffer.from(STYLES_XML, "utf8") },
    { name: "word/document.xml", data: Buffer.from(documentXml, "utf8") },
  ]);
}
