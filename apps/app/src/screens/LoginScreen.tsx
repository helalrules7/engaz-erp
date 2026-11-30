import { ApiError, PendingWorkError } from '@engaz/data';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LocalWorkKeptError, errorText, retryAfterText, useApp } from '../app-state';

function loginErrorText(cause: unknown): string {
  if (cause instanceof LocalWorkKeptError) {
    return cause.pending === null
      ? 'البيانات المقفولة على المتصفح ده لسه موجودة. صاحبها يدخل بالباسورد ويصدّر شغله، أو امسحها لو متأكد'
      : `على الجهاز ده ${cause.pending} عملية ماوصلتش للسيرفر. لازم تتصدّر في ملف مزامنة قبل أي دخول جديد`;
  }
  if (cause instanceof PendingWorkError) return errorText(cause);
  if (cause instanceof ApiError) {
    if (cause.code === 'invalid_credentials') return 'الإيميل أو الباسورد غلط';
    if (cause.code === 'too_many_attempts') return `محاولات كتير غلط. ${retryAfterText(cause)}`;
    if (cause.status === 429 || cause.status === 503) return errorText(cause);
    if (cause.code === 'device_revoked') return 'الجهاز ده اتلغى من الإدارة. بياناته محفوظة: صدّرها في ملف مزامنة الأول';
    if (cause.code === 'user_disabled') return 'الحساب ده اتوقف. بيانات الجهاز محفوظة: صدّرها في ملف مزامنة الأول';
    return `السيرفر رفض الدخول (${cause.code})`;
  }
  // fetch throws a TypeError when there is no network; any other Error carries its own message.
  if (cause instanceof Error && !(cause instanceof TypeError)) return cause.message;
  return 'مفيش اتصال بالسيرفر. أول دخول على أي جهاز لازم يبقى online';
}

export function LoginScreen({ message }: { message?: string }) {
  const app = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>): Promise<void> {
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
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>إنجاز</Text>
      {message ? <Text>{message}</Text> : null}
      <TextInput style={styles.input} accessibilityLabel="الإيميل أو الموبايل" autoCapitalize="none" keyboardType="email-address" value={identifier} onChangeText={setIdentifier} />
      <TextInput style={styles.input} accessibilityLabel="الباسورد" secureTextEntry value={password} onChangeText={setPassword} />
      <Pressable accessibilityRole="button" style={[styles.button, styles.primary]} disabled={busy} onPress={() => void run(() => app.login(identifier.trim(), password))}>
        <Text>دخول</Text>
      </Pressable>
      {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
      {app.canResume ? (
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => app.resume()}>
          <Text>كمّل من غير مزامنة</Text>
        </Pressable>
      ) : null}
      {app.db ? (
        <Pressable
          accessibilityRole="button"
          style={styles.button}
          disabled={busy}
          onPress={() => void run(async () => setNotice(`اتصدّر ملف فيه ${await app.exportPendingWork()} عملية`))}
        >
          <Text>تصدير ملف المزامنة</Text>
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" style={styles.button} disabled={busy} onPress={() => void run(() => app.wipe())}>
        <Text>مسح بيانات الجهاز</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10 },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#eee' },
  primary: { backgroundColor: '#f59e0b' },
});
