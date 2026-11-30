export class LogoTooLargeError extends Error {
  override name = 'LogoTooLargeError';
}

/** Review m9: the browser could not read the file; the screen shows settings.logoUnreadable, never raw English. */
export class LogoReadError extends Error {
  override name = 'LogoReadError';
}
