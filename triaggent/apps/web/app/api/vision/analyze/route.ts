import { NextResponse } from "next/server";
import { analyzeBurnImage, validateBurnImagePayload } from "@triaggent/clinical-rag";
import { auditNonBlocking } from "../../_lib/audit";
import { parseCaseContext, tooLarge } from "../../_lib/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Base64 of a 5 MB image is ~6.7 MB; leave headroom for the JSON envelope.
const MAX_BODY_BYTES = 7_500_000;

export async function POST(req: Request) {
  if (tooLarge(req, MAX_BODY_BYTES)) {
    return NextResponse.json({ error: "Image exceeds the 5 MB limit.", status: "rejected_invalid_image" }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const v = validateBurnImagePayload(body.imageBase64, body.mimeType);
  if (!v.ok) {
    return NextResponse.json({ error: v.reason, status: "rejected_invalid_image" }, { status: v.httpStatus });
  }
  try {
    const obs = await analyzeBurnImage({
      imageBase64: v.base64,
      mimeType: v.mimeType,
      caseContext: parseCaseContext(body.caseContext).partial,
    });
    // Audit metadata only — never the image, its base64 or the cue text.
    auditNonBlocking("burn_photo_observation", {
      observation_id: obs.observationId,
      status: obs.status,
      provider: obs.provider ?? null,
      cue_count: obs.visualCues.length,
      followup_count: obs.groundedFollowUpClaims.length,
      image_bytes: v.bytes,
    });
    return NextResponse.json(obs);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
