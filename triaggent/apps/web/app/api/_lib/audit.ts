// Server-only module (imported exclusively by route handlers).
import { supabaseService } from "@triaggent/shared";
import { hasSupabaseServiceConfig } from "@triaggent/capability-registry";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Fire-and-forget audit_log insert. Payloads must contain only counts, ids
 * and verification metadata — NEVER raw images/base64, free text or PHI.
 */
export function auditNonBlocking(action: string, payload: Record<string, unknown>, caseId?: string | null): void {
  if (!hasSupabaseServiceConfig()) return;
  const linked = typeof caseId === "string" && UUID_RE.test(caseId);
  const row = {
    case_id: linked ? caseId : null,
    actor: "system:triaggent-rag",
    action,
    payload: linked || !caseId ? payload : { ...payload, unlinked_case_id: String(caseId).slice(0, 80) },
  };
  void (async () => {
    try {
      const db = supabaseService();
      let { error } = await db.from("audit_log").insert(row);
      if (error?.code === "23503") {
        ({ error } = await db.from("audit_log").insert({ ...row, case_id: null }));
      }
      if (error) console.error(`[audit] ${action} insert failed`, error.message);
    } catch (err) {
      console.error(`[audit] ${action} exception`, err instanceof Error ? err.message : String(err));
    }
  })();
}
