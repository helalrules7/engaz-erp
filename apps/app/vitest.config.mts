import { defineConfig } from 'vitest/config';

/** Pure modules only (no react-native import): language, theme rules, navigation, the sync lamp, commands, prune rules. */
export default defineConfig({ test: { include: ['src/**/*.test.ts'], environment: 'node' } });
