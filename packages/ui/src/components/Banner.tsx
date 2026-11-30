import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Row } from './Layout';

export interface BannerProps {
  tone?: 'info' | 'warn' | 'danger';
  message: string;
  /** Action buttons, in a row under the message. */
  children?: ReactNode;
}

/** A notice that stays on the page (the review rows of the accountant home use the same colors). */
export function Banner({ tone = 'warn', message, children }: BannerProps) {
  const { palette } = useTheme();
  const colors =
    tone === 'danger'
      ? { bg: palette.status.danger.bg, border: palette.status.danger.fg, text: palette.status.danger.fg }
      : tone === 'info'
        ? { bg: palette.status.upload.bg, border: palette.status.upload.bg, text: palette.text }
        : { bg: palette.reviewBg, border: palette.reviewBorder, text: palette.reviewText };
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg }}>
      <AppText style={{ color: colors.text }}>{message}</AppText>
      {children ? (
        <Row gap={8} wrap>
          {children}
        </Row>
      ) : null}
    </View>
  );
}
