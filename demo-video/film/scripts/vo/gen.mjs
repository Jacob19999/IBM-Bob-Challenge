// usage: node gen.mjs <voice_id> <outdir> [ids...]
import fs from 'fs'; import http from 'http'; import path from 'path';
import { createRequire } from 'module';
import { env, H } from './env.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_CORE || 'puppeteer-core');
const CHROME = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Z]:)/, '$1'), '../../node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe');
const [voice, outdir, ...only] = process.argv.slice(2);
const lines = JSON.parse(fs.readFileSync('lines.json', 'utf8'));
const ids = only.length ? only : Object.keys(lines);
fs.mkdirSync(outdir, { recursive: true });
const here = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Z]:)/, '$1');
const srv = http.createServer((req, res) => {
  const f = req.url === '/bundle.js' ? 'bundle.js' : 'page.html';
  res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' });
  res.end(fs.readFileSync(path.join(here, f)));
}).listen(5311, '127.0.0.1');
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: [
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${path.join(here, 'silence.wav')}`,
  '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:5311/');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const id of ids) {
  const text = lines[id];
  const body = {
    agent_id: env.RETELL_CLINICAL_AGENT_ID,
    metadata: { purpose: 'demo-video-narration', take: id },
    agent_override: {
      agent: { voice_id: voice, voice_speed: 0.95, voice_temperature: 0.7, voice_model: 'eleven_multilingual_v2', interruption_sensitivity: 0,
        reminder_max_count: 0, ambient_sound: null, begin_message_delay_ms: 600, webhook_events: ['transfer_bridged'] },
      retell_llm: { start_speaker: 'agent', begin_message: text },
    },
  };
  if (!voice.startsWith('11labs-')) delete body.agent_override.agent.voice_model;
  const r = await fetch('https://api.retellai.com/v3/create-web-call', { method: 'POST', headers: H, body: JSON.stringify(body) });
  if (!r.ok) { console.log(id, 'create failed', r.status, (await r.text()).slice(0, 300)); continue; }
  const call = await r.json();
  const words = text.split(/\s+/).length;
  const log = await page.evaluate((a) => window.joinAndListen(a), { accessToken: call.access_token, callId: call.call_id, iceServers: call.ice_servers, maxMs: 8000 + words * 600 });
  let got = null;
  for (let i = 0; i < 40 && !got; i++) {
    await sleep(3000);
    const g = await (await fetch(`https://api.retellai.com/v2/get-call/${call.call_id}`, { headers: H })).json();
    if (g.recording_multi_channel_url || g.recording_url) got = g;
  }
  if (!got) { console.log(id, 'no recording', call.call_id, log.join(' | ')); continue; }
  for (const [k, name] of [['recording_url', 'mix'], ['recording_multi_channel_url', 'multi']]) {
    if (!got[k]) continue;
    const ext = (new URL(got[k]).pathname.match(/\.(\w+)$/) || [,'wav'])[1];
    const buf = Buffer.from(await (await fetch(got[k])).arrayBuffer());
    fs.writeFileSync(path.join(outdir, `${id}-${name}.${ext}`), buf);
  }
  fs.writeFileSync(path.join(outdir, `${id}.json`), JSON.stringify({ id, call_id: call.call_id, text, transcript: got.transcript, duration_ms: got.duration_ms, log, disconnection_reason: got.disconnection_reason }, null, 2));
  console.log(id, 'ok', got.duration_ms, 'ms', log.join(' | '));
}
await browser.close(); srv.close();
