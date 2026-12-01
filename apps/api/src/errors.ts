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

/** M0 review: one stable public code per 4xx; Fastify's internal codes (FST_ERR_...) never reach a client. */
const PUBLIC_CODES: Readonly<Record<number, string>> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  405: 'method_not_allowed',
  406: 'not_acceptable',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  429: 'rate_limited',
};

export function publicErrorCode(status: number): string {
  return PUBLIC_CODES[status] ?? 'bad_request';
}

/**
 * M1a final review (secrets in logs): drizzle puts the query parameters in its message (an e-mail, a refresh-token
 * hash) and Postgres puts row values in `detail`. Only the type, the message up to its parameters, the SQLSTATE and the
 * stack frames reach a log; the cause chain the same way, three levels deep.
 */
export function errorForLog(error: unknown, depth = 0): Record<string, unknown> {
  if (!(error instanceof Error)) return { type: typeof error };
  const record = error as Error & { code?: unknown; cause?: unknown };
  return {
    type: error.name,
    message: (error.message.split('\nparams:')[0] ?? '').slice(0, 500),
    ...(typeof record.code === 'string' ? { code: record.code } : {}),
    ...(record.cause !== undefined && depth < 3 ? { cause: errorForLog(record.cause, depth + 1) } : {}),
    // Frames only: the first stack lines repeat the message, parameters included.
    ...(error.stack ? { stack: error.stack.split('\n').filter((line) => /^\s+at /.test(line)).slice(0, 5).join('\n') } : {}),
  };
}
