#!/usr/bin/env node

const { Keypair, Connection, LAMPORTS_PER_SOL, PublicKey } = require('@solana/web3.js');
const fs = require('fs');
const path = require('path');

console.log('🏦 Generating Test Wallets for TokenBro');
console.log('='.repeat(60));

// Configuration
const config = {
  rpcUrl: 'http://localhost:8899',
  testWalletFunding: 5, // SOL
  platformWalletFunding: 2, // SOL
  walletsDir: 'test-wallets',
  envFile: '.env.local',
  useWSL: true // Use WSL for Solana commands
};

async function createWalletsDirectory() {
  if (!fs.existsSync(config.walletsDir)) {
    fs.mkdirSync(config.walletsDir, { recursive: true });
    console.log(`📁 Created ${config.walletsDir} directory`);
  }
}

async function generateWallet(name, fundingAmount) {
  console.log(`\n🔑 Generating ${name} wallet...`);
  
  // Generate new keypair
  const keypair = Keypair.generate();
  const publicKey = keypair.publicKey.toString();
  const secretKey = Array.from(keypair.secretKey);
  
  console.log(`📍 Public Key: ${publicKey}`);
  
  // Create connection to local validator
  const connection = new Connection(config.rpcUrl, 'confirmed');
  
  try {
    // Check if validator is running
    await connection.getSlot();
    console.log(`✅ Connected to local validator`);
    
    // Airdrop SOL to the wallet
    console.log(`💰 Requesting ${fundingAmount} SOL airdrop...`);
    const airdropSignature = await connection.requestAirdrop(
      keypair.publicKey,
      fundingAmount * LAMPORTS_PER_SOL
    );
    
    // Confirm the transaction
    await connection.confirmTransaction(airdropSignature, 'confirmed');
    
    // Verify balance
    const balance = await connection.getBalance(keypair.publicKey);
    const solBalance = balance / LAMPORTS_PER_SOL;
    console.log(`✅ Balance confirmed: ${solBalance} SOL`);
    
  } catch (error) {
    console.log(`⚠️ Could not fund wallet (validator might not be running): ${error.message}`);
    console.log(`💡 Start validator with: npm run anchor:localnet`);
  }
  
  // Save wallet to file
  const walletData = {
    name: name,
    publicKey: publicKey,
    secretKey: secretKey,
    balance: fundingAmount,
    created: new Date().toISOString(),
    purpose: name === 'test-wallet' ? 'Trading and testing operations' : 'Platform wallet for receiving subscription fees'
  };
  
  const walletPath = path.join(config.walletsDir, `${name}.json`);
  fs.writeFileSync(walletPath, JSON.stringify(walletData, null, 2));
  console.log(`💾 Saved wallet to: ${walletPath}`);
  
  return {
    keypair,
    publicKey,
    walletData,
    walletPath
  };
}

async function updateEnvironmentFile(testWallet, platformWallet) {
  console.log(`\n🔧 Updating environment configuration...`);
  
  let envContent = '';
  
  // Read existing .env.local if it exists
  if (fs.existsSync(config.envFile)) {
    envContent = fs.readFileSync(config.envFile, 'utf8');
  }
  
  // Update or add platform wallet address
  const platformWalletLine = `NEXT_PUBLIC_PLATFORM_WALLET=${platformWallet.publicKey}`;
  
  if (envContent.includes('NEXT_PUBLIC_PLATFORM_WALLET=')) {
    // Replace existing line
    envContent = envContent.replace(
      /NEXT_PUBLIC_PLATFORM_WALLET=.*/,
      platformWalletLine
    );
  } else {
    // Add new line
    envContent += `\n# Generated Platform Wallet\n${platformWalletLine}\n`;
  }
  
  // Write updated content
  fs.writeFileSync(config.envFile, envContent);
  console.log(`✅ Updated ${config.envFile} with platform wallet address`);
}

async function generateWalletInstructions(testWallet, platformWallet) {
  const instructions = `# Test Wallets for TokenBro

Generated on: ${new Date().toISOString()}

## 🧪 Test Wallet (For Testing Trading Operations)
**Public Key:** \`${testWallet.publicKey}\`
**Purpose:** Use this wallet for testing trading operations, connecting to Phantom wallet (import private key), and general testing
**Initial Balance:** ${config.testWalletFunding} SOL
**Keypair File:** \`${testWallet.walletPath}\`

## 🏦 Platform Wallet (For Receiving Subscription Fees)
**Public Key:** \`${platformWallet.publicKey}\`
**Purpose:** This wallet receives subscription payments (0.01 SOL/month) from users
**Initial Balance:** ${config.platformWalletFunding} SOL
**Keypair File:** \`${platformWallet.walletPath}\`
**Environment Variable:** Already configured in \`.env.local\`

## 🔐 Security Notes
- These wallets are for **LOCAL TESTING ONLY**
- Never use these wallets on mainnet or with real funds
- Private keys are stored in the \`test-wallets/\` directory
- Add \`test-wallets/\` to your \`.gitignore\` to avoid committing private keys

## 🚀 Usage Instructions

### For Phantom Wallet Testing:
1. Open Phantom wallet
2. Go to Settings → Add Account → Import Private Key
3. Use the secret key from \`${testWallet.walletPath}\`
4. Use this wallet to test the trading bot interface

### For Platform Wallet:
- The platform wallet is automatically configured in your environment
- Subscription payments will be sent to this address
- Monitor this wallet to verify subscription payments in tests

### Checking Wallet Balances:
\`\`\`bash
# Set Solana to use localhost
solana config set --url localhost

# Check test wallet balance
solana balance ${testWallet.publicKey}

# Check platform wallet balance  
solana balance ${platformWallet.publicKey}

# View all transaction history
solana logs
\`\`\`

### Refunding Wallets (if needed):
\`\`\`bash
# Airdrop more SOL to test wallet
solana airdrop 5 ${testWallet.publicKey}

# Airdrop more SOL to platform wallet
solana airdrop 2 ${platformWallet.publicKey}
\`\`\`

## 🧪 Testing Workflow
1. Start local validator: \`npm run anchor:localnet\`
2. Import test wallet into Phantom
3. Start trading bot: \`npm run dev\`
4. Test subscription flow using the test wallet
5. Verify payments received in platform wallet
6. Run integration tests: \`npm test\`

## 📊 Expected Test Scenarios
- **Subscription Payment:** Test wallet pays 0.01 SOL to platform wallet
- **Trading Operations:** Test wallet executes trades after subscription
- **Balance Verification:** Both wallets maintain sufficient balance for testing
- **Error Handling:** Test with insufficient balance scenarios

## 🔄 Regenerating Wallets
To generate new wallets, run:
\`\`\`bash
node scripts/generate-test-wallets.js
\`\`\`

This will create new wallets and update the configuration automatically.
`;

  const instructionsPath = path.join(config.walletsDir, 'README.md');
  fs.writeFileSync(instructionsPath, instructions);
  console.log(`📋 Created wallet instructions: ${instructionsPath}`);
}

async function updateGitignore() {
  const gitignorePath = '.gitignore';
  let gitignoreContent = '';
  
  if (fs.existsSync(gitignorePath)) {
    gitignoreContent = fs.readFileSync(gitignorePath, 'utf8');
  }
  
  if (!gitignoreContent.includes('test-wallets/')) {
    gitignoreContent += '\n# Test wallets (contains private keys)\ntest-wallets/\n';
    fs.writeFileSync(gitignorePath, gitignoreContent);
    console.log('✅ Added test-wallets/ to .gitignore');
  }
}

async function main() {
  try {
    // Create wallets directory
    await createWalletsDirectory();
    
    // Generate test wallet (for trading operations)
    console.log('\n' + '='.repeat(40));
    const testWallet = await generateWallet('test-wallet', config.testWalletFunding);
    
    // Generate platform wallet (for receiving subscription fees)
    console.log('\n' + '='.repeat(40));
    const platformWallet = await generateWallet('platform-wallet', config.platformWalletFunding);
    
    // Update environment configuration
    await updateEnvironmentFile(testWallet, platformWallet);
    
    // Generate instructions
    await generateWalletInstructions(testWallet, platformWallet);
    
    // Update gitignore
    await updateGitignore();
    
    // Success summary
    console.log('\n' + '='.repeat(60));
    console.log('🎉 Test Wallets Generated Successfully!');
    console.log('='.repeat(60));
    
    console.log('\n📋 **Wallet Summary:**');
    console.log(`🧪 **Test Wallet:**     ${testWallet.publicKey}`);
    console.log(`🏦 **Platform Wallet:** ${platformWallet.publicKey}`);
    
    console.log('\n🚀 **Next Steps:**');
    console.log('1. Import test wallet into Phantom for UI testing');
    console.log('2. Start local validator: npm run anchor:localnet');
    console.log('3. Start trading bot: npm run dev');
    console.log('4. Run tests: npm test');
    
    console.log('\n📚 **Documentation:**');
    console.log(`• Wallet details: ${path.join(config.walletsDir, 'README.md')}`);
    console.log(`• Test wallet keyfile: ${testWallet.walletPath}`);
    console.log(`• Platform wallet keyfile: ${platformWallet.walletPath}`);
    
    console.log('\n🔐 **Security Reminder:**');
    console.log('These wallets are for LOCAL TESTING ONLY!');
    console.log('Never use these private keys on mainnet or with real funds.');
    
  } catch (error) {
    console.error('\n💥 Error generating wallets:', error.message);
    console.error('Make sure the local Solana validator is running: npm run anchor:localnet');
    process.exit(1);
  }
}

// Handle command line help
if (process.argv.includes('--help')) {
  console.log(`
TokenBro - Test Wallet Generator

This script generates two funded test wallets:
1. Test Wallet - For testing trading operations and Phantom wallet integration
2. Platform Wallet - For receiving subscription fees in tests

Usage:
  node scripts/generate-test-wallets.js

Requirements:
  - Local Solana validator running (npm run anchor:localnet)
  - Solana CLI tools installed

Output:
  - test-wallets/test-wallet.json - Test wallet keypair
  - test-wallets/platform-wallet.json - Platform wallet keypair  
  - test-wallets/README.md - Usage instructions
  - .env.local updated with platform wallet address

Security:
  - Wallets are automatically added to .gitignore
  - For LOCAL TESTING ONLY - never use on mainnet
`);
  process.exit(0);
}

// Run the main function
main().catch(console.error);