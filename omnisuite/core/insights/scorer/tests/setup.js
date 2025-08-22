// Test setup file
const { Pool } = require('pg');

// Mock environment variables for tests
process.env.NODE_ENV = 'test';
process.env.PGHOST = 'localhost';
process.env.PGPORT = '5432';
process.env.PGDATABASE = 'omnisuite_test';
process.env.PGUSER = 'omnisuite_test';
process.env.PGPASSWORD = 'test_password';
process.env.NATS_URL = 'nats://localhost:4222';

// Global test setup
beforeAll(async () => {
  // Setup test database connection
  const pool = new Pool({
    host: process.env.PGHOST,
    port: process.env.PGPORT,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
  });

  // Store pool in global for tests
  global.testPool = pool;

  // Create test tables
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_hourly_activity (
      user_id VARCHAR(255) NOT NULL,
      tenant_id VARCHAR(255) NOT NULL,
      hour TIMESTAMP NOT NULL,
      is_active BOOLEAN NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, tenant_id, hour)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS insights_summary (
      user_id VARCHAR(255) NOT NULL,
      tenant_id VARCHAR(255) NOT NULL,
      week DATE NOT NULL,
      risk_level VARCHAR(20) NOT NULL,
      score INTEGER NOT NULL,
      triggers JSONB,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, week)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS vacation_records (
      user_id VARCHAR(255) NOT NULL,
      tenant_id VARCHAR(255) NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      vacation_type VARCHAR(50) NOT NULL,
      status VARCHAR(20) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id VARCHAR(255) PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL,
      tenant_id VARCHAR(255) NOT NULL
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS wellness_checks (
      id SERIAL PRIMARY KEY,
      user_id VARCHAR(255) NOT NULL,
      tenant_id VARCHAR(255) NOT NULL,
      message TEXT NOT NULL,
      priority VARCHAR(20) NOT NULL,
      triggered_by VARCHAR(255) NOT NULL,
      status VARCHAR(20) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
});

// Global test cleanup
afterAll(async () => {
  if (global.testPool) {
    await global.testPool.end();
  }
});

// Clean up test data before each test
beforeEach(async () => {
  if (global.testPool) {
    await global.testPool.query('TRUNCATE user_hourly_activity CASCADE');
    await global.testPool.query('TRUNCATE insights_summary CASCADE');
    await global.testPool.query('TRUNCATE vacation_records CASCADE');
    await global.testPool.query('TRUNCATE users CASCADE');
    await global.testPool.query('TRUNCATE wellness_checks CASCADE');
  }
});