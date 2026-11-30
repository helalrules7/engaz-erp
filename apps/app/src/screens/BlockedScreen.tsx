import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { errorText, useApp } from '../app-state';

/** Data that has to leave as a sync file before this installation may be wiped (C3, review I7, local-work rule). */
export function BlockedScreen({ message }: { message: string }) {
  const app = useApp();
  const [note, setNote] = useState<string | null>(null);

  async function run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (cause) {
      setNote(errorText(cause));
    }
  }

  return (
    <View style={styles.screen}>
      <Text>{message}</Text>
      <Pressable accessibilityRole="button" style={[styles.button, styles.primary]} onPress={() => void run(async () => setNote(`اتصدّر ملف فيه ${await app.exportPendingWork()} عملية`))}>
        <Text>تصدير ملف المزامنة</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.button} onPress={() => void run(() => app.wipe())}>
        <Text>مسح بيانات الجهاز</Text>
      </Pressable>
      {note ? <Text accessibilityLiveRegion="polite">{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#eee' },
  primary: { backgroundColor: '#f59e0b' },
});
