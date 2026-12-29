import { defineConfig } from 'vitest/config';

// Tests never use DATABASE_URL, so they can't touch a development database
const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://postgres:postgres@localhost:5432/chat_api_test?schema=public';

export default defineConfig({
  test: {
    globalSetup: './tests/globalSetup.ts',
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      JWT_SECRET: 'test-secret',
      BREVO_API_KEY: '',
      RATE_LIMIT_MAX: '10000',
    },
  },
});
