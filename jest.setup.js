// Runs before every test file: gives the app a valid, isolated configuration.
process.env.NODE_ENV = "test";
process.env.STORAGE_PROVIDER ??= "memory";
process.env.SERVER_PORT ??= "3000";
process.env.API_BASE_URL ??= "http://localhost:3000";
process.env.JWT_ACCESS_SECRET ??= "test-secret-test-secret-test-secret-123456";
process.env.JWT_ACCESS_TTL_MINUTES ??= "15";
process.env.REFRESH_TOKEN_TTL_DAYS ??= "30";
process.env.BCRYPT_ROUNDS ??= "4"; // fast hashing in tests
process.env.MAX_FAILED_LOGINS ??= "5";
process.env.LOCKOUT_MINUTES ??= "15";
process.env.PASSWORD_RESET_TTL_MINUTES ??= "30";
process.env.ALLOW_PUBLIC_REGISTRATION ??= "true";
process.env.DEFAULT_COUNTRY_CODE ??= "250";
process.env.WEB_APP_URL ??= "http://localhost:5173";
process.env.TRUST_PROXY ??= "0";
// Integration tests need a real Postgres: set TEST_DATABASE_URL to enable them.
process.env.DATABASE_URL =
    process.env.TEST_DATABASE_URL ?? "postgresql://test:test@localhost:5432/parkflow_test";
