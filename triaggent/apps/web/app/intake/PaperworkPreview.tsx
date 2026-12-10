"use client";

import { AlertIcon, Badge, CheckIcon } from "../components/ui";
import type { RenderedPaperworkDocument } from "./transferTemplates";

export function PaperworkPreview({ doc }: { doc: RenderedPaperworkDocument }) {
  return (
    <article
      aria-label={`Preview of ${doc.formTitle}`}
      className="rounded-2xl border border-ink-200 bg-white p-5 text-ink-900 shadow-lg sm:p-7"
    >
      {/* Official provider document header */}
      <header className="border-b-2 border-ink-900 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-emergency-700">
              {doc.providerName}
            </div>
            <h3 className="mt-1 font-display text-lg font-bold leading-snug text-ink-900 sm:text-xl">
              {doc.formTitle}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="info" size="sm">{doc.formCode}</Badge>
            <Badge tone="neutral" size="sm">{doc.authorityBadge}</Badge>
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-500">
          <span>
            <strong className="text-ink-700">Receiving:</strong> {doc.receivingHospital.name}
            {doc.receivingHospital.cityState ? ` (${doc.receivingHospital.cityState})` : ""}
          </span>
          <span>
            <strong className="text-ink-700">Case:</strong>{" "}
            <span className="font-mono">{doc.caseId.slice(0, 8)}</span>
          </span>
          <span>
            <strong className="text-ink-700">Scope:</strong> {doc.scope}
          </span>
        </div>
      </header>

      {/* Clinical / Regulatory alert banner */}
      {doc.alertBanner && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-stop-300 bg-stop-50 px-3.5 py-2.5 text-[12px] text-stop-900">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-stop-700" />
          <div>
            <div className="font-bold uppercase tracking-wide">{doc.alertBanner.title}</div>
            <div className="mt-0.5 text-stop-800">{doc.alertBanner.body}</div>
          </div>
        </div>
      )}

      {/* Structured sections */}
      <div className="mt-5 space-y-5">
        {doc.sections.map((sec, idx) => (
          <section key={`${sec.title}-${idx}`}>
            <h4 className="border-b border-ink-200 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-700">
              {sec.title}
            </h4>

            {sec.fields && sec.fields.length > 0 && (
              <dl className="mt-2 grid grid-cols-1 divide-y divide-ink-100 rounded-xl border border-ink-200 sm:grid-cols-2 sm:divide-y-0">
                {sec.fields.map((f, fIdx) => (
                  <div
                    key={`${f.label}-${fIdx}`}
                    className={`border-b border-ink-100 px-3 py-2 last:border-b-0 ${
                      f.fullWidth ? "sm:col-span-2" : "sm:odd:border-r sm:odd:border-ink-100"
                    }`}
                  >
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-ink-500">
                      {f.label}
                    </dt>
                    <dd className="mt-0.5 whitespace-pre-wrap break-words text-[12.5px] font-medium text-ink-900">
                      {f.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            {sec.checklist && sec.checklist.length > 0 && (
              <ul className="mt-2 space-y-1.5 rounded-xl border border-ink-200 bg-canvas-50/50 p-3">
                {sec.checklist.map((item, cIdx) => (
                  <li key={`${item.label}-${cIdx}`} className="flex items-start gap-2 text-[12.5px]">
                    <span
                      className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${
                        item.checked
                          ? "border-go-600 bg-go-600 text-white"
                          : "border-ink-300 bg-white text-ink-400"
                      }`}
                      aria-hidden
                    >
                      {item.checked ? <CheckIcon className="h-3 w-3" /> : ""}
                    </span>
                    <div>
                      <span className="text-ink-900">{item.label}</span>
                      {item.note && (
                        <span className="ml-1.5 text-[11px] text-ink-500">({item.note})</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {sec.narrative && (
              <p className="mt-2 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-800">
                {sec.narrative}
              </p>
            )}
          </section>
        ))}

        {/* Signatures block */}
        <section>
          <h4 className="border-b border-ink-200 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-700">
            Signatures &amp; Handoff Attestation
          </h4>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {doc.signatures.map((sig) => (
              <div key={sig.role} className="rounded-xl border border-ink-200 bg-canvas-50/40 p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-500">
                  {sig.role}
                </div>
                <div className="mt-1 text-[12px] font-semibold text-ink-900">{sig.printedName}</div>
                <div className="mt-0.5 text-[10.5px] text-ink-500">{sig.timestamp}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <footer className="mt-6 border-t border-ink-200 pt-3 text-[10.5px] leading-relaxed text-ink-500">
        {doc.footer}
      </footer>
    </article>
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function openPrintablePaperworkWindow(doc: RenderedPaperworkDocument): boolean {
  if (typeof window === "undefined") return false;
  const win = window.open("", "_blank", "width=920,height=1050");
  if (!win) return false;

  const sectionsHtml = doc.sections
    .map((sec) => {
      const fieldsHtml = sec.fields?.length
        ? `<div class="grid">${sec.fields
            .map(
              (f) =>
                `<div class="cell ${f.fullWidth ? "full" : ""}"><div class="lbl">${escapeHtml(
                  f.label,
                )}</div><div class="val">${escapeHtml(f.value)}</div></div>`,
            )
            .join("")}</div>`
        : "";
      const checklistHtml = sec.checklist?.length
        ? `<ul class="chk">${sec.checklist
            .map(
              (item) =>
                `<li><span class="box">${item.checked ? "&#10003;" : "&nbsp;"}</span>${escapeHtml(
                  item.label,
                )}${item.note ? ` <span class="note">(${escapeHtml(item.note)})</span>` : ""}</li>`,
            )
            .join("")}</ul>`
        : "";
      const narrativeHtml = sec.narrative ? `<p class="narr">${escapeHtml(sec.narrative)}</p>` : "";
      return `<section><h2>${escapeHtml(sec.title)}</h2>${fieldsHtml}${checklistHtml}${narrativeHtml}</section>`;
    })
    .join("");

  const alertHtml = doc.alertBanner
    ? `<div class="alert"><strong>${escapeHtml(doc.alertBanner.title)}:</strong> ${escapeHtml(
        doc.alertBanner.body,
      )}</div>`
    : "";

  const sigHtml = doc.signatures
    .map(
      (s) =>
        `<div class="sig"><div class="lbl">${escapeHtml(s.role)}</div><div class="val">${escapeHtml(
          s.printedName,
        )}</div><div class="note">${escapeHtml(s.timestamp)}</div></div>`,
    )
    .join("");

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(doc.formTitle)} (${escapeHtml(doc.formCode)})</title>
  <style>
    @page { size: letter; margin: 0.5in; }
    body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; font-size: 11px; line-height: 1.4; }
    header { border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; }
    .prov { color: #c2410c; font-weight: 700; text-transform: uppercase; font-size: 10px; letter-spacing: 0.06em; }
    h1 { margin: 2px 0 4px; font-size: 18px; }
    .meta { color: #475569; font-size: 10px; }
    .alert { background: #fee2e2; border: 1px solid #dc2626; color: #7f1d1d; padding: 8px 10px; border-radius: 6px; margin-bottom: 12px; }
    section { margin-bottom: 12px; break-inside: avoid; }
    h2 { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin: 0 0 6px; color: #334155; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; }
    .cell { padding: 5px 8px; border-bottom: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; }
    .cell.full { grid-column: span 2; border-right: none; }
    .lbl { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 600; }
    .val { font-size: 11px; font-weight: 500; white-space: pre-wrap; margin-top: 1px; }
    .chk { list-style: none; padding: 6px 10px; margin: 0; border: 1px solid #cbd5e1; border-radius: 6px; }
    .chk li { margin: 3px 0; }
    .box { display: inline-block; width: 13px; height: 13px; border: 1px solid #475569; text-align: center; line-height: 12px; margin-right: 6px; font-weight: 700; }
    .note { color: #64748b; font-size: 10px; }
    .sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .sig { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; }
    footer { border-top: 1px solid #cbd5e1; margin-top: 14px; padding-top: 6px; color: #64748b; font-size: 9.5px; }
  </style>
</head>
<body>
  <header>
    <div class="prov">${escapeHtml(doc.providerName)} · ${escapeHtml(doc.formCode)}</div>
    <h1>${escapeHtml(doc.formTitle)}</h1>
    <div class="meta">Receiving: ${escapeHtml(doc.receivingHospital.name)}${
      doc.receivingHospital.cityState ? ` (${escapeHtml(doc.receivingHospital.cityState)})` : ""
    } · Case ${escapeHtml(doc.caseId.slice(0, 8))} · ${escapeHtml(doc.authorityBadge)}</div>
  </header>
  ${alertHtml}
  ${sectionsHtml}
  <section>
    <h2>Signatures &amp; Handoff Attestation</h2>
    <div class="sigs">${sigHtml}</div>
  </section>
  <footer>${escapeHtml(doc.footer)}</footer>
  <script>window.addEventListener("load", function () { setTimeout(function () { window.print(); }, 150); });</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
