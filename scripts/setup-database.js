#!/usr/bin/env node

const { Pool } = require('pg');
require('dotenv').config();

async function setupDatabase() {
  console.log('🚀 Setting up TokenBro Database with SOL Subscription System...\n');

  if (!process.env.DATABASE_URL) {
    console.error('❌ DATABASE_URL environment variable is required!');
    console.log('Please add DATABASE_URL to your .env file:');
    console.log('DATABASE_URL=postgresql://username:password@localhost:5432/solana_trading_bot\n');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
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

    // Create orders table
    console.log('📋 Creating orders table...');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        timestamp TIMESTAMPTZ DEFAULT NOW(),
        order_type VARCHAR(20) NOT NULL,
        input_token VARCHAR(10) NOT NULL,
        output_token VARCHAR(10) NOT NULL,
        amount DECIMAL(20, 8) NOT NULL,
        executed_amount DECIMAL(20, 8) DEFAULT 0,
        price DECIMAL(20, 8) DEFAULT 0,
        tx_id VARCHAR(100),
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        execution_state VARCHAR(20) NOT NULL DEFAULT 'ready',
        details TEXT,
        public_key VARCHAR(50),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        CHECK (execution_state IN ('ready', 'executing', 'paused', 'stopped'))
      );
    `);
    console.log('✅ Orders table created successfully!');

    // Create indexes
    console.log('📊 Creating database indexes...');
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_users_public_key ON users(public_key);
      CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions(user_id);
      CREATE INDEX IF NOT EXISTS idx_subscriptions_public_key ON subscriptions(public_key);
      CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);
      CREATE INDEX IF NOT EXISTS idx_subscriptions_expires_at ON subscriptions(expires_at);
      CREATE INDEX IF NOT EXISTS idx_orders_timestamp ON orders(timestamp);
      CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
      CREATE INDEX IF NOT EXISTS idx_orders_tokens ON orders(input_token, output_token);
      CREATE INDEX IF NOT EXISTS idx_orders_public_key ON orders(public_key);
    `);
    console.log('✅ Database indexes created successfully!');

    // Verify setup
    const usersResult = await pool.query('SELECT COUNT(*) FROM users');
    const subscriptionsResult = await pool.query('SELECT COUNT(*) FROM subscriptions');
    const ordersResult = await pool.query('SELECT COUNT(*) FROM orders');
    
    console.log(`\n📈 Database setup complete!`);
    console.log(`   Users: ${usersResult.rows[0].count}`);
    console.log(`   Subscriptions: ${subscriptionsResult.rows[0].count}`);
    console.log(`   Orders: ${ordersResult.rows[0].count}`);
    
    console.log('\n🎉 Your TokenBro database with SOL subscription system is ready!');
    console.log('💡 Subscription Features:');
    console.log('   • SOL-based payments (0.01 SOL/month)');
    console.log('   • Phantom wallet integration');
    console.log('   • Automatic payment verification');
    console.log('   • Trading access control');
    console.log('   • Real-time subscription status');
    
    console.log('\n🔧 Next Steps:');
    console.log('   1. Set NEXT_PUBLIC_PLATFORM_WALLET in your .env file');
    console.log('   2. Run: npm run dev');
    console.log('   3. Connect your Phantom wallet');
    console.log('   4. Subscribe to start trading!');
    
    console.log(`\nServer ready at http://localhost:3000`);

  } catch (error) {
    console.error('❌ Database setup failed:', error.message);
    console.log('\nTroubleshooting:');
    console.log('1. Make sure PostgreSQL is running');
    console.log('2. Verify your DATABASE_URL in .env file');
    console.log('3. Ensure the database exists and user has proper permissions');
    console.log('4. Check that the database supports the required PostgreSQL features');
    process.exit(1);
  } finally {
    await pool.end();
  }
}

setupDatabase();