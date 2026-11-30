import { NextResponse } from "next/server";
import { aiErrorResponse, validationErrorResponse } from "@/lib/ai/http";
import { requireAdmin } from "@/lib/api-auth";
import { connectDB } from "@/lib/db";
import { draftProductFromPhotos } from "@/lib/services/ai.service";
import { productDraftRequestSchema } from "@/lib/validations/ai.schema";

/** AI listing draft from downscaled product photos (admin only). */
export async function POST(request: Request) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const parsed = productDraftRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return validationErrorResponse(parsed.error.issues[0]?.message);

  try {
    await connectDB();
    const draft = await draftProductFromPhotos(parsed.data.images);
    return NextResponse.json({ data: draft });
  } catch (err) {
    return aiErrorResponse(err, "AI draft");
  }
}
