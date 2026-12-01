/** The SQLSTATE of a pg error, looking through drizzle's `cause` wrapper. */
export function sqlStateOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const record = error as { code?: unknown; cause?: unknown };
  if (typeof record.code === 'string') return record.code;
  return record.cause !== undefined ? sqlStateOf(record.cause) : null;
}

export const failsWith = (code: string) => (error: unknown) => sqlStateOf(error) === code;
