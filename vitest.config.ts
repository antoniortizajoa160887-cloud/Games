import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __BUILD_ID__: '"test"', __APP_VERSION__: '"0.0.0"', __BUILD_RUN__: '0' },
  test: { setupFiles: ['tests/setup.ts'], testTimeout: 60000 },
});
