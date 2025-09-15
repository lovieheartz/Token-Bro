#!/usr/bin/env node
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const { Pool } = require('pg');
require('dotenv').config();

async function setupDatabase() {
  console.log('🚀 Setting up TokenBro Database with latest schema...\n');

  if (!process.env.DATABASE_URL) {
    console.error('❌ DATABASE_URL environment variable is required!');
    console.log('Please add DATABASE_URL to your .env file:');
    console.log('DATABASE_URL=postgresql://username:password@localhost:5432/solana_trading_bot\n');
    process.exit(1);
  }

  const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: {
          rejectUnauthorized: false
      }
  });

  try {
    // Test connection
    console.log('🔗 Testing database connection...');
    await pool.query('SELECT NOW()');
    console.log('✅ Database connection successful!\n');

    // Create users table
    console.log('👥 Creating users table...');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        public_key VARCHAR(50) UNIQUE NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log('✅ Users table created successfully!');

    // Create subscriptions table
    console.log('💰 Creating subscriptions table...');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS subscriptions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        public_key VARCHAR(50) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'inactive',
        expires_at TIMESTAMPTZ,
        payment_tx_id VARCHAR(100),
        payment_amount DECIMAL(20, 8) DEFAULT 0.01,
        payment_token VARCHAR(10) DEFAULT 'SOL',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log('✅ Subscriptions table created successfully!');

    // Create orders table with latest schema
    console.log('📋 Creating orders table with latest schema...');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        timestamp TIMESTAMPTZ DEFAULT NOW(),
        order_type VARCHAR(20) NOT NULL,
        input_token VARCHAR(50) NOT NULL,
        output_token VARCHAR(50) NOT NULL,
        amount DECIMAL(20, 8) NOT NULL,
        executed_amount DECIMAL(20, 8) DEFAULT 0,
        price DECIMAL(20, 8) DEFAULT 0,
        tx_id VARCHAR(100),
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        details TEXT,
        public_key VARCHAR(50),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        token_name VARCHAR(20) DEFAULT '',
        remaining_amount DECIMAL(20, 8) NOT NULL DEFAULT 0,
        paused_at TIMESTAMPTZ,
        execution_state VARCHAR(20) NOT NULL DEFAULT 'ready'
          CHECK (execution_state IN ('ready', 'executing', 'paused', 'stopped'))
      );
    `);
    console.log('✅ Orders table created successfully!');

    // Create twap_bots table
    console.log('🤖 Creating twap_bots table...');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS twap_bots (
        id SERIAL PRIMARY KEY,
        public_key VARCHAR(50) NOT NULL,
        token_pair VARCHAR(50) NOT NULL,
        total_quantity DECIMAL(20,8) NOT NULL,
        executed_quantity DECIMAL(20,8) DEFAULT 0,
        status VARCHAR(20) DEFAULT 'idle',
        parameters JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log('✅ TWAP bots table created successfully!');

    // Add any missing columns to orders table
    console.log('🛠️  Checking for missing columns in orders table...');
    await pool.query(`
      DO $$
      BEGIN
        -- Add token_name if missing
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name='orders' AND column_name='token_name'
        ) THEN
          ALTER TABLE orders ADD COLUMN token_name VARCHAR(20) DEFAULT '';
          RAISE NOTICE 'Added token_name column to orders table';
        END IF;
        
        -- Add remaining_amount if missing
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name='orders' AND column_name='remaining_amount'
        ) THEN
          ALTER TABLE orders ADD COLUMN remaining_amount DECIMAL(20,8) NOT NULL DEFAULT 0;
          RAISE NOTICE 'Added remaining_amount column to orders table';
        END IF;
        
        -- Add paused_at if missing
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name='orders' AND column_name='paused_at'
        ) THEN
          ALTER TABLE orders ADD COLUMN paused_at TIMESTAMPTZ;
          RAISE NOTICE 'Added paused_at column to orders table';
        END IF;
        
        -- Add execution_state if missing
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name='orders' AND column_name='execution_state'
        ) THEN
          ALTER TABLE orders 
            ADD COLUMN execution_state VARCHAR(20) NOT NULL DEFAULT 'ready'
            CHECK (execution_state IN ('ready', 'executing', 'paused', 'stopped'));
          RAISE NOTICE 'Added execution_state column to orders table';
        END IF;
        
        -- Update input/output token lengths if needed
        IF EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name='orders' 
            AND column_name='input_token' 
            AND character_maximum_length < 50
        ) THEN
          ALTER TABLE orders ALTER COLUMN input_token TYPE VARCHAR(50);
          RAISE NOTICE 'Updated input_token to VARCHAR(50)';
        END IF;
        
        IF EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name='orders' 
            AND column_name='output_token' 
            AND character_maximum_length < 50
        ) THEN
          ALTER TABLE orders ALTER COLUMN output_token TYPE VARCHAR(50);
          RAISE NOTICE 'Updated output_token to VARCHAR(50)';
        END IF;
      END $$;
    `);
    console.log('✅ Orders table migrations applied!');

    // Create indexes
    console.log('📊 Creating database indexes...');
    await pool.query(`
      -- Users indexes
      CREATE INDEX IF NOT EXISTS idx_users_public_key ON users(public_key);
      
      -- Subscriptions indexes
      CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions(user_id);
      CREATE INDEX IF NOT EXISTS idx_subscriptions_public_key ON subscriptions(public_key);
      CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);
      CREATE INDEX IF NOT EXISTS idx_subscriptions_expires_at ON subscriptions(expires_at);
      
      -- Orders indexes
      CREATE INDEX IF NOT EXISTS idx_orders_timestamp ON orders(timestamp);
      CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
      CREATE INDEX IF NOT EXISTS idx_orders_tokens ON orders(input_token, output_token);
      CREATE INDEX IF NOT EXISTS idx_orders_public_key ON orders(public_key);
      CREATE INDEX IF NOT EXISTS idx_orders_execution_state ON orders(execution_state);
      
      -- TWAP bots indexes
      CREATE INDEX IF NOT EXISTS idx_twap_bots_public_key ON twap_bots(public_key);
      CREATE INDEX IF NOT EXISTS idx_twap_bots_status ON twap_bots(status);
    `);
    console.log('✅ Database indexes created successfully!');

    console.log('\n🎉 Database setup complete!');
    console.log('🔧 Next Steps:');
    console.log('   1. Run: node scripts/setup-database-v2.js');
    console.log('   2. Start your application: npm run dev');
    
  } catch (error) {
    console.error('❌ Database setup failed:', error.message);
    console.log('\nTroubleshooting:');
    console.log('1. Make sure PostgreSQL is running');
    console.log('2. Verify your DATABASE_URL in .env file');
    console.log('3. Ensure the database exists and user has proper permissions');
    process.exit(1);
  } finally {
    await pool.end();
  }
}

setupDatabase();
