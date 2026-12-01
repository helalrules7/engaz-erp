import { describe, expect, it } from 'vitest';
import { desktopText } from './messages';

describe('desktop dialogs (M1b: Electron messages from the catalog)', () => {
  it('says it in Arabic, then in English', () => {
    const text = desktopText('desktop.portInUse', { port: 40031 });
    expect(text).toBe('البورت 40031 مستخدم من برنامج تاني. اقفله وافتح إنجاز تاني.\n\nPort 40031 is used by another program. Close it and open ENGAZ again.');
  });
});
