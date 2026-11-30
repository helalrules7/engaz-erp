import { useEffect, type RefObject } from 'react';
import { Platform } from 'react-native';

/**
 * Sets CSS properties React Native Web has no style prop for (backdrop-filter, background-image) straight on the DOM
 * node of a View. Native does nothing. React DOM leaves properties it does not manage alone, so they survive re-renders.
 * null removes the property (lite mode).
 */
export function useWebStyle(ref: RefObject<unknown>, properties: Readonly<Record<string, string | null>>): void {
  const key = JSON.stringify(properties);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = ref.current as { style?: CSSStyleDeclaration } | null;
    if (!node?.style) return;
    for (const [name, value] of Object.entries(JSON.parse(key) as Record<string, string | null>)) {
      if (value === null) node.style.removeProperty(name);
      else node.style.setProperty(name, value);
    }
  }, [ref, key]);
}
