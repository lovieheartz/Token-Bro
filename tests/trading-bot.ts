import * as anchor from "@coral-xyz/anchor";
import { Connection, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { expect } from "chai";
import {
  setupTestEnvironment,
  cleanupTestEnvironment,
  TestWalletManager,
  APITestHelper,
  ValidatorTestHelper,
  TestAssertions,
  TEST_CONFIG
} from "./test-utils";

describe("Solana Trading Bot Integration Tests", () => {
  // Test environment setup
  let connection: Connection;
  let walletManager: TestWalletManager;
  let apiHelper: APITestHelper;
  let validatorHelper: ValidatorTestHelper;

  before(async function() {
    this.timeout(TEST_CONFIG.TEST_TIMEOUT);
    
    // Setup test environment
    const testEnv = await setupTestEnvironment();
    connection = testEnv.connection;
    walletManager = testEnv.walletManager;
    apiHelper = testEnv.apiHelper;
    validatorHelper = testEnv.validatorHelper;
    
    // Create test wallets
    await walletManager.createWallet('main');
    await walletManager.createWallet('secondary');
    
    console.log('Test environment initialized successfully');
  });

  after(async function() {
    this.timeout(TEST_CONFIG.TEST_TIMEOUT);
    await cleanupTestEnvironment(walletManager);
  });

  describe("Local Validator Health", () => {
    it("Should connect to local validator", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const isHealthy = await validatorHelper.checkHealth();
      expect(isHealthy).to.be.true;
      
      const info = await validatorHelper.getValidatorInfo();
      console.log('Validator Info:', info);
      
      expect(info.slot).to.be.greaterThan(0);
      expect(info.blockHeight).to.be.greaterThan(0);
    });

    it("Should have test wallets with sufficient SOL", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const mainBalance = await walletManager.getBalance('main');
      const secondaryBalance = await walletManager.getBalance('secondary');
      
      console.log(`Main wallet balance: ${mainBalance} SOL`);
      console.log(`Secondary wallet balance: ${secondaryBalance} SOL`);
      
      TestAssertions.assertMinimumBalance(mainBalance, 1.0);
      TestAssertions.assertMinimumBalance(secondaryBalance, 1.0);
    });
  });

  describe("Wallet Integration", () => {
    it("Should fetch wallet info via API", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const mainWallet = walletManager.getWallet('main');
      if (!mainWallet) throw new Error('Main wallet not found');
      
      try {
        const walletInfo = await apiHelper.getWalletInfo(mainWallet.publicKey.toString());
        
        expect(walletInfo).to.have.property('balance');
        expect(walletInfo).to.have.property('walletAddress');
        expect(walletInfo.walletAddress).to.equal(mainWallet.publicKey.toString());
        
        console.log('Wallet Info Response:', walletInfo);
      } catch (error: any) {
        console.error('Wallet info API error:', error.response?.data || error.message);
        throw error;
      }
    });
  });

  describe("Price Discovery", () => {
    it("Should fetch SOL/USDC price", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      try {
        const priceData = await apiHelper.getPrice('SOL', 'USDC');
        
        expect(priceData).to.have.property('price');
        expect(priceData.price).to.be.a('number');
        TestAssertions.assertReasonablePrice(priceData.price, 'SOL');
        
        console.log(`SOL/USDC Price: $${priceData.price}`);
      } catch (error: any) {
        console.error('Price API error:', error.response?.data || error.message);
        throw error;
      }
    });

    it("Should fetch USDC/SOL price", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      try {
        const priceData = await apiHelper.getPrice('USDC', 'SOL');
        
        expect(priceData).to.have.property('price');
        expect(priceData.price).to.be.a('number');
        expect(priceData.price).to.be.greaterThan(0);
        
        console.log(`USDC/SOL Price: ${priceData.price} SOL`);
      } catch (error: any) {
        console.error('Price API error:', error.response?.data || error.message);
        throw error;
      }
    });

    it("Should fetch RAY/SOL price", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      try {
        const priceData = await apiHelper.getPrice('RAY', 'SOL');
        
        expect(priceData).to.have.property('price');
        expect(priceData.price).to.be.a('number');
        expect(priceData.price).to.be.greaterThan(0);
        
        console.log(`RAY/SOL Price: ${priceData.price} SOL`);
      } catch (error: any) {
        console.error('Price API error:', error.response?.data || error.message);
        throw error;
      }
    });
  });

  describe("Subscription System", () => {
    it("Should check subscription status for new wallet", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const mainWallet = walletManager.getWallet('main');
      if (!mainWallet) throw new Error('Main wallet not found');
      
      try {
        const subscriptionStatus = await apiHelper.getSubscriptionStatus(
          mainWallet.publicKey.toString()
        );
        
        TestAssertions.assertValidSubscription(subscriptionStatus);
        expect(subscriptionStatus.hasSubscription).to.be.a('boolean');
        
        console.log('Subscription Status:', subscriptionStatus);
      } catch (error: any) {
        console.error('Subscription status API error:', error.response?.data || error.message);
        throw error;
      }
    });

    it("Should create subscription request", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const mainWallet = walletManager.getWallet('main');
      if (!mainWallet) throw new Error('Main wallet not found');
      
      try {
        const subscriptionRequest = await apiHelper.createSubscription(
          mainWallet.publicKey.toString()
        );
        
        expect(subscriptionRequest).to.have.property('success');
        expect(subscriptionRequest).to.have.property('subscription');
        expect(subscriptionRequest).to.have.property('transaction');
        expect(subscriptionRequest.success).to.be.a('boolean');
        expect(subscriptionRequest.subscription.amount).to.be.a('number');
        expect(subscriptionRequest.subscription.amount).to.be.greaterThan(0);
        
        console.log('Subscription Request:', subscriptionRequest);
      } catch (error: any) {
        console.error('Subscription API error:', error.response?.data || error.message);
        throw error;
      }
    });
  });

  describe("Trading API (Protected Routes)", () => {
    it("Should handle execute-order without subscription", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const mainWallet = walletManager.getWallet('main');
      if (!mainWallet) throw new Error('Main wallet not found');
      
      try {
        await apiHelper.executeOrder({
          publicKey: mainWallet.publicKey.toString(),
          inputToken: 'SOL',
          outputToken: 'USDC',
          amount: 0.01,
          orderType: 'instant'
        });
        
        // Should not reach here if subscription protection works
        throw new Error('Expected 403 error for unsubscribed user');
      } catch (error: any) {
        if (error.response?.status === 403) {
          console.log('Correctly blocked trade without subscription');
          expect(error.response.status).to.equal(403);
        } else {
          console.error('Execute order API error:', error.response?.data || error.message);
          throw error;
        }
      }
    });

    it("Should validate order parameters", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const mainWallet = walletManager.getWallet('main');
      if (!mainWallet) throw new Error('Main wallet not found');
      
      try {
        await apiHelper.executeOrder({
          publicKey: mainWallet.publicKey.toString(),
          inputToken: 'INVALID_TOKEN',
          outputToken: 'USDC',
          amount: 0.01,
          orderType: 'instant'
        });
        
        throw new Error('Expected validation error for invalid token');
      } catch (error: any) {
        // Should get either 403 (subscription) or 400 (validation) error
        expect([400, 403]).to.include(error.response?.status);
        console.log('Correctly validated order parameters');
      }
    });
  });

  describe("Subscribed User Trading", () => {
    it("Should allow subscribed users to execute trades", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const secondaryWallet = walletManager.getWallet('secondary');
      if (!secondaryWallet) throw new Error('Secondary wallet not found');
      
      try {
        // Create and activate subscription for secondary wallet
        await apiHelper.createActiveSubscription(secondaryWallet.publicKey.toString());
        
        // Verify subscription is now active
        const subscriptionStatus = await apiHelper.getSubscriptionStatus(
          secondaryWallet.publicKey.toString()
        );
        expect(subscriptionStatus.hasSubscription).to.be.true;
        expect(subscriptionStatus.status).to.equal('active');
        console.log('Active Subscription Status:', subscriptionStatus);
        
        // Attempt to execute trade - should succeed
        const tradeResult = await apiHelper.executeOrder({
          publicKey: secondaryWallet.publicKey.toString(),
          inputToken: 'SOL',
          outputToken: 'USDC',
          amount: 0.01,
          orderType: 'instant'
        });
        
        expect(tradeResult).to.have.property('success');
        expect(tradeResult.success).to.be.true;
        console.log('Successful Trade Result:', tradeResult);
        
      } catch (error: any) {
        console.error('Subscribed user trading error:', error.response?.data || error.message);
        throw error;
      }
    });

    it("Should show positive analytics for subscribed users", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const secondaryWallet = walletManager.getWallet('secondary');
      if (!secondaryWallet) throw new Error('Secondary wallet not found');
      
      try {
        // Add delay to ensure database consistency
        console.log('[DEBUG] Waiting 1 second before analytics check...');
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        const analytics = await apiHelper.getAnalytics(secondaryWallet.publicKey.toString());
        
        expect(analytics).to.be.an('object');
        expect(analytics).to.have.property('successRate');
        console.log('[DEBUG] Analytics result:', JSON.stringify(analytics, null, 2));
        
        // Should have at least one successful trade from previous test
        expect(analytics.successRate.success).to.be.greaterThan(0);
        expect(analytics.successRate.rate).to.be.greaterThan(0);
        
        console.log('Subscribed User Analytics:', analytics);
      } catch (error: any) {
        console.error('Subscribed user analytics error:', error.response?.data || error.message);
        throw error;
      }
    });

    it("Should handle subscription expiration", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const secondaryWallet = walletManager.getWallet('secondary');
      if (!secondaryWallet) throw new Error('Secondary wallet not found');
      
      try {
        // Check current subscription status
        const subscriptionStatus = await apiHelper.getSubscriptionStatus(
          secondaryWallet.publicKey.toString()
        );
        
        expect(subscriptionStatus.hasSubscription).to.be.true;
        expect(subscriptionStatus.status).to.equal('active');
        console.log('[DEBUG] Subscription status response:', JSON.stringify(subscriptionStatus, null, 2));
        expect(subscriptionStatus.subscription).to.have.property('expiresAt');
        
        console.log('Subscription expires at:', subscriptionStatus.subscription.expiresAt);
        
        // Verify expiration date is in the future (not expired)
        const expiresAt = new Date(subscriptionStatus.subscription.expiresAt);
        const now = new Date();
        expect(expiresAt.getTime()).to.be.greaterThan(now.getTime());
        
      } catch (error: any) {
        console.error('Subscription expiration test error:', error.response?.data || error.message);
        throw error;
      }
    });
  });

  describe("Analytics API", () => {
    it("Should fetch analytics data", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const mainWallet = walletManager.getWallet('main');
      if (!mainWallet) throw new Error('Main wallet not found');
      
      try {
        const analytics = await apiHelper.getAnalytics(mainWallet.publicKey.toString());
        
        expect(analytics).to.be.an('object');
        console.log('Analytics Response:', analytics);
      } catch (error: any) {
        console.error('Analytics API error:', error.response?.data || error.message);
        throw error;
      }
    });
  });

  describe("Transaction History", () => {
    it("Should fetch transaction history", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const mainWallet = walletManager.getWallet('main');
      if (!mainWallet) throw new Error('Main wallet not found');
      
      try {
        const history = await apiHelper.getHistory(
          mainWallet.publicKey.toString(),
          1,
          10
        );
        
        expect(history).to.have.property('data');
        expect(history).to.have.property('total');
        expect(history.data).to.be.an('array');
        expect(history.total).to.be.a('number');
        
        console.log(`History Response: ${history.data.length} transactions`);
      } catch (error: any) {
        console.error('History API error:', error.response?.data || error.message);
        throw error;
      }
    });

    it("Should handle pagination correctly", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const mainWallet = walletManager.getWallet('main');
      if (!mainWallet) throw new Error('Main wallet not found');
      
      try {
        const page1 = await apiHelper.getHistory(mainWallet.publicKey.toString(), 1, 5);
        const page2 = await apiHelper.getHistory(mainWallet.publicKey.toString(), 2, 5);
        
        expect(page1.data).to.be.an('array');
        expect(page2.data).to.be.an('array');
        expect(page1.data.length).to.be.at.most(5);
        expect(page2.data.length).to.be.at.most(5);
        
        console.log(`Page 1: ${page1.data.length} transactions`);
        console.log(`Page 2: ${page2.data.length} transactions`);
      } catch (error: any) {
        console.error('History pagination API error:', error.response?.data || error.message);
        throw error;
      }
    });
  });

  describe("Performance Tests", () => {
    it("Should handle multiple concurrent price requests", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const pairs = [
        ['SOL', 'USDC'],
        ['USDC', 'SOL'],
        ['SOL', 'USDT'],
        ['RAY', 'SOL']
      ];
      
      try {
        const promises = pairs.map(([input, output]) => 
          apiHelper.getPrice(input, output)
        );
        
        const results = await Promise.all(promises);
        
        expect(results).to.have.length(pairs.length);
        results.forEach((result, index) => {
          expect(result).to.have.property('price');
          expect(result.price).to.be.a('number');
          expect(result.price).to.be.greaterThan(0);
          console.log(`${pairs[index][0]}/${pairs[index][1]}: ${result.price}`);
        });
        
      } catch (error: any) {
        console.error('Concurrent price requests error:', error.response?.data || error.message);
        throw error;
      }
    });

    it("Should respond to API calls within reasonable time", async function() {
      this.timeout(TEST_CONFIG.TEST_TIMEOUT);
      
      const mainWallet = walletManager.getWallet('main');
      if (!mainWallet) throw new Error('Main wallet not found');
      
      const startTime = Date.now();
      
      try {
        await apiHelper.getWalletInfo(mainWallet.publicKey.toString());
        const endTime = Date.now();
        const responseTime = endTime - startTime;
        
        console.log(`Wallet info API response time: ${responseTime}ms`);
        expect(responseTime).to.be.lessThan(5000); // Should respond within 5 seconds
        
      } catch (error: any) {
        console.error('Performance test error:', error.response?.data || error.message);
        throw error;
      }
    });
  });
});