import { defineConfig } from 'vitest/config';

/** Pure modules only (tokens, color, fonts, tone); components are checked by the typecheck and the app's E2E runs. */
export default defineConfig({ test: { include: ['src/**/*.test.ts'] } });
