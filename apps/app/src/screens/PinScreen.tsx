import { isAcceptablePin, normalizePinInput, PIN_LENGTH } from '@engaz/data';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { errorText, useApp } from '../app-state';

export function PinScreen({ mode, message }: { mode: 'setup' | 'unlock'; message?: string }) {
  const app = useApp();
  const [pin, setPinValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(): Promise<void> {
    setError(null);
    if (mode === 'setup' && !isAcceptablePin(pin)) {
      setError('الـ PIN 6 أرقام، من غير رقم متكرر ولا أرقام متسلسلة');
      return;
    }
    // A short entry is a typo, not a guess: it never spends one of the 5 attempts.
    if (mode === 'unlock' && pin.length !== PIN_LENGTH) {
      setError('الـ PIN 6 أرقام');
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
    <View style={styles.screen}>
      <Text style={styles.title}>{mode === 'setup' ? 'اختار PIN للدخول offline' : 'اكتب الـ PIN'}</Text>
      {message ? <Text>{message}</Text> : null}
      <TextInput
        style={styles.input}
        accessibilityLabel="PIN"
        keyboardType="number-pad"
        secureTextEntry
        maxLength={PIN_LENGTH}
        value={pin}
        // Arabic-Indic digits from an Arabic keypad count as the same PIN (Task 16 polish).
        onChangeText={(text) => setPinValue(normalizePinInput(text))}
      />
      <Pressable accessibilityRole="button" style={styles.button} disabled={busy} onPress={() => void submit()}>
        <Text>{mode === 'setup' ? 'حفظ الـ PIN' : 'فتح'}</Text>
      </Pressable>
      {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, fontSize: 22, letterSpacing: 8 },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#f59e0b' },
});
