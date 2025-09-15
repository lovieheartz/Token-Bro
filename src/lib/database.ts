import { Pool } from 'pg';

// Database connection pool
let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    console.log(`[DATABASE] Attempting connection to: ${process.env.DATABASE_URL}`);

    // Set NODE_TLS_REJECT_UNAUTHORIZED for AWS RDS SSL connections
    if (process.env.DATABASE_URL?.includes('amazonaws.com')) {
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
    }

    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes('sslmode=require') ? true : false,
      max: 10, // Reduced pool size for better resource management
      min: 2, // Minimum connections to keep alive
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000, // Reduced timeout for faster feedback
      // acquireTimeoutMillis removed as it's not a valid PoolConfig property
      statement_timeout: 5000, // Query timeout
    });

    // Handle pool errors
    pool.on('error', (err) => {
      console.error('Unexpected error on idle client', err);
      process.exit(-1);
    });
  }
  
  return pool;
}

// Initialize database tables
export async function initializeDatabase() {
  const pool = getPool();
  
  try {
    // Create users table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        public_key VARCHAR(50) UNIQUE NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Create subscriptions table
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

    // Create orders table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        timestamp TIMESTAMPTZ DEFAULT NOW(),
        order_type VARCHAR(20) NOT NULL,
        input_token VARCHAR(50) NOT NULL,
        output_token VARCHAR(50) NOT NULL,
        token_name VARCHAR(20) DEFAULT '',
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
        CHECK (execution_state IN ('ready', 'executing', 'paused', 'stopped', 'completed'))
      );
    `);

    // Ensure execution_state check constraint allows 'completed' on existing DBs
    try {
      const constraintCheck = await pool.query(`
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_name = 'orders' AND constraint_name = 'orders_execution_state_check'
      `);

      if (constraintCheck.rows.length === 0) {
        await pool.query(`
          ALTER TABLE orders ADD CONSTRAINT orders_execution_state_check
          CHECK (execution_state IN ('ready', 'executing', 'paused', 'stopped', 'completed'));
        `);
      }
    } catch (e) {
      console.error('[DATABASE] Error ensuring execution_state constraint:', e);
    }

    // Create indexes for better performance
    // Ensure new columns 'remaining_amount' and 'refund_tx_id' exist on orders table
    try {
      await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS remaining_amount DECIMAL(20, 8) DEFAULT 0;`);
      await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_tx_id VARCHAR(100);`);
    } catch (e) {
      console.error('[DATABASE] Error adding new columns to orders table:', e);
    }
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

    console.log('[DATABASE] Tables initialized successfully');
  } catch (error) {
    console.error('[DATABASE] Error initializing database:', error);
    throw error;
  }
}

// Database interfaces
export interface UserRecord {
  id?: number;
  public_key: string;
  created_at?: string;
  updated_at?: string;
}

export interface SubscriptionRecord {
  id?: number;
  user_id?: number;
  public_key: string;
  status: 'active' | 'inactive' | 'expired' | 'pending';
  expires_at?: string;
  payment_tx_id?: string;
  payment_amount?: number;
  payment_token?: string;
  created_at?: string;
  updated_at?: string;
}

export interface TwapBotRecord {
  id?: number;
  public_key: string;
  token_pair: string; // Solana addresses are up to 44 characters, so we use VARCHAR(50)
  total_quantity: number;
  executed_quantity: number;
  status: string;
  parameters: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface OrderRecord {
  id?: number;
  timestamp?: string;
  // Execution control fields
  execution_state: 'ready' | 'executing' | 'paused' | 'stopped' | 'completed';
  remaining_amount: number;
  paused_at?: string;
  refund_tx_id?: string; // Transaction ID for refunds
  order_type: string;
  input_token: string;
  output_token: string;
  token_name?: string;
  amount: number;
  executed_amount?: number;
  price?: number;
  tx_id?: string;
  status?: string;
  details?: string;
  public_key?: string;
  created_at?: string;
  updated_at?: string;
}

export interface OrderFilters {
  inputToken?: string;
  outputToken?: string;
  status?: string;
  publicKey?: string;
  page?: number;
  limit?: number;
}

// User Database operations
export class UserDB {
  private pool: Pool;

  constructor() {
    this.pool = getPool();
  }

  // Create or get user by public key
  async createOrGetUser(publicKey: string): Promise<UserRecord> {
    try {
      // Try to get existing user first
      const existingUser = await this.pool.query(
        'SELECT * FROM users WHERE public_key = $1',
        [publicKey]
      );

      if (existingUser.rows.length > 0) {
        return existingUser.rows[0];
      }

      // Create new user if doesn't exist
      const result = await this.pool.query(
        'INSERT INTO users (public_key) VALUES ($1) RETURNING *',
        [publicKey]
      );

      return result.rows[0];
    } catch (error) {
      console.error('[DATABASE] Error creating/getting user:', error);
      throw error;
    }
  }

  // Get user by public key
  async getUserByPublicKey(publicKey: string): Promise<UserRecord | null> {
    try {
      const result = await this.pool.query(
        'SELECT * FROM users WHERE public_key = $1',
        [publicKey]
      );

      return result.rows[0] || null;
    } catch (error) {
      console.error('[DATABASE] Error getting user:', error);
      throw error;
    }
  }
}

// Subscription Database operations
export class SubscriptionDB {
  private pool: Pool;

  constructor() {
    this.pool = getPool();
  }

  // Create new subscription
  async createSubscription(subscription: SubscriptionRecord): Promise<SubscriptionRecord> {
    const query = `
      INSERT INTO subscriptions (
        user_id, public_key, status, expires_at, payment_tx_id, 
        payment_amount, payment_token
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *;
    `;
    
    const values = [
      subscription.user_id,
      subscription.public_key,
      subscription.status,
      subscription.expires_at,
      subscription.payment_tx_id,
      subscription.payment_amount || 0.01,
      subscription.payment_token || 'SOL'
    ];

    try {
      const result = await this.pool.query(query, values);
      return result.rows[0];
    } catch (error) {
      console.error('[DATABASE] Error creating subscription:', error);
      throw error;
    }
  }

  // Update subscription
  async updateSubscription(id: number, updates: Partial<SubscriptionRecord>): Promise<SubscriptionRecord> {
    const setClause = Object.keys(updates)
      .map((key, index) => `${key} = $${index + 2}`)
      .join(', ');
    
    const query = `
      UPDATE subscriptions 
      SET ${setClause}, updated_at = NOW()
      WHERE id = $1
      RETURNING *;
    `;
    
    const values = [id, ...Object.values(updates)];

    try {
      const result = await this.pool.query(query, values);
      return result.rows[0];
    } catch (error) {
      console.error('[DATABASE] Error updating subscription:', error);
      throw error;
    }
  }

  // Get subscription by public key (optimized with index usage)
  async getSubscriptionByPublicKey(publicKey: string): Promise<SubscriptionRecord | null> {
    try {
      const result = await this.pool.query(
        `SELECT * FROM subscriptions
         WHERE public_key = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [publicKey]
      );

      return result.rows[0] || null;
    } catch (error) {
      console.error('[DATABASE] Error getting subscription:', error);
      throw error;
    }
  }

  // Check if user has active subscription
  async hasActiveSubscription(publicKey: string): Promise<boolean> {
    try {
      const result = await this.pool.query(`
        SELECT COUNT(*) FROM subscriptions 
        WHERE public_key = $1 
        AND status = 'active' 
        AND (expires_at IS NULL OR expires_at > NOW())
      `, [publicKey]);

      return parseInt(result.rows[0].count) > 0;
    } catch (error) {
      console.error('[DATABASE] Error checking active subscription:', error);
      throw error;
    }
  }

  // Get subscription with user details
  async getSubscriptionWithUser(publicKey: string): Promise<SubscriptionRecord & { user: UserRecord } | null> {
    try {
      const result = await this.pool.query(`
        SELECT 
          s.*,
          u.id as user_id,
          u.public_key as user_public_key,
          u.created_at as user_created_at
        FROM subscriptions s
        JOIN users u ON s.user_id = u.id
        WHERE s.public_key = $1
        ORDER BY s.created_at DESC
        LIMIT 1
      `, [publicKey]);

      if (result.rows.length === 0) {
        return null;
      }

      const row = result.rows[0];
      return {
        ...row,
        user: {
          id: row.user_id,
          public_key: row.user_public_key,
          created_at: row.user_created_at
        }
      };
    } catch (error) {
      console.error('[DATABASE] Error getting subscription with user:', error);
      throw error;
    }
  }

  // Expire old subscriptions (utility function)
  async expireOldSubscriptions(): Promise<number> {
    try {
      const result = await this.pool.query(`
        UPDATE subscriptions 
        SET status = 'expired', updated_at = NOW()
        WHERE status = 'active' 
        AND expires_at IS NOT NULL 
        AND expires_at < NOW()
        RETURNING id
      `);

      return result.rows.length;
    } catch (error) {
      console.error('[DATABASE] Error expiring old subscriptions:', error);
      throw error;
    }
  }
}

// Order Database operations (existing)
export class OrderDB {
  private pool: Pool;

  constructor() {
    this.pool = getPool();
  }

  // Get order by ID
  async getOrderById(id: number): Promise<OrderRecord | null> {
    const result = await this.pool.query(
      'SELECT * FROM orders WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  // Get user deposits for auto-funding
  async getUserDeposits(publicKey: string): Promise<OrderRecord[]> {
    try {
      const result = await this.pool.query(
        'SELECT * FROM orders WHERE public_key = $1 ORDER BY created_at DESC',
        [publicKey]
      );
      return result.rows;
    } catch (error) {
      console.error('[DATABASE] Error getting user deposits:', error);
      return [];
    }
  }

  // Create new order record
  async createOrder(order: OrderRecord): Promise<OrderRecord> {
    const query = `
      INSERT INTO orders (
        order_type, input_token, output_token, amount, executed_amount,
        price, tx_id, status, details, public_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *;
    `;
    
    const values = [
      order.order_type,
      order.input_token,
      order.output_token,
      order.amount,
      order.executed_amount || 0,
      order.price || 0,
      order.tx_id || null,
      order.status || 'pending',
      order.details || '',
      order.public_key || null
    ];

    try {
      const result = await this.pool.query(query, values);
      return result.rows[0];
    } catch (error) {
      console.error('[DATABASE] Error creating order:', error);
      throw error;
    }
  }

  // Update existing order
  async updateOrder(id: number, updates: Partial<OrderRecord>): Promise<OrderRecord> {
    const setClause = Object.keys(updates)
      .map((key, index) => `${key} = $${index + 2}`)
      .join(', ');
    
    const query = `
      UPDATE orders 
      SET ${setClause}, updated_at = NOW()
      WHERE id = $1
      RETURNING *;
    `;
    
    const values = [id, ...Object.values(updates)];

    try {
      const result = await this.pool.query(query, values);
      return result.rows[0];
    } catch (error) {
      console.error('[DATABASE] Error updating order:', error);
      throw error;
    }
  }

  // Get orders with filtering and pagination
  async getOrders(filters: OrderFilters = {}): Promise<{ data: OrderRecord[]; total: number }> {
    const {
      inputToken,
      outputToken,
      status,
      publicKey,
      page = 1,
      limit = 10
    } = filters;

    const whereConditions: string[] = [];
    const values: (string | number)[] = [];
    let paramCount = 0;

    if (inputToken) {
      whereConditions.push(`input_token = $${++paramCount}`);
      values.push(inputToken);
    }
    if (outputToken) {
      whereConditions.push(`output_token = $${++paramCount}`);
      values.push(outputToken);
    }
    if (status) {
      whereConditions.push(`status = $${++paramCount}`);
      values.push(status);
    }
    if (publicKey) {
      whereConditions.push(`public_key = $${++paramCount}`);
      values.push(publicKey);
    }

    const whereClause = whereConditions.length > 0 
      ? `WHERE ${whereConditions.join(' AND ')}`
      : '';

    // Get total count
    const countQuery = `SELECT COUNT(*) FROM orders ${whereClause}`;
    const countResult = await this.pool.query(countQuery, values);
    const total = parseInt(countResult.rows[0].count);

    // Get paginated data
    const offset = (page - 1) * limit;
    const dataQuery = `
      SELECT * FROM orders 
      ${whereClause}
      ORDER BY timestamp DESC 
      LIMIT $${++paramCount} OFFSET $${++paramCount}
    `;
    values.push(limit, offset);

    try {
      const dataResult = await this.pool.query(dataQuery, values);
      return {
        data: dataResult.rows,
        total
      };
    } catch (error) {
      console.error('[DATABASE] Error getting orders:', error);
      throw error;
    }
  }

  // Get analytics data
  async getAnalytics(): Promise<{
    successRate: {
      success: number;
      failed: number;
      pending: number;
      rate: number;
    };
    volume: {
      labels: string[];
      data: number[];
    };
    tokenDistribution: {
      labels: string[];
      data: number[];
    };
  }> {
    try {
      // Success rate
      const successRateQuery = `
        SELECT 
          status,
          COUNT(*) as count
        FROM orders 
        GROUP BY status;
      `;
      const successRateResult = await this.pool.query(successRateQuery);
      
      // Volume by token pair
      const volumeQuery = `
        SELECT
          CONCAT(input_token, '/', output_token) as pair,
          SUM(amount) as total_amount
        FROM orders
        WHERE status IN ('success', 'pending')
        GROUP BY input_token, output_token
        ORDER BY total_amount DESC;
      `;
      const volumeResult = await this.pool.query(volumeQuery);

      // Token distribution
      const tokenDistQuery = `
        SELECT token, COUNT(*) as count FROM (
          SELECT input_token as token FROM orders
          UNION ALL
          SELECT output_token as token FROM orders
        ) t
        GROUP BY token
        ORDER BY count DESC;
      `;
      const tokenDistResult = await this.pool.query(tokenDistQuery);

      // Format response
      const statusCounts = successRateResult.rows.reduce((acc: Record<string, number>, row) => {
        acc[row.status] = parseInt(row.count);
        return acc;
      }, {} as Record<string, number>);

      const successCount = (statusCounts.success || 0) + (statusCounts.pending || 0);
      const failedCount = statusCounts.failed || 0;
      const pendingCount = statusCounts.pending || 0;
      const totalCount = successCount + failedCount;

      return {
        successRate: {
          success: successCount,
          failed: failedCount,
          pending: pendingCount,
          rate: totalCount > 0 ? (successCount / totalCount) * 100 : 0
        },
        volume: {
          labels: volumeResult.rows.map(row => row.pair),
          data: volumeResult.rows.map(row => parseFloat(row.total_amount))
        },
        tokenDistribution: {
          labels: tokenDistResult.rows.map(row => row.token),
          data: tokenDistResult.rows.map(row => parseInt(row.count))
        }
      };
    } catch (error) {
      console.error('[DATABASE] Error getting analytics:', error);
      throw error;
    }
  }

  // Close database connection
  async close(): Promise<void> {
    await this.pool.end();
  }
}

// TWAP Bot Database operations
export class TwapBotDB {
  private pool: Pool;

  constructor() {
    this.pool = getPool();
  }

  // Create new TWAP bot
  async createBot(publicKey: string, tokenPair: string, totalQuantity: number, parameters: Record<string, unknown>): Promise<TwapBotRecord> {
    const query = `
      INSERT INTO twap_bots (public_key, token_pair, total_quantity, parameters, status)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *;
    `;
    
    const values = [publicKey, tokenPair, totalQuantity, parameters, 'idle'];

    try {
      const result = await this.pool.query(query, values);
      return result.rows[0];
    } catch (error) {
      console.error('[DATABASE] Error creating TWAP bot:', error);
      throw error;
    }
  }

  // Get bot by ID
  async getBotById(id: number): Promise<TwapBotRecord | null> {
    try {
      const result = await this.pool.query(
        'SELECT * FROM twap_bots WHERE id = $1',
        [id]
      );
      return result.rows[0] || null;
    } catch (error) {
      console.error('[DATABASE] Error getting TWAP bot:', error);
      throw error;
    }
  }

  // Update bot's executed quantity
  async updateExecutedQuantity(id: number, executedQuantity: number): Promise<TwapBotRecord> {
    try {
      const result = await this.pool.query(
        `UPDATE twap_bots
         SET executed_quantity = executed_quantity + $1,
             updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [executedQuantity, id]
      );
      const updated = result.rows[0];
      
      // Emit event for real-time UI updates
      const { twapEvents } = await import("@/lib/twap.server");
      twapEvents.emit("executed", { type: "executed", botId: updated.id, executed_quantity: updated.executed_quantity });
      
      return updated;
    } catch (error) {
      console.error('[DATABASE] Error updating TWAP bot quantity:', error);
      throw error;
    }
  }

  // Update bot status
  async updateBotStatus(id: number, status: string): Promise<TwapBotRecord> {
    try {
      const result = await this.pool.query(
        `UPDATE twap_bots
         SET status = $1,
             updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [status, id]
      );
      const updated = result.rows[0];
      console.log(`[DATABASE] Updated bot ${id} status to ${status}`);
      
      // Emit event for real-time UI updates
      const { twapEvents } = await import("@/lib/twap.server");
      twapEvents.emit("status", { type: "status", botId: updated.id, status: updated.status });
      
      return updated;
    } catch (error) {
      console.error('[DATABASE] Error updating TWAP bot status:', error);
      throw error;
    }
  }
  // List all TWAP bots
  async listBots(): Promise<TwapBotRecord[]> {
    try {
      const result = await this.pool.query('SELECT * FROM twap_bots');
      return result.rows;
    } catch (error) {
      console.error('[DATABASE] Error listing TWAP bots:', error);
      throw error;
    }
  }
}

// Singleton instances
let userDB: UserDB | null = null;
let subscriptionDB: SubscriptionDB | null = null;
let orderDB: OrderDB | null = null;
let twapBotDB: TwapBotDB | null = null;

export function getUserDB(): UserDB {
  if (!userDB) {
    userDB = new UserDB();
  }
  return userDB;
}

export function getSubscriptionDB(): SubscriptionDB {
  if (!subscriptionDB) {
    subscriptionDB = new SubscriptionDB();
  }
  return subscriptionDB;
}

export function getOrderDB(): OrderDB {
  if (!orderDB) {
    orderDB = new OrderDB();
  }
  return orderDB;
}

export function getTwapBotDB(): TwapBotDB {
  if (!twapBotDB) {
    twapBotDB = new TwapBotDB();
  }
  return twapBotDB;
}