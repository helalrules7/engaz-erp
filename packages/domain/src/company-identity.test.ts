import { describe, expect, it } from 'vitest';
import { COMPANY_LOGO_MAX_CHARS, companyIdentitySchema } from './schemas';

describe('companyIdentitySchema (decisions D12, D13)', () => {
  it('trims the names, turns an empty English name into null and keeps a small PNG logo', () => {
    const logo = `data:image/png;base64,${'A'.repeat(100)}`;
    expect(companyIdentitySchema.parse({ name: '  شركة التطوير ', nameEn: '  ', logoDataUrl: logo })).toEqual({ name: 'شركة التطوير', nameEn: null, logoDataUrl: logo });
    expect(companyIdentitySchema.parse({ name: 'شركة التطوير' })).toEqual({ name: 'شركة التطوير', nameEn: null, logoDataUrl: null });
  });

  it('refuses SVG and non-image data URLs, a logo above the limit, a one-letter name, NUL and extra keys', () => {
    for (const bad of [
      { name: 'شركة', logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
      { name: 'شركة', logoDataUrl: 'data:text/html;base64,PGI+' },
      { name: 'شركة', logoDataUrl: `data:image/png;base64,${'A'.repeat(COMPANY_LOGO_MAX_CHARS)}` },
      { name: 'ش' },
      { name: 'شركة\u0000' },
      { name: 'شركة', color: 'amber' },
    ]) {
      expect(companyIdentitySchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
    }
  });
});
