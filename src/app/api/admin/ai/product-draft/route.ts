import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-auth";
import { connectDB } from "@/lib/db";
import { AiError, draftProductFromPhotos } from "@/lib/services/ai.service";
import { productDraftRequestSchema } from "@/lib/validations/ai.schema";

const STATUS_BY_CODE: Record<AiError["code"], number> = {
  not_configured: 503,
  rate_limited: 429,
  bad_response: 502,
  upstream: 502,
};

/** AI listing draft from downscaled product photos (admin only). */
export async function POST(request: Request) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const parsed = productDraftRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: { message: parsed.error.issues[0]?.message, code: "VALIDATION_ERROR" } },
      { status: 400 },
    );
  }

  try {
    await connectDB();
    const draft = await draftProductFromPhotos(parsed.data.images);
    return NextResponse.json({ data: draft });
  } catch (err) {
    if (err instanceof AiError) {
      console.error(`AI draft failed (${err.code}): ${err.message}`);
      return NextResponse.json(
        { error: { message: err.message, code: err.code } },
        { status: STATUS_BY_CODE[err.code] },
      );
    }
    throw err;
  }
}
