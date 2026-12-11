import fs from 'fs';
const raw = fs.readFileSync(new URL('../../../../triaggent/.env.local', import.meta.url), 'utf8');
export const env = {};
for (const line of raw.split(/\r?\n/)) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(line); if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, ''); }
export const H = { Authorization: `Bearer ${env.RETELL_API_KEY}`, 'content-type': 'application/json' };
