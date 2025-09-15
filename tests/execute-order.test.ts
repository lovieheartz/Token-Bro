import { expect } from "chai";
import { Connection, Transaction, SystemProgram, SystemInstruction } from "@solana/web3.js";
import {
  setupTestEnvironment,
  cleanupTestEnvironment,
  TestWalletManager,
  APITestHelper,
  ValidatorTestHelper,
  TEST_CONFIG
} from "./test-utils";

describe("Deposit-first Order Flow", () => {
  let connection: Connection;
  let walletManager: TestWalletManager;
  let apiHelper: APITestHelper;
  let validatorHelper: ValidatorTestHelper;

  before(async function() {
    this.timeout(TEST_CONFIG.TEST_TIMEOUT);
    const env = await setupTestEnvironment();
    connection = env.connection;
    walletManager = env.walletManager;
    apiHelper = env.apiHelper;
    validatorHelper = env.validatorHelper;
    // Fund and subscribe main wallet
    await walletManager.createWallet("main");
    await apiHelper.createActiveSubscription(walletManager.getWallet("main")!.publicKey.toString());
  });

  after(async function() {
    this.timeout(TEST_CONFIG.TEST_TIMEOUT);
    await cleanupTestEnvironment(walletManager);
  });

  it("should generate a deposit transaction for instant order", async function() {
    this.timeout(TEST_CONFIG.TEST_TIMEOUT);
    const mainWallet = walletManager.getWallet("main");
    const result = await apiHelper.executeOrder({
      publicKey: mainWallet!.publicKey.toString(),
      inputToken: "SOL",
      outputToken: "USDC",
      amount: 0.5,
      orderType: "instant"
    });
    expect(result).to.have.property("success", true);
    expect(result).to.have.property("transaction").that.is.a("string");
    expect(result).to.have.property("transactionId").that.is.a("number");
  });

  it("should submit the deposit transaction and mark as deposited", async function() {
    this.timeout(TEST_CONFIG.TEST_TIMEOUT);
    const mainWallet = walletManager.getWallet("main");
    // First, generate deposit transaction
    const deposit = await apiHelper.executeOrder({
      publicKey: mainWallet!.publicKey.toString(),
      inputToken: "SOL",
      outputToken: "USDC",
      amount: 0.5,
      orderType: "instant"
    });
  
    // Submit signed deposit transaction (simulate signature step)
    const submitRes = await apiHelper.submitTransaction(deposit.transaction, deposit.transactionId);
    expect(submitRes).to.have.property("success", true);
    expect(submitRes).to.have.property("txSignature").that.is.a("string");
    expect(submitRes).to.have.property("tradeResults").that.is.an("array");
    expect(submitRes.tradeResults.length).to.be.greaterThan(0);
    expect(submitRes.tradeResults[0]).to.have.property("txSignature").that.is.a("string");
expect(submitRes.tradeResults[0]).to.have.property("price").that.is.a("number");
    expect(submitRes.tradeResults[0]).to.have.property("executedAmount").that.is.a("number");
    expect(submitRes.tradeResults[0].price).to.be.greaterThan(0);
    expect(submitRes.tradeResults[0].executedAmount).to.be.greaterThan(0);
    expect(submitRes).to.have.property("executionSuccess", true);
    expect(submitRes).to.have.property("tradeResults").that.is.an("array");
    expect(submitRes.tradeResults.length).to.be.greaterThan(0);
    expect(submitRes.tradeResults[0]).to.have.property("txSignature").that.is.a("string");
  });

  it("should transfer exactly 0.002 SOL without rent-exempt lamports", async function() {
    this.timeout(TEST_CONFIG.TEST_TIMEOUT);
    const mainWallet = walletManager.getWallet("main");
    const result = await apiHelper.executeOrder({
      publicKey: mainWallet!.publicKey.toString(),
      inputToken: "SOL",
      outputToken: "",
      amount: 0.002,
      orderType: "instant",
      tradingSource: "pumpfun",
      pumpUrl: "https://pumpportal.fun/coin/SomeTokenAddress",
      denominatedInSol: true
    });
    
    expect(result).to.have.property("success", true);
    expect(result).to.have.property("transaction").that.is.a("string");
    
    // Deserialize transaction to verify instructions
    const tx = Transaction.from(Buffer.from(result.transaction, 'base64'));
    const transferInstructions = tx.instructions.filter(ix =>
      ix.programId.equals(SystemProgram.programId)
    );
    
    // Should have one transfer instruction for the exact amount
    expect(transferInstructions.length).to.equal(1);
    
    // Decode transfer instruction using deprecated SystemInstruction
    const transferData = SystemInstruction.decodeTransfer(transferInstructions[0]);
    expect(transferData.lamports).to.equal(2000000); // 0.002 SOL in lamports
  });
});