const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * Replaces every lone UTF-16 surrogate with U+FFFD, as the UTF-8 encoder does for text columns.
 * Without it, jsonb rejects the `\udXXX` escape that JSON.stringify keeps (22P02).
 */
export function toWellFormedText(value: string): string {
  return value.replace(LONE_SURROGATE, '\uFFFD');
}

export function hasNul(value: string): boolean {
  return value.includes('\u0000');
}

/** Cuts to maxLength UTF-16 units; a pair split at the edge becomes U+FFFD. */
export function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return toWellFormedText(value.slice(0, maxLength));
}
