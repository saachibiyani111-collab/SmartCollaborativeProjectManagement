import { defineConfig } from 'vitest/config';

/**
 * Tests never touch the development database: they use DB_NAME + "_test" (override with TEST_DB_NAME).
 * Integration tests share that one database, so test files run one after another.
 * DB_HOST / DB_USER / DB_PASSWORD still come from the project .env file.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 120000,
    env: {
      NODE_ENV: 'test',
      DB_NAME: process.env.TEST_DB_NAME ?? 'smart_project_management_test',
      APP_URL: 'http://localhost:5173',
      API_URL: 'http://localhost:5000',
      CORS_ORIGINS: 'http://localhost:5173',
      APP_TIMEZONE: 'UTC',
      COOKIE_SECURE: 'false',
      COOKIE_SAMESITE: 'lax',
      RATE_LIMIT_DISABLED: 'true',
      MONITOR_INTERVAL_SECONDS: '0',
      UPLOAD_DIR: 'backend/.test-uploads',
      MAX_UPLOAD_MB: '1',
      TOKEN_ENCRYPTION_KEY: '6f1d2c3b4a5968778695a4b3c2d1e0f00112233445566778899aabbccddeeff0',
      SMTP_HOST: '',
      // The GitHub tests run against a local mock of the GitHub API on this port.
      GITHUB_CLIENT_ID: 'test-client-id',
      GITHUB_CLIENT_SECRET: 'test-client-secret',
      GITHUB_WEB_URL: 'http://127.0.0.1:45731',
      GITHUB_API_URL: 'http://127.0.0.1:45731/api',
    },
  },
});
