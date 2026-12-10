import { claudeClient, CLAUDE_MODEL_FAST } from "./claude.js";

/** IBM Bob Inference API model aliases supported by the challenge runtime. */
export const GRANITE_MODELS = {
  primary: "premium",
  fast: "fast",
  wxo: "wxO-model",
  code: "granite-8b-code-instruct",
} as const;

export interface GraniteChatOptions {
  system: string;
  user: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

export interface GraniteChatResult {
  text: string;
  model: string;
  provider: "ibm-bob-granite" | "ibm-watsonx-granite" | "anthropic-fallback";
}

interface WatsonxConfig {
  apiKey: string;
  projectId: string;
  url: string;
  modelId: string;
}

let cachedIamToken: { token: string; expiresAtMs: number } | null = null;

function resolveBobApiKey(): string | null {
  const key =
    process.env.IBM_BOB_API_KEY ??
    process.env.BOB_API_KEY ??
    process.env.GRANITE_API_KEY ??
    "";
  return key.trim() ? key.trim() : null;
}

function resolveBobBaseUrl(): string {
  const raw = process.env.IBM_BOB_API_BASE ?? "https://api.us-east.bob.ibm.com/inference/v1";
  return raw.replace(/\/+$/, "");
}

function resolveWatsonxConfig(): WatsonxConfig | null {
  const apiKey = (process.env.WATSONX_API_KEY ?? process.env.IBM_CLOUD_API_KEY ?? "").trim();
  const projectId = (process.env.WATSONX_PROJECT_ID ?? "").trim();
  if (!apiKey || !projectId) return null;
  const url = (process.env.WATSONX_URL ?? "https://us-south.ml.cloud.ibm.com").replace(/\/+$/, "");
  const modelId = (process.env.WATSONX_MODEL_ID ?? "ibm/granite-3-8b-instruct").trim();
  return { apiKey, projectId, url, modelId };
}

async function getWatsonxIamToken(apiKey: string, timeoutMs: number): Promise<string | null> {
  if (cachedIamToken && Date.now() < cachedIamToken.expiresAtMs - 60_000) {
    return cachedIamToken.token;
  }
  const body = new URLSearchParams({
    grant_type: "urn:ibm:params:oauth:grant-type:apikey",
    apikey: apiKey,
  });
  const res = await fetch("https://iam.cloud.ibm.com/identity/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;
  const expiresInSec = typeof data.expires_in === "number" ? data.expires_in : 3600;
  cachedIamToken = {
    token: data.access_token,
    expiresAtMs: Date.now() + expiresInSec * 1000,
  };
  return cachedIamToken.token;
}

/** Returns true if an IBM Bob key, watsonx.ai config, or fallback Anthropic key is configured. */
export function hasGraniteKey(): boolean {
  return Boolean(resolveBobApiKey() || resolveWatsonxConfig() || process.env.ANTHROPIC_API_KEY?.trim());
}

/**
 * Call IBM Granite via the Bob OpenAI-compatible inference API.
 * Falls back to Anthropic Claude only when no Bob key is present and ANTHROPIC_API_KEY is set.
 * Returns null cleanly on missing credentials, network errors, or timeouts so callers stay fail-safe.
 */
export async function graniteChat(opts: GraniteChatOptions): Promise<GraniteChatResult | null> {
  const bobKey = resolveBobApiKey();
  const requestedModel = opts.model ?? process.env.IBM_BOB_MODEL ?? GRANITE_MODELS.fast;

  if (bobKey) {
    const base = resolveBobBaseUrl();
    const url = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${bobKey}`,
        },
        body: JSON.stringify({
          model: requestedModel,
          temperature: opts.temperature ?? 0,
          max_tokens: opts.maxTokens ?? 1024,
          messages: [
            { role: "system", content: opts.system },
            { role: "user", content: opts.user },
          ],
        }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
      });

      if (!res.ok) {
        return null;
      }

      const data = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim() ?? "";
      if (!text) return null;
      return {
        text,
        model: data.model ?? requestedModel,
        provider: "ibm-bob-granite",
      };
    } catch {
      return null;
    }
  }

  const wx = resolveWatsonxConfig();
  if (wx) {
    const timeoutMs = opts.timeoutMs ?? 20_000;
    const modelId =
      opts.model && opts.model.includes("/") ? opts.model : wx.modelId;
    try {
      const token = await getWatsonxIamToken(wx.apiKey, timeoutMs);
      if (!token) return null;
      const res = await fetch(`${wx.url}/ml/v1/text/chat?version=2023-05-29`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          model_id: modelId,
          project_id: wx.projectId,
          temperature: opts.temperature ?? 0,
          max_tokens: opts.maxTokens ?? 1024,
          messages: [
            { role: "system", content: opts.system },
            { role: "user", content: opts.user },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        model_id?: string;
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim() ?? "";
      if (!text) return null;
      return {
        text,
        model: data.model_id ?? modelId,
        provider: "ibm-watsonx-granite",
      };
    } catch {
      return null;
    }
  }

  if (process.env.ANTHROPIC_API_KEY?.trim()) {
    try {
      const resp = await claudeClient().messages.create({
        model: CLAUDE_MODEL_FAST,
        max_tokens: opts.maxTokens ?? 1024,
        system: opts.system,
        messages: [{ role: "user", content: opts.user }],
      });
      const text = resp.content
        .map((b) => (b.type === "text" ? b.text : ""))
        .join("")
        .trim();
      if (!text) return null;
      return {
        text,
        model: CLAUDE_MODEL_FAST,
        provider: "anthropic-fallback",
      };
    } catch {
      return null;
    }
  }

  return null;
}
