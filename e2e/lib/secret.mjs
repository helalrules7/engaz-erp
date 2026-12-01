/**
 * Types a secret into a field. Playwright puts the value in its call log when fill() fails, so the failure is replaced by
 * a message without it (no cause either): the seed password never reaches an error, a log or the CI output.
 */
export async function fillSecret(locator, value) {
  try {
    await locator.fill(value);
  } catch {
    throw new Error('FAIL: could not type into the password field');
  }
}
