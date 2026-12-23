import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3100',
    viewport: { width: 1440, height: 1000 },
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
        '--enable-webgl',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    // Keep test credentials and moderation actions isolated from a running hall.
    // Exercise the built client without Vite hot reload interrupting active calls.
    command: 'npm run build && node server/index.js',
    env: {
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: '3100',
      APP_ORIGIN: 'http://127.0.0.1:3100',
      ADMIN_PIN_A_NEW_DAY: '012345',
      MODERATOR_PIN: '081724',
    },
    url: 'http://127.0.0.1:3100/api/health',
  },
});
