import { claudeClient, CLAUDE_MODEL_FAST } from "./claude.js";

/** IBM Bob Inference API model aliases supported by the challenge runtime. */
export const GRANITE_MODELS = {
  primary: "premium",
  fast: "fast",
  wxo: "wxO-model",
  code: "granite-8b-code-instruct",
} as const;

export interface GraniteChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface GraniteChatOptions {
  system: string;
  /** Current user turn (always sent last). */
  user: string;
  /**
   * Optional prior conversation history, sent after `system` and before the
   * current `user` turn. Enables multi-turn chat without changing the
   * single-turn call signature.
   */
  messages?: GraniteChatMessage[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

/** Build the OpenAI-compatible message array: system, history, current user turn. */
function buildChatMessages(opts: GraniteChatOptions): GraniteChatMessage[] {
  const out: GraniteChatMessage[] = [{ role: "system", content: opts.system }];
  for (const m of opts.messages ?? []) {
    if (!m || typeof m.content !== "string" || !m.content.trim()) continue;
    out.push({ role: m.role, content: m.content });
  }
  out.push({ role: "user", content: opts.user });
  return out;
}

/**
 * Anthropic requires alternating user/assistant turns starting with user and
 * no system role inside messages. Fold extra system turns into the system
 * prompt and merge consecutive same-role turns.
 */
function toAnthropicTurns(opts: GraniteChatOptions): {
  system: string;
  turns: Array<{ role: "user" | "assistant"; content: string }>;
} {
  let system = opts.system;
  const turns: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const m of buildChatMessages(opts).slice(1)) {
    if (m.role === "system") {
      system += `\n\n${m.content}`;
      continue;
    }
    const last = turns[turns.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${m.content}`;
    else turns.push({ role: m.role, content: m.content });
  }
  while (turns.length > 0 && turns[0]!.role !== "user") turns.shift();
  return { system, turns };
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
  const modelId = (process.env.WATSONX_MODEL_ID ?? "ibm/granite-4-h-small").trim();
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
          messages: buildChatMessages(opts),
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
          messages: buildChatMessages(opts),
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
      const { system, turns } = toAnthropicTurns(opts);
      const resp = await claudeClient().messages.create(
        {
          model: CLAUDE_MODEL_FAST,
          max_tokens: opts.maxTokens ?? 1024,
          system,
          messages: turns.length > 0 ? turns : [{ role: "user", content: opts.user }],
        },
        { timeout: opts.timeoutMs ?? 20_000 },
      );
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

// ---------------------------------------------------------------------------
// Multimodal (vision) chat — used only for the optional, non-diagnostic burn
// photo observation assistant. Returns null whenever no vision-capable
// provider is configured or any request fails, so callers degrade to
// `vision_unavailable` instead of throwing.
// ---------------------------------------------------------------------------

export interface GraniteVisionOptions {
  system: string;
  prompt: string;
  /** Raw base64 without a `data:` prefix. */
  imageBase64: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

export interface GraniteVisionResult {
  text: string;
  model: string;
  provider: "ibm-watsonx-vision" | "ibm-bob-vision" | "anthropic-vision";
}

/** True when at least one vision-capable provider is configured. */
export function hasVisionProvider(): boolean {
  return Boolean(
    resolveWatsonxConfig() ||
      (resolveBobApiKey() && (process.env.IBM_BOB_VISION_MODEL ?? "").trim()) ||
      process.env.ANTHROPIC_API_KEY?.trim(),
  );
}

/**
 * watsonx.ai image-capable chat models, tried in order. IBM retires models
 * per region (llama-3-2-11b-vision now answers 404 model_not_supported in
 * us-south), so a retired id falls through to the next instead of silently
 * disabling burn-photo cues. WATSONX_VISION_MODEL_ID, when set, goes first.
 */
const WATSONX_VISION_MODELS = [
  "meta-llama/llama-4-maverick-17b-128e-instruct-fp8",
  "mistralai/mistral-small-3-1-24b-instruct-2503",
  "meta-llama/llama-3-2-11b-vision-instruct",
];
/** Model id that last answered; skips retired ids on later calls. */
let watsonxVisionModelCache: string | null = null;

function watsonxVisionCandidates(): string[] {
  const configured = (process.env.WATSONX_VISION_MODEL_ID ?? "").trim();
  const list = [watsonxVisionModelCache, configured, ...WATSONX_VISION_MODELS].filter((m): m is string => Boolean(m));
  return Array.from(new Set(list));
}

function extractChatText(data: unknown): string {
  const d = data as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = d.choices?.[0]?.message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((c) => (c && typeof c === "object" && "text" in c ? String((c as { text: unknown }).text ?? "") : ""))
      .join("")
      .trim();
  }
  return "";
}

export async function graniteVisionChat(
  opts: GraniteVisionOptions,
): Promise<GraniteVisionResult | null> {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const dataUri = `data:${opts.mimeType};base64,${opts.imageBase64}`;
  const userContent = [
    { type: "text", text: opts.prompt },
    { type: "image_url", image_url: { url: dataUri } },
  ];

  // 1. IBM watsonx.ai multimodal chat (OpenAI-compatible content parts)
  const wx = resolveWatsonxConfig();
  if (wx) {
    try {
      const token = await getWatsonxIamToken(wx.apiKey, timeoutMs);
      for (const modelId of token ? watsonxVisionCandidates() : []) {
        const res = await fetch(`${wx.url}/ml/v1/text/chat?version=2023-05-29`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
          body: JSON.stringify({
            model_id: modelId,
            project_id: wx.projectId,
            temperature: opts.temperature ?? 0,
            max_tokens: opts.maxTokens ?? 900,
            messages: [
              { role: "system", content: opts.system },
              { role: "user", content: userContent },
            ],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.ok) {
          const text = extractChatText(await res.json());
          if (text) {
            watsonxVisionModelCache = modelId;
            return { text, model: modelId, provider: "ibm-watsonx-vision" };
          }
          break; // the model answered but said nothing usable: try the next provider
        }
        // 404 = model retired/not offered in this region; 400 = model rejects image
        // input. Either way try the next candidate; anything else is not model-specific.
        if (res.status !== 404 && res.status !== 400) break;
        if (watsonxVisionModelCache === modelId) watsonxVisionModelCache = null;
      }
    } catch {
      // fall through to the next provider
    }
  }

  // 2. IBM Bob — only when a vision model is explicitly configured (never send
  //    images to the text-only `fast` alias).
  const bobKey = resolveBobApiKey();
  const bobVisionModel = (process.env.IBM_BOB_VISION_MODEL ?? "").trim();
  if (bobKey && bobVisionModel) {
    const base = resolveBobBaseUrl();
    const url = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${bobKey}` },
        body: JSON.stringify({
          model: bobVisionModel,
          temperature: opts.temperature ?? 0,
          max_tokens: opts.maxTokens ?? 900,
          messages: [
            { role: "system", content: opts.system },
            { role: "user", content: userContent },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) {
        const text = extractChatText(await res.json());
        if (text) return { text, model: bobVisionModel, provider: "ibm-bob-vision" };
      }
    } catch {
      // fall through
    }
  }

  // 3. Anthropic Claude vision (base64 image block)
  if (process.env.ANTHROPIC_API_KEY?.trim()) {
    try {
      const resp = await claudeClient().messages.create(
        {
          model: CLAUDE_MODEL_FAST,
          max_tokens: opts.maxTokens ?? 900,
          system: opts.system,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image",
                  source: { type: "base64", media_type: opts.mimeType, data: opts.imageBase64 },
                },
                { type: "text", text: opts.prompt },
              ],
            },
          ],
        },
        { timeout: timeoutMs },
      );
      const text = resp.content
        .map((b) => (b.type === "text" ? b.text : ""))
        .join("")
        .trim();
      if (text) return { text, model: CLAUDE_MODEL_FAST, provider: "anthropic-vision" };
    } catch {
      // fall through
    }
  }

  // 4. No vision-capable provider (or every request failed / timed out)
  return null;
}
