import { useRef, type ComponentRef } from 'react';
import { View } from 'react-native';
import { nativeGradient } from '../gradient';
import { useTheme } from '../theme';
import { useWebStyle } from '../web-style';
import { Num } from './Num';

/** The red count on a menu item or a tab. */
export function Badge({ count }: { count: number }) {
  const { palette, lite } = useTheme();
  const ref = useRef<ComponentRef<typeof View>>(null);
  useWebStyle(ref, { 'background-image': lite ? null : palette.badgeGradient });
  return (
    <View
      ref={ref}
      style={[
        { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.badgeBg },
        nativeGradient(lite ? null : palette.badgeGradient),
      ]}
    >
      <Num variant="micro" weight={600} style={{ color: palette.badgeText }}>
        {count}
      </Num>
    </View>
  );
}
