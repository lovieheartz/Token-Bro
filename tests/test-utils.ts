import * as anchor from "@coral-xyz/anchor";
import { Connection, PublicKey, Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import axios from "axios";

// Test configuration
export const TEST_CONFIG = {
  TRADING_BOT_URL: "http://localhost:3000",
  LOCAL_RPC_URL: "http://localhost:8899",
  TEST_TIMEOUT: 30000,
  AIRDROP_AMOUNT: 2 * LAMPORTS_PER_SOL,
};

// Common token addresses for testing
export const TOKEN_ADDRESSES = {
  SOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  RAY: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
};

// Test wallet management
export class TestWalletManager {
  private wallets: Map<string, Keypair> = new Map();
  private connection: Connection;

  constructor(connection: Connection) {
    this.connection = connection;
  }

  // Create a new test wallet
  async createWallet(name: string): Promise<Keypair> {
    const wallet = Keypair.generate();
    this.wallets.set(name, wallet);
    
    // Airdrop SOL to the wallet
    try {
      const airdropSignature = await this.connection.requestAirdrop(
        wallet.publicKey,
        TEST_CONFIG.AIRDROP_AMOUNT
      );
      await this.connection.confirmTransaction(airdropSignature);
      console.log(`Created test wallet '${name}': ${wallet.publicKey.toString()}`);
    } catch (error) {
      console.error(`Failed to airdrop to wallet '${name}':`, error);
    }

    return wallet;
  }

  // Get existing wallet
  getWallet(name: string): Keypair | undefined {
    return this.wallets.get(name);
  }

  // Get wallet balance
  async getBalance(name: string): Promise<number> {
    const wallet = this.wallets.get(name);
    if (!wallet) throw new Error(`Wallet '${name}' not found`);
    
    const balance = await this.connection.getBalance(wallet.publicKey);
    return balance / LAMPORTS_PER_SOL;
  }

  // List all wallets
  listWallets(): string[] {
    return Array.from(this.wallets.keys());
  }
}

// API testing helpers
export class APITestHelper {
  private baseURL: string;

  constructor(baseURL: string = TEST_CONFIG.TRADING_BOT_URL) {
    this.baseURL = baseURL;
  }

  // Test wallet info API
  async getWalletInfo(publicKey: string) {
    const response = await axios.post(`${this.baseURL}/api/wallet-info`, {
      publicKey
    }, {
      headers: { 'Content-Type': 'application/json' }
    });
    return response.data;
  }

  // Test price API
  async getPrice(inputToken: string, outputToken: string) {
    const response = await axios.get(`${this.baseURL}/api/price/${inputToken}/${outputToken}`);
    return response.data;
  }

  // Test subscription status
  async getSubscriptionStatus(publicKey: string) {
    const response = await axios.get(
      `${this.baseURL}/api/subscription/status?publicKey=${publicKey}`
    );
    return response.data;
  }

  // Test subscription creation
  async createSubscription(publicKey: string) {
    const response = await axios.post(`${this.baseURL}/api/subscription/subscribe`, {
      publicKey
    }, {
      headers: { 'Content-Type': 'application/json' }
    });
    return response.data;
  }

  // Test subscription confirmation (simulate payment confirmation)
  async confirmSubscription(publicKey: string, subscriptionId: number) {
    const response = await axios.post(`${this.baseURL}/api/subscription/confirm`, {
      publicKey,
      txId: 'test_transaction_' + Date.now(),
      subscriptionId
    }, {
      headers: { 'Content-Type': 'application/json' }
    });
    return response.data;
  }

  // Create active subscription for testing (bypasses payment)
  async createActiveSubscription(publicKey: string) {
    // First create pending subscription
    const subscriptionResponse = await this.createSubscription(publicKey);
    const subscriptionId = subscriptionResponse.subscription?.id;
    
    if (!subscriptionId) {
      throw new Error('Failed to get subscription ID from response');
    }
    
    // Directly activate subscription in database for testing
    // This bypasses blockchain verification which would fail with fake transaction IDs
    const activationResponse = await axios.post(`${this.baseURL}/api/subscription/test-activate`, {
      publicKey,
      subscriptionId
    }, {
      headers: { 'Content-Type': 'application/json' }
    });
    
    return activationResponse.data;
  }

  // Test order execution
  async executeOrder(orderData: any) {
    const response = await axios.post(`${this.baseURL}/api/execute-order`, orderData, {
      headers: { 'Content-Type': 'application/json' }
    });
    return response.data;
  }

  // Test submit signed transaction (deposit or retry)
  async submitTransaction(signedTransaction: string, transactionId: number) {
    const response = await axios.post(`${this.baseURL}/api/execute-order/submit`, {
      signedTransaction,
      transactionId
    }, {
      headers: { 'Content-Type': 'application/json' }
    });
    return response.data;
  }

  // Test analytics
  async getAnalytics(publicKey: string) {
    const response = await axios.get(
      `${this.baseURL}/api/analytics?publicKey=${publicKey}`
    );
    return response.data;
  }

  // Test transaction history
  async getHistory(publicKey: string, page: number = 1, limit: number = 10) {
    const response = await axios.get(
      `${this.baseURL}/api/history?publicKey=${publicKey}&page=${page}&limit=${limit}`
    );
    return response.data;
  }
}

// Solana test validator helpers
export class ValidatorTestHelper {
  private connection: Connection;

  constructor(connection: Connection) {
    this.connection = connection;
  }

  // Check if validator is running and healthy
  async checkHealth(): Promise<boolean> {
    try {
      await this.connection.getSlot();
      return true;
    } catch (error) {
      return false;
    }
  }

  // Get validator info
  async getValidatorInfo() {
    const version = await this.connection.getVersion();
    const slot = await this.connection.getSlot();
    const blockHeight = await this.connection.getBlockHeight();

    return {
      health: 'ok',
      version,
      slot,
      blockHeight,
      endpoint: this.connection.rpcEndpoint,
    };
  }

  // Wait for a certain number of slots
  async waitForSlots(slots: number): Promise<void> {
    const startSlot = await this.connection.getSlot();
    const targetSlot = startSlot + slots;

    while (true) {
      const currentSlot = await this.connection.getSlot();
      if (currentSlot >= targetSlot) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  // Get recent performance samples
  async getPerformance() {
    return await this.connection.getRecentPerformanceSamples(5);
  }
}

// Test assertion helpers
export class TestAssertions {
  // Assert successful API response
  static assertAPISuccess(response: any, expectedProperties: string[] = []) {
    if (response.status && response.status !== 200) {
      throw new Error(`API returned status ${response.status}: ${response.statusText}`);
    }

    for (const prop of expectedProperties) {
      if (!(prop in response)) {
        throw new Error(`Expected property '${prop}' not found in response`);
      }
    }
  }

  // Assert wallet has minimum balance
  static assertMinimumBalance(balance: number, minimum: number = 0.1) {
    if (balance < minimum) {
      throw new Error(`Wallet balance ${balance} SOL is below minimum ${minimum} SOL`);
    }
  }

  // Assert price is reasonable
  static assertReasonablePrice(price: number, token: string) {
    if (price <= 0) {
      throw new Error(`Invalid price ${price} for ${token}`);
    }

    // Basic sanity checks for common tokens
    if (token === 'SOL' && (price < 1 || price > 10000)) {
      console.warn(`SOL price ${price} seems unusual`);
    }
  }

  // Assert subscription is valid
  static assertValidSubscription(subscription: any) {
    const required = ['hasSubscription', 'status'];
    for (const prop of required) {
      if (!(prop in subscription)) {
        throw new Error(`Subscription missing required property: ${prop}`);
      }
    }
  }
}

// Environment setup helper
export async function setupTestEnvironment(): Promise<{
  connection: Connection;
  walletManager: TestWalletManager;
  apiHelper: APITestHelper;
  validatorHelper: ValidatorTestHelper;
}> {
  // Create connection to local validator
  const connection = new Connection(TEST_CONFIG.LOCAL_RPC_URL, 'confirmed');

  // Initialize helpers
  const walletManager = new TestWalletManager(connection);
  const apiHelper = new APITestHelper();
  const validatorHelper = new ValidatorTestHelper(connection);

  // Verify validator is running
  const isHealthy = await validatorHelper.checkHealth();
  if (!isHealthy) {
    throw new Error('Solana test validator is not running or not healthy. Please start it with: npm run anchor:localnet');
  }

  console.log('Test environment setup complete');
  return {
    connection,
    walletManager,
    apiHelper,
    validatorHelper,
  };
}

// Cleanup helper
export async function cleanupTestEnvironment(walletManager: TestWalletManager): Promise<void> {
  const wallets = walletManager.listWallets();
  console.log(`Cleaning up ${wallets.length} test wallets`);
  // Add any cleanup logic here if needed
}