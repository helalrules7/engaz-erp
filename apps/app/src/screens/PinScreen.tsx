import { isAcceptablePin, normalizePinInput, PIN_LENGTH } from '@engaz/data';
import { Banner, Clay, Field } from '@engaz/ui';
import { useRef, useState } from 'react';
import { errorText, useApp } from '../app-state';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { GateLayout } from './GateLayout';

export function PinScreen({ mode, message }: { mode: 'setup' | 'unlock'; message?: string }) {
  const { t } = useI18n();
  const app = useApp();
  const [pin, setPinValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const flight = useRef(createSingleFlight()).current;

  // One submit at a time: a double Enter must not spend two of the 5 attempts with the same PIN.
  const submit = (): Promise<boolean> => flight(submitOnce);

  async function submitOnce(): Promise<void> {
    setError(null);
    if (mode === 'setup' && !isAcceptablePin(pin)) {
      setError(t('pin.rules'));
      return;
    }
    // A short entry is a typo, not a guess: it never spends one of the 5 attempts.
    if (mode === 'unlock' && pin.length !== PIN_LENGTH) {
      setError(t('pin.short'));
      return;
    }
    setBusy(true);
    try {
      if (mode === 'setup') await app.setupPin(pin);
      else await app.unlock(pin);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
      setPinValue('');
    }
  }

  return (
    <GateLayout title={mode === 'setup' ? t('pin.setupTitle') : t('pin.unlockTitle')} message={message}>
      <Field
        testID="pin"
        label={t('pin.label')}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={PIN_LENGTH}
        ltr
        value={pin}
        // Arabic-Indic digits from an Arabic keypad count as the same PIN (M1a Task 16 polish).
        onChangeText={(text) => setPinValue(normalizePinInput(text))}
        onSubmitEditing={() => void submit()}
        style={{ fontSize: 22, letterSpacing: 8, textAlign: 'center' }}
      />
      <Clay variant="primary" label={mode === 'setup' ? t('pin.save') : t('pin.open')} busy={busy} onPress={() => void submit()} />
      {error ? <Banner tone="danger" message={error} /> : null}
    </GateLayout>
  );
}
