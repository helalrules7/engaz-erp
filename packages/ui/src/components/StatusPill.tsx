import { View } from 'react-native';
import { useTheme } from '../theme';
import type { StatusTone } from '../tokens';
import { AppText } from './AppText';

export interface StatusPillProps {
  tone: StatusTone;
  label: string;
  /** The glowing dot of the sync lamp. */
  dot?: boolean;
  accessibilityLabel?: string;
}

export function StatusPill({ tone, label, dot = false, accessibilityLabel }: StatusPillProps) {
  const { palette } = useTheme();
  const colors = palette.status[tone];
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? label}
      style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.bg }}
    >
      {dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.fg, boxShadow: `0 0 8px ${colors.fg}` }} /> : null}
      <AppText variant="small" style={{ color: colors.fg }}>
        {label}
      </AppText>
    </View>
  );
}
