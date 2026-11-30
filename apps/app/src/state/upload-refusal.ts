/**
 * Final review M9 + review m7: whether an upload's HTTP error is a refusal the user must hear about. 401 (a spoiled
 * access token), 408 and 429 pass by themselves; an auth refusal the token manager handled has its own screen. Any other
 * 4xx (device_mismatch, a body the server refuses) never heals by retrying.
 */
export function isUploadRefusal(status: number, handledByAuth: boolean): boolean {
  if (handledByAuth) return false;
  if (status === 401 || status === 408 || status === 429) return false;
  return status >= 400 && status < 500;
}
