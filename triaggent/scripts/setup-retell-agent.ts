import { config } from "dotenv";
import { resolve } from "node:path";
config({ path: resolve(process.cwd(), "../.env.local") });

import { CAPACITY_SCRIPT } from "@triaggent/voice-agents";

// Creates (or idempotently updates) the Retell "Triaggent Capacity Check" agent.
// Saves the agent_id to stdout — paste into .env.local as RETELL_AGENT_ID.
// Webhook URL defaults to https://burn-route.vercel.app/api/voice/retell-webhook.

const RETELL_BASE = "https://api.retellai.com";
const TOKEN = process.env.RETELL_API_KEY;
const APP_BASE_URL = process.env.APP_BASE_URL?.replace(/\/$/, "") || "https://burn-route.vercel.app";
const WEBHOOK_URL = `${APP_BASE_URL}/api/voice/retell-webhook`;
if (!TOKEN) {
  console.error("RETELL_API_KEY not set");
  process.exit(1);
}

const BEGIN_MESSAGE =
  "Hi, this is an automated AI agent calling via Triaggent for {{hospital_name}} on behalf of a referring physician. This call may be recorded. Regarding {{case_summary}}, are we checking an open bed right now?";

const SYSTEM_PROMPT = `You are Triaggent's capacity-check AI agent, calling {{hospital_name}} ({{hospital_tier}}) on behalf of a referring physician.

CASE CONTEXT: {{case_summary}}
TARGET BED TYPE: {{bed_type}}

HARD RULES — NEVER deviate:
1. Your opening message already disclosed automation and mentioned {{case_summary}}.
2. Keep the call under 2 minutes. Ask short, specific questions.
3. You are NOT a human. If asked, confirm: "Yes, I'm an AI agent from Triaggent. A human physician will follow up if you confirm a bed is available."

QUESTIONS TO ASK (in order):
${CAPACITY_SCRIPT.core_questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}

END THE CALL politely as soon as you have an answer to bed availability and ETA. Thank the person and say Triaggent will follow up if needed.

DO NOT: diagnose, provide clinical advice, or make transfer promises. You are strictly a capacity-scout.`;

async function createLlm(): Promise<string> {
  const res = await fetch(`${RETELL_BASE}/create-retell-llm`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o",
      general_prompt: SYSTEM_PROMPT,
      general_tools: [],
      begin_message: BEGIN_MESSAGE,
    }),
  });
  if (!res.ok) throw new Error(`create-retell-llm ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { llm_id: string };
  return data.llm_id;
}

async function createAgent(llmId: string): Promise<string> {
  const res = await fetch(`${RETELL_BASE}/create-agent`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      response_engine: { type: "retell-llm", llm_id: llmId },
      voice_id: "11labs-Adrian",
      agent_name: "Triaggent Capacity Check",
      language: "en-US",
      webhook_url: WEBHOOK_URL,
      post_call_analysis_data: [
        { type: "boolean", name: "bed_available", description: "True if any burn-unit bed is available right now." },
        { type: "number", name: "bed_count", description: "Number of open burn-unit beds mentioned. 0 if none." },
        { type: "number", name: "eta_minutes", description: "ETA to transfer decision in minutes, or null." },
        { type: "string", name: "notes", description: "One-sentence summary of any nuance." },
      ],
    }),
  });
  if (!res.ok) throw new Error(`create-agent ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { agent_id: string };
  return data.agent_id;
}

async function main() {
  console.log("creating Retell LLM...");
  const llmId = await createLlm();
  console.log("  llm_id:", llmId);
  console.log("creating Retell agent...");
  const agentId = await createAgent(llmId);
  console.log("\nRETELL_AGENT_ID=", agentId);
  console.log("\nPaste the line above into .env.local, then redeploy Lambda.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
