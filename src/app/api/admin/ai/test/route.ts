import { NextResponse } from "next/server";
import { aiErrorResponse, validationErrorResponse } from "@/lib/ai/http";
import { MAX_AI_IMAGES } from "@/lib/ai/providers";
import { SAMPLE_PRODUCT_PHOTO } from "@/lib/ai/sample-photo";
import { requireSuperAdmin } from "@/lib/api-auth";
import { connectDB } from "@/lib/db";
import { resolveConnection } from "@/lib/services/ai-config.service";
import { AiError, testAiConnection } from "@/lib/services/ai.service";
import { aiConnectionInputSchema } from "@/lib/validations/ai.schema";
import { z } from "zod";

const testInputSchema = aiConnectionInputSchema.extend({
  fallbackModel: z.string().trim().max(120).optional(),
});

/** Settings → AI "Test": one real draft of a sample photo with the form's (unsaved) values. */
export async function POST(request: Request) {
  const forbidden = await requireSuperAdmin();
  if (forbidden) return forbidden;

  const parsed = testInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return validationErrorResponse(parsed.error.issues[0]?.message);

  try {
    if (!parsed.data.model) throw new AiError("not_configured", "Choose a model first");
    await connectDB();
    const connection = await resolveConnection(parsed.data);
    const result = await testAiConnection(
      {
        source: "admin",
        ...connection,
        model: parsed.data.model,
        fallbackModel: parsed.data.fallbackModel || undefined,
        maxImages: MAX_AI_IMAGES,
      },
      SAMPLE_PRODUCT_PHOTO,
    );
    return NextResponse.json({ data: result });
  } catch (err) {
    return aiErrorResponse(err, "AI test");
  }
}
