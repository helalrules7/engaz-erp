import { COMPANY_LOGO_MAX_CHARS } from '@engaz/domain';
import { LogoReadError, LogoTooLargeError } from './logo-error';

export { LogoReadError, LogoTooLargeError };

export const LOGO_PICK_SUPPORTED = true;
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** A hidden file input; the data URL must fit the server's limit (decision D12) and be one of the three raster types. */
export function pickLogo(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = TYPES.join(',');
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      if (!TYPES.includes(file.type)) {
        reject(new LogoTooLargeError(file.type));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const url = typeof reader.result === 'string' ? reader.result : '';
        if (url.length === 0 || url.length > COMPANY_LOGO_MAX_CHARS) reject(new LogoTooLargeError(String(url.length)));
        else resolve(url);
      };
      reader.onerror = () => reject(new LogoReadError(reader.error?.message ?? 'read failed'));
      reader.readAsDataURL(file);
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
