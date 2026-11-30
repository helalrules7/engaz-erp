import { numFont } from '../fonts';
import { numText } from '../num-text';
import { useTheme } from '../theme';
import { textSpec } from '../tokens';
import { AppText, type AppTextProps } from './AppText';

export interface NumProps extends AppTextProps {
  children: string | number;
}

/**
 * Every number (spec 9.2): Saira with tabular digits, so columns line up. numText gives a whole count its thousands
 * comma and wraps the text in the Unicode isolates U+2066..U+2069, which keep it left-to-right inside Arabic text on
 * every platform.
 */
export function Num({ children, variant = 'body', weight, style, ...rest }: NumProps) {
  const theme = useTheme();
  const spec = textSpec(variant, theme.density);
  return (
    <AppText {...rest} variant={variant} weight={weight} style={[numFont(weight ?? spec.weight, theme.isWeb), { fontVariant: ['tabular-nums'], writingDirection: 'ltr' }, style]}>
      {numText(children)}
    </AppText>
  );
}
