import { useRef, type ComponentRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { nativeGradient } from '../gradient';
import { useTheme } from '../theme';
import { chipGradients, chipShadow, type ChipColor } from '../tokens';
import { useWebStyle } from '../web-style';

/** The colored icon square of a KPI card or a task tile. The icon inherits nothing: pass it with chipGradients[color].text. */
export function IconChip({ color, size = 36, children }: { color: ChipColor; size?: number; children: ReactNode }) {
  const { lite } = useTheme();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const chip = chipGradients[color];
  useWebStyle(ref, { 'background-image': lite ? null : chip.gradient });
  return (
    <View
      ref={ref}
      style={[
        { width: size, height: size, borderRadius: Math.round(size / 3), alignItems: 'center', justifyContent: 'center', backgroundColor: chip.fallback },
        nativeGradient(lite ? null : chip.gradient),
        lite ? null : { boxShadow: chipShadow },
      ]}
    >
      {children}
    </View>
  );
}
