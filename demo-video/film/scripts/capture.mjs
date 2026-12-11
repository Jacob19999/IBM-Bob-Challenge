// capture.mjs — page textures for the BurnRoute demo film (adapted from ShotCraft capture-template).
// Local pages come from the dev server in demo mode (scripts/dev-demo-mode.mjs); the Regional Ops maps
// come from the public live site because the local env has no ops data. Synthetic demo cases only.
// Usage: node capture.mjs <puppeteer-core dir> [only=name,name]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const req = createRequire(path.join(process.argv[2], 'package.json'));
const puppeteer = req('puppeteer-core');
const only = (process.argv.find((a) => a.startsWith('only=')) ?? '').slice(5).split(',').filter(Boolean);

const BASE = 'http://localhost:3000';
const LIVE = 'https://burn-route.vercel.app';
const OUT = path.resolve(here, '../public/textures');
const LAYOUT = path.resolve(here, '../src/layout.json');
const CHROME = path.resolve(here, '../node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe');
fs.mkdirSync(OUT, { recursive: true });
const layout = fs.existsSync(LAYOUT) ? JSON.parse(fs.readFileSync(LAYOUT, 'utf8')) : {};

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const newPage = async (theme) => {
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 2 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
  await page.evaluateOnNewDocument((t) => {
    localStorage.setItem('burnroute_theme', t);
    localStorage.setItem('burnroute:tour:v2:completed', '1');
    // Hide the Next.js dev error badge in captures.
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style');
      st.textContent = 'nextjs-portal{display:none!important} header{position:static!important}';
      document.head.appendChild(st);
    });
  }, theme);
  return page;
};
const settle = async (page, ms = 800) => { await page.evaluate(() => document.fonts.ready); await sleep(ms); };
const box = (el) => el.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; });
const shotEl = async (page, sel, name, entry, opts = {}) => {
  const el = await page.$(sel);
  if (!el) { console.log('  MISS', name, sel); return; }
  if (!(await el.isVisible())) { console.log('  HIDDEN', name); return; }
  await el.scrollIntoView();
  await sleep(400);
  await el.screenshot({ path: `${OUT}/${name}.png`, omitBackground: !!opts.transparent });
  entry[name] = await box(el);
  console.log('  cutout', name, entry[name]);
};
const clickText = async (page, sel, re) => {
  const ok = await page.evaluate((s, src, flags) => {
    const rx = new RegExp(src, flags);
    const el = [...document.querySelectorAll(s)].find((e) => rx.test((e.textContent ?? '').trim()));
    if (el) { el.scrollIntoView({ block: 'center' }); el.click(); return true; }
    return false;
  }, sel, re.source, re.flags);
  if (!ok) console.log('  click MISS', re);
  return ok;
};

const jobs = {
  // S1 + S5 — Regional Ops maps from the live site, dark theme.
  async admin() {
    const page = await newPage('dark');
    await page.goto(`${LIVE}/admin`, { waitUntil: 'networkidle0', timeout: 120000 });
    await settle(page, 1500);
    const e = (layout.admin = { cut: {} });
    for (const tab of ['Minnesota', 'Nationwide']) {
      const slug = tab.toLowerCase();
      await clickText(page, 'button', new RegExp(`^${tab}$`));
      await settle(page, 6000);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${OUT}/admin-${slug}-dark.png` });
      await page.screenshot({ path: `${OUT}/admin-${slug}-dark-full.png`, fullPage: true });
      await shotEl(page, '.leaflet-container', `map-${slug}-dark`, e.cut);
      if (tab === 'Minnesota') {
        await clickText(page, 'label, button, div', /^Travel Burden$/);
        await settle(page, 3000);
        await shotEl(page, '.leaflet-container', 'map-minnesota-travel-dark', e.cut);
        await clickText(page, 'label, button, div', /^BEI Composite$/);
        await settle(page, 1500);
      }
    }
    await page.close();
  },
  // S8, S9, S11, S12, S13, S14 — intake run with the Trauma-Dominant Staged demo case, light theme.
  // Live site, so routing uses real road ETAs (local dev has no routing keys and falls back to haversine).
  async intake() {
    const page = await newPage('light');
    await page.goto(`${LIVE}/intake`, { waitUntil: 'networkidle0', timeout: 120000 });
    await settle(page);
    await clickText(page, '[data-tour="demo-presets"] button', /Trauma-Dominant Staged/);
    await sleep(800);
    await clickText(page, 'button', /^Run triage recommendation$/);
    await page.waitForSelector('[data-tour-run-state="ready"]', { timeout: 120000 });
    await settle(page, 2500);
    const e = (layout.intake = { cut: {} });
    await page.screenshot({ path: `${OUT}/intake-result-full.png`, fullPage: true });
    e.pageH = await page.evaluate(() => document.documentElement.scrollHeight);
    await shotEl(page, '[data-tour="referral-decision"]', 'referral-decision', e.cut);
    await shotEl(page, '[data-tour="receiving-center"]', 'receiving-center', e.cut);
    await shotEl(page, '[data-tour="triage-tabs"]', 'tabs-routing', e.cut);
    await page.evaluate(() => document.querySelector('[data-tour="triage-tabs"]')?.scrollIntoView({ block: 'start' }));
    await sleep(600);
    await page.screenshot({ path: `${OUT}/routing-view.png` });
    await page.close();
  },
  // S14/S16 — post-call state of the receiving-center card on the live site + its hover panel (capacity & call
  // details with the Retell transcript). Hover only: never click a call button here.
  async callState() {
    const page = await newPage('light');
    await page.goto(`${LIVE}/intake`, { waitUntil: 'networkidle0', timeout: 120000 });
    await settle(page);
    await clickText(page, '[data-tour="demo-presets"] button', /Trauma-Dominant Staged/);
    await sleep(800);
    await clickText(page, 'button', /^Run triage recommendation$/);
    await page.waitForSelector('[data-tour-run-state="ready"]', { timeout: 120000 });
    await settle(page, 2500);
    const e = (layout.callState = { cut: {} });
    await shotEl(page, '[data-tour="receiving-center"]', 'receiving-center-post', e.cut);
    const hoverAt = async (re) => {
      const pt = await page.evaluate((src) => {
        const rx = new RegExp(src, 'i');
        const el = [...document.querySelectorAll('[data-tour="receiving-center"] *')].find((n) => n.childElementCount === 0 && rx.test((n.textContent || '').trim()));
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }, re.source);
      if (pt) await page.mouse.move(pt.x, pt.y, { steps: 4 });
      return !!pt;
    };
    const hovered = await hoverAt(/^capacity$/);
    await sleep(900);
    const findPanel = () => page.evaluateHandle(() => [...document.querySelectorAll('[data-tour="receiving-center"] [role="tooltip"]')].find((d) => d.getBoundingClientRect().height > 80) || null);
    let panel = await findPanel();
    if (!(await panel.evaluate((n) => !!n))) {
      // group-focus-within: focus (not click) the re-check button
      await page.evaluate(() => { const b = [...document.querySelectorAll('[data-tour="receiving-center"] button')].find((x) => /re-check beds/i.test(x.textContent || '')); b?.focus(); });
      await sleep(1000);
      panel = await findPanel();
    }
    console.log('  hovered capacity label:', hovered);
    if (await panel.evaluate((n) => !!n)) {
      await panel.asElement().screenshot({ path: `${OUT}/call-details.png` });
      e.cut['call-details'] = await box(panel.asElement());
      console.log('  cutout call-details', e.cut['call-details']);
      console.log('  TEXT', (await panel.evaluate((n) => n.innerText)).replace(/\s+/g, ' ').slice(0, 1600));
    } else console.log('  no call-details panel');
    await page.close();
  },
  // Copilot + evidence panels from the local build (deterministic; the live deploy lags the working tree).
  async intakeLocal() {
    const page = await newPage('light');
    await page.goto(`${BASE}/intake`, { waitUntil: 'networkidle0', timeout: 120000 });
    await settle(page);
    await clickText(page, '[data-tour="demo-presets"] button', /Trauma-Dominant Staged/);
    await sleep(800);
    await clickText(page, 'button', /^Run triage recommendation$/);
    await page.waitForSelector('[data-tour-run-state="ready"]', { timeout: 120000 });
    await settle(page, 2500);
    const e = (layout.intakeLocal = { cut: {} });
    // Copilot tab → fluid receipt, copilot filters, transfer audit
    await clickText(page, '[data-tour="triage-tabs"] button', /Clinical copilot/);
    await settle(page, 1500);
    await shotEl(page, '[data-tour="fluid-receipt"]', 'fluid-receipt', e.cut);
    await shotEl(page, '[data-tour="copilot-filters"]', 'copilot-filters', e.cut);
    await shotEl(page, '[data-tour="transfer-audit"]', 'transfer-audit', e.cut);
    await page.screenshot({ path: `${OUT}/copilot-full.png`, fullPage: true });
    // Evidence tab
    await clickText(page, '[data-tour="triage-tabs"] button', /Evidence/);
    await settle(page, 1500);
    await shotEl(page, '[data-tour="case-evidence"]', 'case-evidence', e.cut);
    await shotEl(page, '[data-tour="transfer-audit"]', 'transfer-audit', e.cut);
    await page.screenshot({ path: `${OUT}/evidence-full.png`, fullPage: true });
    await page.close();
  },
  // S17 — architecture modal.
  async arch() {
    const page = await newPage('light');
    await page.goto(`${BASE}/methodology`, { waitUntil: 'networkidle0', timeout: 120000 });
    await settle(page);
    await page.click('[data-tour="arch-button"]');
    await settle(page, 1500);
    await page.screenshot({ path: `${OUT}/arch-modal.png` });
    await page.close();
  },
};

for (const [name, fn] of Object.entries(jobs)) {
  if (only.length && !only.includes(name)) continue;
  console.log('==', name);
  try { await fn(); } catch (err) { console.log('  FAILED', name, err.message); }
}
fs.writeFileSync(LAYOUT, JSON.stringify(layout, null, 2));
await browser.close();
