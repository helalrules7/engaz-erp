import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { textFont } from '../fonts';
import { useTheme } from '../theme';
import { textSpec } from '../tokens';
import { AppText } from './AppText';

/**
 * testID (from TextInputProps) lands on the input itself. Maestro taps inputs by that id: the visible label above has
 * the same text as the input's accessibility label, and a tap on the text would hit the label first (review I5).
 */
export interface FieldProps extends TextInputProps {
  /** Shown above the input and used as its accessibility label (the Playwright checks find inputs by it, exact). */
  label: string;
  /** Numbers, e-mail, PIN: typed left to right inside an Arabic screen. */
  ltr?: boolean;
  error?: string | null;
}

export function Field({ label, ltr = false, error, style, onFocus, onBlur, ...rest }: FieldProps) {
  const theme = useTheme();
  const { palette } = theme;
  const [focused, setFocused] = useState(false);
  const spec = textSpec('body', theme.density);
  return (
    <View style={{ gap: 4 }}>
      <AppText variant="small" tone="muted">
        {label}
      </AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.muted}
        {...rest}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          {
            minHeight: theme.d.controlHeight + 6,
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 9,
            color: palette.text,
            fontSize: spec.size + 1,
            backgroundColor: focused ? palette.fieldFocusBg : palette.fieldBg,
          },
          theme.lite ? null : { boxShadow: focused ? palette.fieldFocusRing : palette.fieldShadow },
          textFont(400, theme.isWeb),
          ltr ? { writingDirection: 'ltr' } : null,
          style,
        ]}
      />
      {error ? (
        <AppText variant="small" tone="neg" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}
