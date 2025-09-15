import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config();

async function migrate() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL environment variable is not set');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: false
  });

  try {
    await pool.query(`
      DROP TABLE IF EXISTS twap_bots;
      CREATE TABLE twap_bots (
        id SERIAL PRIMARY KEY,
        public_key VARCHAR(50) NOT NULL,
        token_pair VARCHAR(50) NOT NULL, -- Solana addresses are up to 44 characters
        total_quantity DECIMAL(20,8) NOT NULL,
        executed_quantity DECIMAL(20,8) DEFAULT 0,
        status VARCHAR(20) DEFAULT 'idle',
        parameters JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log('Created twap_bots table');
    
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_twap_bots_public_key ON twap_bots(public_key);
      CREATE INDEX IF NOT EXISTS idx_twap_bots_status ON twap_bots(status);
    `);
    console.log('Created indexes on twap_bots(public_key) and twap_bots(status)');
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

migrate();