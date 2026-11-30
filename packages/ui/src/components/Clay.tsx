import { useRef, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { nativeGradient } from '../gradient';
import { useTheme } from '../theme';
import { useWebStyle } from '../web-style';
import { AppText } from './AppText';

export interface ClayProps {
  label: string;
  onPress?: () => void;
  variant?: 'default' | 'primary' | 'danger';
  size?: 'md' | 'sm';
  icon?: ReactNode;
  /** A toggle or tab that is on: drawn like the primary button (the Design-System "عمالة" chip). */
  selected?: boolean;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Spec 9.1 layer 2: buttons, choices and tabs, raised and pressed in when touched; 44 px tall on touch screens. */
export function Clay({ label, onPress, variant = 'default', size = 'md', icon, selected, disabled = false, busy = false, accessibilityLabel, testID, style }: ClayProps) {
  const { palette, d, lite } = useTheme();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const primary = variant === 'primary' || selected === true;
  const danger = variant === 'danger' && !primary;
  const gradient = lite || danger ? null : primary ? palette.primaryGradient : palette.clayGradient;
  useWebStyle(ref, { 'background-image': gradient });
  const background = primary ? palette.primaryBg : danger ? palette.status.danger.bg : palette.clayBg;
  const color = primary ? palette.primaryText : danger ? palette.status.danger.fg : palette.clayText;
  return (
    <Pressable
      ref={ref}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || busy, ...(selected === undefined ? {} : { selected }) }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: size === 'sm' ? d.controlHeightSm : d.controlHeight,
          paddingHorizontal: size === 'sm' ? 10 : 14,
          borderRadius: size === 'sm' ? 10 : d.radiusClay,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 7,
          backgroundColor: pressed && !primary ? palette.clayPressedBg : background,
          opacity: disabled ? 0.5 : 1,
        },
        nativeGradient(pressed ? null : gradient),
        lite ? null : { boxShadow: pressed ? palette.clayPressedShadow : primary ? palette.primaryShadow : palette.clayShadow },
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={color} /> : icon}
      <AppText variant={size === 'sm' ? 'small' : 'body'} weight={primary ? 600 : 500} numberOfLines={1} style={{ color }}>
        {label}
      </AppText>
    </Pressable>
  );
}
