import { ApiError, PendingWorkError } from '@engaz/data';
import { Banner, Clay, Field } from '@engaz/ui';
import { useRef, useState } from 'react';
import { LocalWorkKeptError, errorText, retryAfterText, useApp } from '../app-state';
import { useI18n } from '../i18n/I18nProvider';
import { t } from '../i18n/runtime';
import { createSingleFlight } from '../state/single-flight';
import { GateLayout } from './GateLayout';

function loginErrorText(cause: unknown): string {
  if (cause instanceof LocalWorkKeptError) {
    return cause.pending === null ? t('login.lockedKept') : t('login.pendingKept', { count: cause.pending });
  }
  if (cause instanceof PendingWorkError) return errorText(cause);
  if (cause instanceof ApiError) {
    if (cause.code === 'invalid_credentials') return t('login.invalid');
    if (cause.code === 'too_many_attempts') return t('login.tooMany', { retry: retryAfterText(cause) });
    if (cause.status === 429 || cause.status === 503) return errorText(cause);
    if (cause.code === 'device_revoked') return t('login.revoked');
    if (cause.code === 'user_disabled') return t('login.disabled');
    return t('login.refused', { code: cause.code });
  }
  // fetch throws a TypeError when there is no network; any other Error carries its own message.
  if (cause instanceof Error && !(cause instanceof TypeError)) return cause.message;
  return t('login.offline');
}

export function LoginScreen({ message }: { message?: string }) {
  const { t: tr } = useI18n();
  const app = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const flight = useRef(createSingleFlight()).current;

  // One action at a time: Enter twice must not start two logins (each wrong password counts toward the lockout).
  async function run(action: () => Promise<void>): Promise<void> {
    await flight(async () => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await action();
      } catch (cause) {
        setError(loginErrorText(cause));
      } finally {
        setBusy(false);
      }
    });
  }

  const signIn = () => void run(() => app.login(identifier.trim(), password));

  return (
    <GateLayout title={tr('login.title')} message={message}>
      <Field testID="login-identifier" label={tr('login.identifier')} autoCapitalize="none" autoComplete="username" keyboardType="email-address" ltr value={identifier} onChangeText={setIdentifier} />
      <Field testID="login-password" label={tr('login.password')} autoComplete="password" secureTextEntry ltr value={password} onChangeText={setPassword} onSubmitEditing={signIn} />
      <Clay variant="primary" label={tr('login.submit')} busy={busy} onPress={signIn} />
      {error ? <Banner tone="danger" message={error} /> : null}
      {notice ? <Banner tone="info" message={notice} /> : null}
      {app.canResume ? <Clay label={tr('login.resume')} onPress={() => app.resume()} /> : null}
      {app.db ? (
        <Clay
          label={tr('action.exportSyncFile')}
          disabled={busy}
          onPress={() => void run(async () => setNotice(tr('action.exported', { count: await app.exportPendingWork() })))}
        />
      ) : null}
      <Clay variant="danger" label={tr('action.wipeDevice')} disabled={busy} onPress={() => void run(() => app.wipe())} />
    </GateLayout>
  );
}
