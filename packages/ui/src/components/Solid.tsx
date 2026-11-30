import { View, type ViewProps } from 'react-native';
import { useTheme } from '../theme';

export interface SolidProps extends ViewProps {
  padded?: boolean;
}

/** Spec 9.1 layer 3: every number, table and form sits on an opaque surface; nothing shows through behind digits. */
export function Solid({ padded = true, style, children, ...rest }: SolidProps) {
  const { palette, d, lite } = useTheme();
  return (
    <View
      {...rest}
      style={[
        { backgroundColor: palette.solidBg, borderColor: palette.solidBorder, borderWidth: 1, borderRadius: d.radiusSolid, padding: padded ? d.cardPadding : 0 },
        !lite && palette.solidShadow ? { boxShadow: palette.solidShadow } : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}
