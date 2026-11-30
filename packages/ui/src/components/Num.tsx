import { formatCount } from '@engaz/i18n';
import { numFont } from '../fonts';
import { useTheme } from '../theme';
import { textSpec } from '../tokens';
import { AppText, type AppTextProps } from './AppText';

export interface NumProps extends AppTextProps {
  children: string | number;
}

/**
 * Every number (spec 9.2): Saira with tabular digits, so columns line up. A whole count gets the thousands comma
 * (1,234 projects, audit rows; review m11). The Unicode isolates U+2066..U+2069 keep it left-to-right inside Arabic
 * text on every platform, so "−48,600" never turns into "48,600−".
 */
export function Num({ children, variant = 'body', weight, style, ...rest }: NumProps) {
  const theme = useTheme();
  const spec = textSpec(variant, theme.density);
  const text = typeof children === 'number' && Number.isInteger(children) && children >= 0 ? formatCount(children) : String(children);
  return (
    <AppText {...rest} variant={variant} weight={weight} style={[numFont(weight ?? spec.weight, theme.isWeb), { fontVariant: ['tabular-nums'], writingDirection: 'ltr' }, style]}>
      {`⁦${text}⁩`}
    </AppText>
  );
}
