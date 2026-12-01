import type { MessageKey } from '@engaz/i18n';
import { roleApprovalLimitsSchema, type ApprovingRole } from '@engaz/domain';
import { AppText, Banner, Clay, Field } from '@engaz/ui';
import { useRef, useState } from 'react';
import { api, errorText, useApp } from '../app-state';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { canPasswordLogin } from '../state/sync-block';
import { GateLayout } from './GateLayout';

const FIELDS: readonly { role: ApprovingRole; label: MessageKey }[] = [
  { role: 'accountant', label: 'limits.accountant' },
  { role: 'treasurer', label: 'limits.treasurer' },
  { role: 'storekeeper', label: 'limits.storekeeper' },
  { role: 'engineer', label: 'limits.engineer' },
];

/**
 * A10: the owner's mandatory first-run screen. No skip: every approving role needs a limit (0 sends every approval to
 * the owner). checkError: the server could not say whether the limits are set (busy, offline); retry asks again.
 */
export function ApprovalLimitsScreen({ checkError }: { checkError?: string }) {
  const { t } = useI18n();
  const app = useApp();
  const [values, setValues] = useState<Record<ApprovingRole, string>>({ accountant: '', treasurer: '', storekeeper: '', engineer: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const flight = useRef(createSingleFlight()).current;

  // Save, retry and password login never overlap.
  const save = (): Promise<boolean> => flight(saveOnce);
  const retry = (): Promise<boolean> => flight(retryOnce);
  const passwordLogin = (): Promise<boolean> => flight(async () => app.reauthenticate());

  async function saveOnce(): Promise<void> {
    setError(null);
    const parsed = roleApprovalLimitsSchema.safeParse(values);
    if (!parsed.success) {
      setError(t('limits.invalid'));
      return;
    }
    if (!app.tokens) {
      setError(t('limits.offline'));
      return;
    }
    setBusy(true);
    try {
      await api.setApprovalLimits(await app.tokens.getAccessToken(), parsed.data);
      app.approvalLimitsSaved();
    } catch (cause) {
      setError(t('limits.notSaved', { reason: errorText(cause) }));
    } finally {
      setBusy(false);
    }
  }

  async function retryOnce(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await app.checkApprovalLimits();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <GateLayout title={t('limits.title')}>
      {canPasswordLogin(app.syncBlockKind) ? <Clay label={t('action.passwordLogin')} disabled={busy} onPress={() => void passwordLogin()} /> : null}
      {checkError ? (
        <Banner tone="warn" message={checkError}>
          <Clay size="sm" label={t('common.retry')} disabled={busy} onPress={() => void retry()} />
        </Banner>
      ) : null}
      <AppText>{t('limits.intro')}</AppText>
      {FIELDS.map((field) => (
        <Field
          key={field.role}
          testID={`limit-${field.role}`}
          label={t(field.label)}
          keyboardType="decimal-pad"
          ltr
          value={values[field.role]}
          onChangeText={(text) => setValues((current) => ({ ...current, [field.role]: text }))}
        />
      ))}
      <Clay variant="primary" label={t('limits.save')} busy={busy} onPress={() => void save()} />
      {error ? <Banner tone="danger" message={error} /> : null}
    </GateLayout>
  );
}
