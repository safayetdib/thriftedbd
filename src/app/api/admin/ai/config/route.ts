import { NextResponse } from "next/server";
import { validationErrorResponse } from "@/lib/ai/http";
import { requireSuperAdmin } from "@/lib/api-auth";
import { connectDB } from "@/lib/db";
import { getAiConfigForAdmin, saveAiConfig } from "@/lib/services/ai-config.service";
import { aiConfigInputSchema } from "@/lib/validations/ai.schema";

/** Settings → AI. Superadmin only; the API key is write-only (only a hint comes back). */
export async function GET() {
  const forbidden = await requireSuperAdmin();
  if (forbidden) return forbidden;

  await connectDB();
  return NextResponse.json({ data: await getAiConfigForAdmin() });
}

export async function PUT(request: Request) {
  const forbidden = await requireSuperAdmin();
  if (forbidden) return forbidden;

  const parsed = aiConfigInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return validationErrorResponse(parsed.error.issues[0]?.message);

  await connectDB();
  try {
    await saveAiConfig(parsed.data);
  } catch (err) {
    // e.g. AUTH_SECRET missing - never store the key in plain text instead.
    return NextResponse.json(
      {
        error: {
          message: err instanceof Error ? err.message : "Couldn't save",
          code: "SAVE_FAILED",
        },
      },
      { status: 500 },
    );
  }
  return NextResponse.json({ data: await getAiConfigForAdmin() });
}
