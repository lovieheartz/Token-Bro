import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config();

async function main() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL is not set. Aborting.');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: dbUrl, ssl: false });
  try {
    console.log('[BACKFILL] Connecting to database...');
    const client = await pool.connect();
    try {
      console.log('[BACKFILL] Starting transaction');
      await client.query('BEGIN');

      const sql = `
        UPDATE twap_bots b
        SET total_quantity = o.amount,
            updated_at = NOW()
        FROM orders o
        WHERE (b.parameters->>'orderId')::int = o.id
          AND (b.total_quantity = 0 OR b.total_quantity IS NULL);
      `;

      const res = await client.query(sql);
      console.log(`[BACKFILL] Rows updated: ${res.rowCount}`);

      await client.query('COMMIT');
      console.log('[BACKFILL] Completed successfully');
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[BACKFILL] Failed, rolled back:', err);
      process.exit(1);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main();


