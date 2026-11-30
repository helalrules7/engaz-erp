import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { errorText, useApp } from '../app-state';

/**
 * The local data could not be opened or read (for example a backup restored without its key). No automatic wipe:
 * the only way on is the guarded wipe, which counts what it can and warns before anything is lost.
 */
export function ErrorScreen({ message }: { message: string }) {
  const app = useApp();
  const [note, setNote] = useState<string | null>(null);

  async function wipe(): Promise<void> {
    try {
      await app.wipe();
    } catch (cause) {
      setNote(errorText(cause));
    }
  }

  return (
    <View style={styles.screen}>
      <Text>{message}</Text>
      <Text>البيانات اللي على الجهاز ده مش بتتفتح. لو مسحتها، الجهاز يبدأ من الأول بتسجيل دخول جديد.</Text>
      <Pressable accessibilityRole="button" style={styles.button} onPress={() => void wipe()}>
        <Text>مسح بيانات الجهاز</Text>
      </Pressable>
      {note ? <Text accessibilityLiveRegion="polite">{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#eee' },
});
