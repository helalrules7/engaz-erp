import { roleApprovalLimitsSchema, type ApprovingRole } from '@engaz/domain';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, errorText, useApp } from '../app-state';

const FIELDS: readonly { role: ApprovingRole; label: string }[] = [
  { role: 'accountant', label: 'حد اعتماد المحاسب' },
  { role: 'treasurer', label: 'حد اعتماد أمين الخزنة' },
  { role: 'storekeeper', label: 'حد اعتماد أمين المخزن' },
  { role: 'engineer', label: 'حد اعتماد مهندس الموقع' },
];

/** A10: the owner's mandatory first-run screen. No skip: every approving role needs a limit (0 sends every approval to the owner). */
export function ApprovalLimitsScreen() {
  const app = useApp();
  const [values, setValues] = useState<Record<ApprovingRole, string>>({ accountant: '', treasurer: '', storekeeper: '', engineer: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(): Promise<void> {
    setError(null);
    const parsed = roleApprovalLimitsSchema.safeParse(values);
    if (!parsed.success) {
      setError('اكتب حد لكل دور: صفر أو رقم موجب، وبحد أقصى رقمين بعد العلامة');
      return;
    }
    if (!app.tokens) {
      setError('مفيش اتصال بالسيرفر. الحدود محتاجة نت عشان تتحفظ');
      return;
    }
    setBusy(true);
    try {
      await api.setApprovalLimits(await app.tokens.getAccessToken(), parsed.data);
      app.approvalLimitsSaved();
    } catch (cause) {
      setError(`ماتحفظتش: ${errorText(cause)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>حدود الاعتماد</Text>
      {app.syncBlock ? (
        <Pressable accessibilityRole="button" onPress={() => app.reauthenticate()}>
          <Text>دخول بالباسورد</Text>
        </Pressable>
      ) : null}
      <Text>قبل أي حاجة: حدد أقصى مبلغ يعتمده كل دور. صاحب الشركة من غير حد، والمراجع مابيعتمدش. صفر يعني كل الاعتمادات تروح لصاحب الشركة.</Text>
      {FIELDS.map((field) => (
        <TextInput
          key={field.role}
          style={styles.input}
          accessibilityLabel={field.label}
          placeholder={field.label}
          keyboardType="decimal-pad"
          value={values[field.role]}
          onChangeText={(text) => setValues((current) => ({ ...current, [field.role]: text }))}
        />
      ))}
      <Pressable accessibilityRole="button" style={styles.button} disabled={busy} onPress={() => void save()}>
        <Text>حفظ الحدود</Text>
      </Pressable>
      {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10 },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#f59e0b' },
});
