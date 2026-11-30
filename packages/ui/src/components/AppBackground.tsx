import { useRef, type ComponentRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { useWebStyle } from '../web-style';

/**
 * The page behind everything: the scheme's background with the two amber glows of the approved screens. The web draws
 * them as CSS radial gradients; native draws two soft circles (no blur, decision D4); lite mode draws neither.
 */
export function AppBackground({ children }: { children: ReactNode }) {
  const { palette, lite, isWeb } = useTheme();
  const ref = useRef<ComponentRef<typeof View>>(null);
  useWebStyle(ref, { 'background-image': lite ? null : palette.backgroundImage });
  return (
    <View ref={ref} style={{ flex: 1, backgroundColor: palette.background, overflow: 'hidden' }}>
      {!isWeb && !lite ? (
        <>
          <View style={{ position: 'absolute', width: 300, height: 300, borderRadius: 150, top: -90, end: 40, backgroundColor: palette.orbPrimary, pointerEvents: 'none' }} />
          <View style={{ position: 'absolute', width: 260, height: 260, borderRadius: 130, bottom: -70, start: -40, backgroundColor: palette.orbSecondary, pointerEvents: 'none' }} />
        </>
      ) : null}
      {children}
    </View>
  );
}
