import { View, type ViewProps, type ViewStyle } from 'react-native';

export interface RowProps extends ViewProps {
  gap?: number;
  wrap?: boolean;
  align?: ViewStyle['alignItems'];
  justify?: ViewStyle['justifyContent'];
}

/** A row that flips with the text direction (start = right in Arabic). */
export function Row({ gap = 8, wrap = false, align = 'center', justify, style, ...rest }: RowProps) {
  return <View {...rest} style={[{ flexDirection: 'row', gap, flexWrap: wrap ? 'wrap' : 'nowrap', alignItems: align, justifyContent: justify }, style]} />;
}

export function Column({ gap = 12, style, ...rest }: ViewProps & { gap?: number }) {
  return <View {...rest} style={[{ gap }, style]} />;
}
