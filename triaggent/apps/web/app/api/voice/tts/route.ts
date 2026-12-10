import { NextResponse } from "next/server";
import { z } from "zod";
import { synthesizeSpeech } from "../../_lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TtsSchema = z.object({ text: z.string().trim().min(1).max(1800) });

export async function POST(req: Request) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = TtsSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "validation failed", details: parsed.error.flatten() }, { status: 422 });
  }
  return NextResponse.json(await synthesizeSpeech(parsed.data.text));
}
