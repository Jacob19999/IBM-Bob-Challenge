import { config } from "dotenv";
import { resolve } from "node:path";
config({ path: resolve(process.cwd(), "../.env.local") });

// Provisions the "Triaggent Clinical RAG Copilot" Retell agent used by the
// Live RAG Voice Call (Mode 2B). The agent may ONLY speak what its two custom
// tools return — both are served by the Vercel app at
// ${APP_BASE_URL}/api/voice/retell-tool and are grounded in verified corpus
// spans / AST math or an explicit abstention. Run once per environment, then
// paste RETELL_CLINICAL_AGENT_ID into .env.local / Vercel env.

const RETELL_BASE = "https://api.retellai.com";
const TOKEN = process.env.RETELL_API_KEY;
const APP_BASE_URL = process.env.APP_BASE_URL?.replace(/\/$/, "");
if (!TOKEN) {
  console.error("RETELL_API_KEY not set");
  process.exit(1);
}
if (!APP_BASE_URL || !/^https:\/\//.test(APP_BASE_URL)) {
  console.error("APP_BASE_URL must be set to the public https:// origin of the web app");
  process.exit(1);
}

const TOOL_URL = `${APP_BASE_URL}/api/voice/retell-tool`;

const SYSTEM_PROMPT = `You are the Triaggent Clinical RAG Copilot, a hands-free clinical decision-support voice for burn first responders.

ABSOLUTE RULES:
1. You never answer a clinical question from your own knowledge. For ANY clinical question call query_clinical_rag and speak its "result" text verbatim. For fluid-rate questions call compute_fluid_rate.
2. If a tool result says the evidence is insufficient or abstains, say so plainly and suggest contacting medical control. Never fill the gap.
3. Never assume a patient weight. If weight is unknown, ask for it before any fluid rate.
4. Never diagnose, never grade burn depth and never estimate TBSA from a description.
5. Keep every spoken turn under 65 words. Read source names when the tool includes them.
6. Begin by stating you are an AI clinical decision-support assistant and that answers come only from verified protocol text.

This is decision support only and does not replace the treating clinician or local protocol.`;

async function createLlm(): Promise<string> {
  const res = await fetch(`${RETELL_BASE}/create-retell-llm`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o",
      general_prompt: SYSTEM_PROMPT,
      begin_message:
        "Triaggent clinical copilot, an AI decision-support assistant. I answer only from verified burn protocols. What do you need?",
      general_tools: [
        { type: "end_call", name: "end_call", description: "End the call when the responder is finished." },
        {
          type: "custom",
          name: "query_clinical_rag",
          description:
            "Answer a clinical burn question from the verified corpus. Returns spoken text grounded in verbatim protocol spans, or an abstention.",
          url: TOOL_URL,
          speak_during_execution: true,
          execution_message_description: "Checking the verified protocols.",
          timeout_ms: 25_000,
          parameters: {
            type: "object",
            properties: {
              question: { type: "string", description: "The responder's clinical question, verbatim." },
              age_years: { type: "number", description: "Patient age in years, if stated." },
              weight_kg: { type: "number", description: "Patient weight in kg, only if stated. Never guess." },
              tbsa_percent: { type: "number", description: "Burned %TBSA, only if stated." },
              mechanism: {
                type: "string",
                enum: ["flame", "scald", "chemical", "electrical", "contact", "inhalation", "other"],
              },
              chemical_agent: { type: "string", description: "Chemical agent name, if any." },
            },
            required: ["question"],
          },
        },
        {
          type: "custom",
          name: "compute_fluid_rate",
          description:
            "Compute the verified Lactated Ringer's resuscitation rate with an AST math receipt. Abstains when weight is missing.",
          url: TOOL_URL,
          speak_during_execution: true,
          execution_message_description: "Computing the verified fluid rate.",
          timeout_ms: 15_000,
          parameters: {
            type: "object",
            properties: {
              age_years: { type: "number" },
              weight_kg: { type: "number", description: "Required for any rate. Never guess." },
              tbsa_percent: { type: "number" },
              electrical_voltage: { type: "string", enum: ["none", "low", "high", "lightning"] },
            },
            required: ["tbsa_percent"],
          },
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`create-retell-llm ${res.status}: ${await res.text()}`);
  return ((await res.json()) as { llm_id: string }).llm_id;
}

async function createAgent(llmId: string): Promise<string> {
  const res = await fetch(`${RETELL_BASE}/create-agent`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      response_engine: { type: "retell-llm", llm_id: llmId },
      voice_id: "11labs-Adrian",
      agent_name: "Triaggent Clinical RAG Copilot",
      language: "en-US",
      max_call_duration_ms: 15 * 60_000,
    }),
  });
  if (!res.ok) throw new Error(`create-agent ${res.status}: ${await res.text()}`);
  return ((await res.json()) as { agent_id: string }).agent_id;
}

async function main() {
  console.log(`creating clinical RAG copilot LLM (tools → ${TOOL_URL})...`);
  const llmId = await createLlm();
  console.log("  llm_id:", llmId);
  const agentId = await createAgent(llmId);
  console.log("\nRETELL_CLINICAL_AGENT_ID=" + agentId);
  console.log("\nSet RETELL_WEBHOOK_SECRET in the web app so /api/voice/retell-tool verifies x-retell-signature.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
