import { Alert, Platform } from 'react-native';
import { t } from './i18n/runtime';

/**
 * A yes/no question before anything that cannot be undone. Native: the cancel button says "رجوع", so it never reads
 * like a confirm button labelled "إلغاء ..." next to it. Web: the browser's confirm().
 */
export function ask(title: string, message: string, confirmLabel: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: t('common.back'), style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
