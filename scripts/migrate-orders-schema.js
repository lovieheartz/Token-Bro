const { Pool } = require('pg');
require('dotenv').config();

async function migrate() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: false,
  });

  try {
    console.log('Starting migration: orders schema update');

    // Increase column lengths
    await pool.query(`
      ALTER TABLE orders
      ALTER COLUMN input_token TYPE VARCHAR(50),
      ALTER COLUMN output_token TYPE VARCHAR(50);
    `);
    console.log('Altered input_token and output_token to VARCHAR(50)');

    // Add token_name column if not exists
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name='orders' AND column_name='token_name'
        ) THEN
          ALTER TABLE orders
          ADD COLUMN token_name VARCHAR(20) DEFAULT '';
          RAISE NOTICE 'Added token_name column';
        END IF;
      END
      $$;
    `);

   // Add remaining_amount column if not exists
   await pool.query(`
     DO $$
     BEGIN
       IF NOT EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_name='orders' AND column_name='remaining_amount'
       ) THEN
         ALTER TABLE orders
         ADD COLUMN remaining_amount DECIMAL(20, 8) NOT NULL DEFAULT 0;
         RAISE NOTICE 'Added remaining_amount column';
       END IF;
     END
     $$;
   `);

   // Add paused_at column if not exists
   await pool.query(`
     DO $$
     BEGIN
       IF NOT EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_name='orders' AND column_name='paused_at'
       ) THEN
         ALTER TABLE orders
         ADD COLUMN paused_at TIMESTAMPTZ;
         RAISE NOTICE 'Added paused_at column';
       END IF;
     END
     $$;
   `);
    // Add execution_state column if not exists
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name='orders' AND column_name='execution_state'
        ) THEN
          ALTER TABLE orders
          ADD COLUMN execution_state VARCHAR(20) NOT NULL DEFAULT 'ready'
          CHECK (execution_state IN ('ready', 'executing', 'paused', 'stopped'));
          RAISE NOTICE 'Added execution_state column';
        END IF;
      END
      $$;
    `);

    console.log('Migration completed successfully');
  } catch (err) {
    console.error('Migration failed:', err);
  } finally {
    await pool.end();
    process.exit(0);
  }
}

migrate();