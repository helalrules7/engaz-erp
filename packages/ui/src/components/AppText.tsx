import { Text, type TextProps } from 'react-native';
import { textFont } from '../fonts';
import { useTheme } from '../theme';
import { textSpec, type FontWeight, type TextVariant } from '../tokens';
import { toneColor, type TextTone } from '../tone';

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
  weight?: FontWeight;
  center?: boolean;
}

/** Every word on screen: Changa, the theme color and the type scale of the approved screens. Aligns with the text direction. */
export function AppText({ variant = 'body', tone = 'default', weight, center = false, style, ...rest }: AppTextProps) {
  const theme = useTheme();
  const spec = textSpec(variant, theme.density);
  return (
    <Text
      {...rest}
      style={[
        { color: toneColor(theme.palette, tone), fontSize: spec.size, lineHeight: Math.round(spec.size * spec.lineHeight), textAlign: center ? 'center' : 'auto' },
        textFont(weight ?? spec.weight, theme.isWeb),
        style,
      ]}
    />
  );
}
