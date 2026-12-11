# Narration takes (Retell)

Retell has no plain text-to-speech endpoint, so each narration line is read by a Retell voice agent in a short web call and the call recording is used as the take.

- `lines.json`: the spoken text per shot (BurnRoute is written "Burn Route" so the voice says it as two words).
- `gen.mjs <voice_id> <outdir> [S01 …]`: for each line, creates a web call (`/v3/create-web-call`) on the clinical agent with a per-call `agent_override` (voice, `begin_message` = the line, interruptions and reminders off, webhook events limited to `transfer_bridged` so the live app's webhook gets nothing). A headless Chrome joins with a silent fake microphone, hangs up 2.6 s after the agent goes quiet, and the script downloads the recordings. The calls bill to the Retell account.
- `process.mjs <takesdir> ../../public/audio/vo ../../src/voTakes.json`: takes the agent channel, trims the silence, normalises to −17 LUFS (48 kHz), and writes the word timings Retell returns.
- Needs `npm i retell-client-js-sdk esbuild` and puppeteer-core (`PUPPETEER_CORE` = its path), `npx esbuild entry.js --bundle --format=iife --outfile=bundle.js`, a 2-minute silent `silence.wav`, and ffmpeg (`FFMPEG`). Reads `RETELL_API_KEY` and `RETELL_CLINICAL_AGENT_ID` from `triaggent/.env.local`; never prints them.

Takes in the current cut: voice `11labs-Kate`, speed 0.95, `eleven_multilingual_v2`.
