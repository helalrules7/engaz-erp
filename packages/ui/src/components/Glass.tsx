import { useRef, type ComponentRef } from 'react';
import { View, type ViewProps } from 'react-native';
import { useTheme } from '../theme';
import { useWebStyle } from '../web-style';

export interface GlassProps extends ViewProps {
  padded?: boolean;
  radius?: number;
}

/**
 * Spec 9.1 layer 1, the frame: sidebar, top bar, number cards. The web blurs what is behind it; native is translucent
 * without blur; lite mode is solid (decision D4).
 */
export function Glass({ padded = true, radius, style, children, ...rest }: GlassProps) {
  const { palette, d, lite } = useTheme();
  const ref = useRef<ComponentRef<typeof View>>(null);
  useWebStyle(ref, { 'backdrop-filter': lite ? null : d.blur, '-webkit-backdrop-filter': lite ? null : d.blur });
  return (
    <View
      ref={ref}
      {...rest}
      style={[
        {
          backgroundColor: lite ? palette.solidBg : palette.glassBg,
          borderColor: lite ? palette.solidBorder : palette.glassBorder,
          borderWidth: 1,
          borderRadius: radius ?? d.radiusGlass,
          padding: padded ? d.cardPadding : 0,
        },
        lite ? null : { boxShadow: palette.glassShadow },
        style,
      ]}
    >
      {children}
    </View>
  );
}
