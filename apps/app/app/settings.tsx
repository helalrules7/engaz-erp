import { usePowerSync, useQuery } from '@powersync/react';
import { companyIdentityFromRow, COMPANY_SQL, getLocalDevice, getLocalPrincipal, getSession, type CompanyRow } from '@engaz/data';
import type { Role } from '@engaz/domain';
import type { MessageKey } from '@engaz/i18n';
import { AppText, Banner, Clay, Column, Field, Row, Solid } from '@engaz/ui';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image } from 'react-native';
import { api, errorText, useApp } from '../src/app-state';
import { useI18n } from '../src/i18n/I18nProvider';
import { LOGO_PICK_SUPPORTED, LogoReadError, LogoTooLargeError, pickLogo } from '../src/settings/pick-logo';
import { createSingleFlight } from '../src/state/single-flight';
import { useThemePrefs } from '../src/theme/AppTheme';
import type { LitePref, ThemePref } from '../src/theme/preferences';

const THEMES: readonly [ThemePref, MessageKey][] = [
  ['system', 'settings.themeSystem'],
  ['light', 'settings.themeLight'],
  ['dark', 'settings.themeDark'],
];
const LITE: readonly [LitePref, MessageKey][] = [
  ['auto', 'settings.liteAuto'],
  ['on', 'settings.liteOn'],
  ['off', 'settings.liteOff'],
];

interface Account {
  role: Role;
  displayName: string;
  deviceCode: string;
}

/** Account, language, appearance and lite mode for everyone; the company name and logo for the owner (D12, D13). */
export default function SettingsScreen() {
  const db = usePowerSync();
  const app = useApp();
  const { t, language, setLanguage } = useI18n();
  const prefs = useThemePrefs();
  const [account, setAccount] = useState<Account | null>(null);
  const [message, setMessage] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);
  const { data: companyRows } = useQuery<CompanyRow>(COMPANY_SQL);
  const company = companyIdentityFromRow(companyRows[0]);
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [logo, setLogo] = useState<string | null>(null);
  const [loadedCompany, setLoadedCompany] = useState(false);
  const [busy, setBusy] = useState(false);
  const flight = useRef(createSingleFlight()).current;

  useEffect(() => {
    Promise.all([getLocalPrincipal(db), getSession(db), getLocalDevice(db)])
      .then(([principal, session, device]) => setAccount({ role: principal.role, displayName: session?.displayName ?? '', deviceCode: device?.deviceCode ?? '' }))
      .catch(() => undefined);
  }, [db]);

  useEffect(() => {
    if (loadedCompany || companyRows.length === 0) return;
    setName(company.name ?? '');
    setNameEn(company.nameEn ?? '');
    setLogo(company.logoDataUrl);
    setLoadedCompany(true);
  }, [companyRows, loadedCompany, company.name, company.nameEn, company.logoDataUrl]);

  /** One action at a time: a double tap never saves, signs out or switches the language twice. */
  async function run(action: () => Promise<string | null>): Promise<void> {
    await flight(async () => {
      setBusy(true);
      setMessage(null);
      try {
        const text = await action();
        if (text) setMessage({ tone: 'info', text });
      } catch (cause) {
        const text =
          cause instanceof LogoTooLargeError
            ? t('settings.logoTooLarge')
            : cause instanceof LogoReadError
              ? t('settings.logoUnreadable')
              : t('settings.notSaved', { reason: errorText(cause) });
        setMessage({ tone: 'danger', text });
      } finally {
        setBusy(false);
      }
    });
  }

  async function saveCompany(): Promise<string> {
    if (!app.tokens) return t('settings.needsOnline');
    await api.setCompanyIdentity(await app.tokens.getAccessToken(), { name: name.trim(), nameEn: nameEn.trim() === '' ? null : nameEn.trim(), logoDataUrl: logo });
    return t('settings.companySaved');
  }

  return (
    <Column gap={12}>
      {message ? <Banner tone={message.tone} message={message.text} /> : null}

      <Solid style={{ gap: 10 }}>
        <AppText variant="section">{t('settings.account')}</AppText>
        {account ? (
          <AppText>
            {account.displayName} · {t(`role.${account.role}` as MessageKey)} · {t('settings.device', { code: account.deviceCode })}
          </AppText>
        ) : null}
        <Row gap={8} wrap>
          {account?.role === 'owner' ? <Clay label={t('settings.devices')} onPress={() => router.push('/devices' as Href)} /> : null}
          {account && account.role !== 'auditor' ? <Clay label={t('settings.syncFiles')} onPress={() => router.push('/sync-files' as Href)} /> : null}
          <Clay variant="danger" label={t('settings.signOut')} disabled={busy} onPress={() => void run(async () => (await app.signOut(), null))} />
        </Row>
      </Solid>

      <Solid style={{ gap: 10 }}>
        <AppText variant="section">{t('settings.language')}</AppText>
        <Row gap={8} wrap>
          <Clay label={t('language.ar')} selected={language === 'ar'} onPress={() => void run(async () => (await setLanguage('ar'), null))} />
          <Clay label={t('language.en')} selected={language === 'en'} onPress={() => void run(async () => (await setLanguage('en'), null))} />
        </Row>
        <AppText variant="small" tone="muted">
          {t('settings.languageNote')}
        </AppText>
      </Solid>

      <Solid style={{ gap: 10 }}>
        <AppText variant="section">{t('settings.theme')}</AppText>
        <Row gap={8} wrap>
          {THEMES.map(([value, label]) => (
            <Clay key={value} label={t(label)} selected={prefs.themePref === value} onPress={() => void prefs.setThemePref(value)} />
          ))}
        </Row>
        <AppText variant="section">{t('settings.lite')}</AppText>
        <Row gap={8} wrap>
          {LITE.map(([value, label]) => (
            <Clay key={value} label={t(label)} selected={prefs.litePref === value} onPress={() => void prefs.setLitePref(value)} />
          ))}
        </Row>
        <AppText variant="small" tone="muted">
          {t('settings.liteNote')}
        </AppText>
      </Solid>

      {account?.role === 'owner' ? (
        <Solid style={{ gap: 10 }}>
          <AppText variant="section">{t('settings.company')}</AppText>
          <Field label={t('settings.companyName')} value={name} onChangeText={setName} maxLength={80} />
          <Field label={t('settings.companyNameEn')} value={nameEn} onChangeText={setNameEn} maxLength={80} ltr />
          <AppText variant="small" tone="muted">
            {t('settings.logo')}
          </AppText>
          {logo ? <Image source={{ uri: logo }} style={{ width: 64, height: 64, borderRadius: 16 }} accessibilityIgnoresInvertColors /> : null}
          {LOGO_PICK_SUPPORTED ? (
            <Row gap={8} wrap>
              <Clay
                label={t('settings.pickLogo')}
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    const picked = await pickLogo();
                    if (picked) setLogo(picked);
                    return null;
                  })
                }
              />
              {logo ? <Clay label={t('settings.removeLogo')} disabled={busy} onPress={() => setLogo(null)} /> : null}
            </Row>
          ) : (
            <AppText variant="small" tone="muted">
              {t('settings.logoNative')}
            </AppText>
          )}
          <AppText variant="small" tone="muted">
            {t('settings.logoHint')}
          </AppText>
          {/* Final review m1: a save sends all three fields, so it waits for the synced company row; saving before it
              arrived would clear the stored English name and logo. */}
          {loadedCompany ? null : (
            <AppText variant="small" tone="muted">
              {t('common.loading')}
            </AppText>
          )}
          <Clay variant="primary" label={t('settings.saveCompany')} busy={busy} disabled={!loadedCompany || name.trim().length < 2} onPress={() => void run(saveCompany)} />
        </Solid>
      ) : null}
    </Column>
  );
}
