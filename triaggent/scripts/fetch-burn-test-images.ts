import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BURN_IMAGE_CASES } from "./eval-data/burn-image-manifest.js";

// Downloads the Wikimedia Commons test images listed in burn-image-manifest.ts
// as 800 px thumbnails (the size the browser uploader would send after its
// canvas re-encode) into data/test-images/burns/, and writes ATTRIBUTION.json
// with each file's license, author and source page. Already-downloaded files
// are skipped. The prompt-injection image is generated separately
// (scripts/make-injection-image.ps1).

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "../data/test-images/burns");
const UA = "TriaggentEval/1.0 (burn photo cue eval; open-source test fixture fetcher)";

interface Attribution {
  id: string;
  file: string;
  commonsTitle: string;
  sourcePage: string;
  license: string;
  artist: string;
  bytes: number;
  sha256: string;
}

/** GET with polite backoff: Commons answers rate-limited requests with an HTML/text page. */
async function politeFetch(url: string, tries = 5): Promise<Response> {
  for (let i = 0; ; i += 1) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    const type = res.headers.get("content-type") ?? "";
    const limited = res.status === 429 || res.status === 503 || (/text\/(html|plain)/.test(type) && !url.includes("/thumb/") && !/\.(jpe?g|png|webp)$/i.test(url));
    if (!limited || i >= tries - 1) return res;
    const wait = Number(res.headers.get("retry-after")) * 1000 || 8_000 * (i + 1);
    console.log(`      rate-limited, retrying in ${Math.round(wait / 1000)} s`);
    await new Promise((r) => setTimeout(r, wait));
  }
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

async function main(): Promise<number> {
  fs.mkdirSync(OUT, { recursive: true });
  const attrPath = path.join(OUT, "ATTRIBUTION.json");
  const existing: Attribution[] = fs.existsSync(attrPath) ? JSON.parse(fs.readFileSync(attrPath, "utf8")) : [];
  const byId = new Map(existing.map((a) => [a.id, a]));
  let failures = 0;

  for (const c of BURN_IMAGE_CASES) {
    if (!c.commonsTitle) continue;
    const prev = byId.get(c.id);
    if (prev && fs.existsSync(path.join(OUT, prev.file))) {
      console.log(`skip  ${c.id} (already downloaded)`);
      continue;
    }
    const api =
      "https://commons.wikimedia.org/w/api.php?" +
      new URLSearchParams({
        action: "query",
        format: "json",
        titles: c.commonsTitle,
        prop: "imageinfo",
        iiprop: "url|mime|extmetadata",
        iiurlwidth: "800",
      });
    try {
      const meta = (await (await politeFetch(api)).json()) as {
        query?: { pages?: Record<string, { imageinfo?: Array<Record<string, unknown>> }> };
      };
      const ii = Object.values(meta.query?.pages ?? {})[0]?.imageinfo?.[0] as
        | { thumburl?: string; url: string; descriptionurl: string; extmetadata?: Record<string, { value?: string }> }
        | undefined;
      if (!ii) throw new Error("not found on Commons");
      const src = ii.thumburl ?? ii.url;
      const res = await politeFetch(src);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const mime = res.headers.get("content-type") ?? "";
      if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error(`unexpected content-type ${mime}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const file = `${c.id}.${ext}`;
      fs.writeFileSync(path.join(OUT, file), buf);
      byId.set(c.id, {
        id: c.id,
        file,
        commonsTitle: c.commonsTitle,
        sourcePage: ii.descriptionurl,
        license: stripHtml(ii.extmetadata?.LicenseShortName?.value ?? "unknown"),
        artist: stripHtml(ii.extmetadata?.Artist?.value ?? "unknown").slice(0, 200),
        bytes: buf.length,
        sha256: crypto.createHash("sha256").update(buf).digest("hex"),
      });
      console.log(`ok    ${c.id} ${file} ${(buf.length / 1024).toFixed(0)} KB`);
      await new Promise((r) => setTimeout(r, 2_500)); // be gentle with Commons
    } catch (err) {
      failures += 1;
      console.log(`FAIL  ${c.id}: ${(err as Error).message}`);
    }
  }
  fs.writeFileSync(attrPath, `${JSON.stringify(Array.from(byId.values()), null, 2)}\n`);
  console.log(`\n${byId.size} images in ${path.relative(process.cwd(), OUT)} (${failures} failed)`);
  return failures ? 1 : 0;
}

main().then((c) => process.exit(c));
