import { NextResponse } from "next/server";
import { aiErrorResponse, validationErrorResponse } from "@/lib/ai/http";
import { requireSuperAdmin } from "@/lib/api-auth";
import { connectDB } from "@/lib/db";
import { resolveConnection } from "@/lib/services/ai-config.service";
import { listProviderModels } from "@/lib/services/ai.service";
import { aiConnectionInputSchema } from "@/lib/validations/ai.schema";

/** Settings → AI "Load models": what this key can use, free/vision flagged where known. */
export async function POST(request: Request) {
  const forbidden = await requireSuperAdmin();
  if (forbidden) return forbidden;

  const parsed = aiConnectionInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return validationErrorResponse(parsed.error.issues[0]?.message);

  try {
    await connectDB();
    const connection = await resolveConnection(parsed.data);
    return NextResponse.json({ data: await listProviderModels(connection) });
  } catch (err) {
    return aiErrorResponse(err, "AI model list");
  }
}
