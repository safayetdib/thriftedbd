export class AiError extends Error {
  constructor(
    public code: "not_configured" | "rate_limited" | "bad_response" | "upstream",
    message: string,
  ) {
    super(message);
  }
}
