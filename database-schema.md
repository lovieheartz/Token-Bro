# Database Schema Documentation

## Tables

### users
Stores user information
```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  public_key VARCHAR(50) UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

### subscriptions
Manages user subscriptions
```sql
CREATE TABLE subscriptions (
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
```

### orders
Tracks trading orders
```sql
CREATE TABLE orders (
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
```

### twap_bots
Manages TWAP trading bots
```sql
CREATE TABLE twap_bots (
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
```

## Indexes

```sql
-- Users indexes
CREATE INDEX idx_users_public_key ON users(public_key);

-- Subscriptions indexes
CREATE INDEX idx_subscriptions_user_id ON subscriptions(user_id);
CREATE INDEX idx_subscriptions_public_key ON subscriptions(public_key);
CREATE INDEX idx_subscriptions_status ON subscriptions(status);
CREATE INDEX idx_subscriptions_expires_at ON subscriptions(expires_at);

-- Orders indexes
CREATE INDEX idx_orders_timestamp ON orders(timestamp);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_tokens ON orders(input_token, output_token);
CREATE INDEX idx_orders_public_key ON orders(public_key);
CREATE INDEX idx_orders_execution_state ON orders(execution_state);

-- TWAP bots indexes
CREATE INDEX idx_twap_bots_public_key ON twap_bots(public_key);
CREATE INDEX idx_twap_bots_status ON twap_bots(status);
```

## Migration Script
Use `scripts/setup-database-v2.js` for initial setup and migrations:
```bash
node scripts/setup-database-v2.js
```

## Troubleshooting
1. Make sure PostgreSQL is running
2. Verify DATABASE_URL in .env file
3. Ensure database user has proper permissions
4. Check PostgreSQL version compatibility (requires 10+)