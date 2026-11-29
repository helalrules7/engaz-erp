export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    /** Sent as the Retry-After header when set. */
    readonly retryAfterSeconds?: number,
  ) {
    super(code);
  }
}
