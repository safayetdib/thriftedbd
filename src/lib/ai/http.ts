import { NextResponse } from "next/server";
import { AiError } from "./errors";

const STATUS_BY_CODE: Record<AiError["code"], number> = {
  not_configured: 503,
  rate_limited: 429,
  bad_response: 502,
  upstream: 502,
};

/** JSON error response for AI routes; rethrows anything that isn't an AiError. */
export function aiErrorResponse(err: unknown, context: string) {
  if (!(err instanceof AiError)) throw err;
  console.error(`${context} failed (${err.code}): ${err.message}`);
  return NextResponse.json(
    { error: { message: err.message, code: err.code } },
    { status: STATUS_BY_CODE[err.code] },
  );
}

export function validationErrorResponse(message: string | undefined) {
  return NextResponse.json(
    { error: { message: message ?? "Invalid input", code: "VALIDATION_ERROR" } },
    { status: 400 },
  );
}
