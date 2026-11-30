import { Platform, type ViewStyle } from 'react-native';

/**
 * A CSS linear-gradient on native (React Native's new-architecture experimental_backgroundImage). Web uses useWebStyle
 * for background-image instead. Always put a flat backgroundColor next to it: an engine without gradients shows that.
 */
export function nativeGradient(css: string | null): ViewStyle {
  if (css === null || Platform.OS === 'web') return {};
  return { experimental_backgroundImage: css } as unknown as ViewStyle;
}
