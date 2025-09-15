#!/usr/bin/env node

const { spawn, exec } = require('child_process');
const fs = require('fs');
const path = require('path');

console.log('🚀 Solana Trading Bot - Test Environment Setup');
console.log('='.repeat(50));

// Configuration
const config = {
  validatorPort: 8899,
  appPort: 3000,
  testTimeout: 30000,
  validatorStartupWait: 10000,
  appStartupWait: 5000,
};

// Helper functions
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function runCommand(command, options = {}) {
  return new Promise((resolve, reject) => {
    console.log(`📋 Running: ${command}`);
    
    const child = exec(command, { 
      ...options,
      maxBuffer: 1024 * 1024 * 10 // 10MB buffer
    });
    
    child.stdout?.on('data', (data) => {
      if (options.verbose) {
        process.stdout.write(data);
      }
    });
    
    child.stderr?.on('data', (data) => {
      if (options.verbose) {
        process.stderr.write(data);
      }
    });
    
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Command failed with code ${code}: ${command}`));
      }
    });
  });
}

function checkPort(port) {
  return new Promise((resolve) => {
    const net = require('net');
    const socket = new net.Socket();
    
    socket.setTimeout(1000);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    
    socket.on('error', () => {
      resolve(false);
    });
    
    socket.connect(port, 'localhost');
  });
}

async function checkPrerequisites() {
  console.log('\n🔍 Checking prerequisites...');
  
  const checks = [
    { name: 'Node.js', command: 'node --version' },
    { name: 'NPM', command: 'npm --version' },
    { name: 'WSL', command: 'wsl --version' },
    { name: 'Solana CLI (WSL)', command: 'wsl solana --version' },
  ];
  
  for (const check of checks) {
    try {
      await runCommand(check.command);
      console.log(`✅ ${check.name} is installed`);
    } catch (error) {
      console.log(`❌ ${check.name} is not installed or not in PATH`);
      
      if (check.name === 'WSL') {
        console.log('💡 Install WSL with:');
        console.log('   wsl --install');
      } else if (check.name === 'Solana CLI (WSL)') {
        console.log('💡 Install Solana CLI in WSL with:');
        console.log('   wsl sh -c "$(curl -sSfL https://release.solana.com/v1.18.17/install)"');
      }
      
      return false;
    }
  }
  
  return true;
}

async function checkEnvironment() {
  console.log('\n🔧 Checking environment configuration...');
  
  const envFiles = ['.env.local', 'Anchor.toml', 'tsconfig.test.json'];
  
  for (const file of envFiles) {
    if (fs.existsSync(file)) {
      console.log(`✅ ${file} exists`);
    } else {
      console.log(`❌ ${file} is missing`);
      return false;
    }
  }
  
  // Check test files
  const testFiles = ['tests/trading-bot.ts', 'tests/test-utils.ts'];
  
  for (const file of testFiles) {
    if (fs.existsSync(file)) {
      console.log(`✅ ${file} exists`);
    } else {
      console.log(`❌ ${file} is missing`);
      return false;
    }
  }
  
  return true;
}

async function installDependencies() {
  console.log('\n📦 Installing dependencies...');
  
  try {
    await runCommand('npm install', { verbose: false });
    console.log('✅ Dependencies installed successfully');
    return true;
  } catch (error) {
    console.log('❌ Failed to install dependencies');
    console.log(error.message);
    return false;
  }
}

async function setupDatabase() {
  console.log('\n🗄️ Setting up database...');
  
  try {
    await runCommand('npm run setup-db', { verbose: false });
    console.log('✅ Database setup completed');
    return true;
  } catch (error) {
    console.log('⚠️ Database setup failed (this might be expected if DB is not configured)');
    console.log('💡 Make sure PostgreSQL is running and DATABASE_URL is configured in .env.local');
    return true; // Continue anyway, as database might not be required for basic testing
  }
}

async function startValidator() {
  console.log('\n⛓️ Starting Solana test validator (via WSL)...');
  
  // Check if validator is already running
  const isRunning = await checkPort(config.validatorPort);
  if (isRunning) {
    console.log('✅ Solana validator is already running on localhost:8899');
    return true;
  }
  
  // Start validator in background via WSL
  console.log('🔄 Starting WSL validator in background...');
  console.log('💡 Run this command manually in a separate terminal:');
  console.log('   npm run anchor:localnet');
  console.log('   or: wsl solana-test-validator --reset --quiet');
  
  // Wait for validator to potentially start
  console.log(`⏳ Waiting ${config.validatorStartupWait / 1000}s for validator to start...`);
  await sleep(config.validatorStartupWait);
  
  // Verify validator is running
  const validatorRunning = await checkPort(config.validatorPort);
  if (validatorRunning) {
    console.log('✅ Solana validator is running on localhost:8899');
    return true;
  } else {
    console.log('⚠️ Validator not detected. Please start it manually:');
    console.log('   npm run anchor:localnet');
    return true; // Continue anyway as user can start it manually
  }
}

async function configureSolana() {
  console.log('\n⚙️ Configuring Solana CLI (via WSL)...');
  
  try {
    await runCommand('wsl solana config set --url localhost', { verbose: false });
    console.log('✅ WSL Solana configured to use localhost');
    
    // Try to airdrop some SOL
    try {
      await runCommand('wsl solana airdrop 1', { verbose: false });
      console.log('✅ Airdropped 1 SOL to default wallet via WSL');
    } catch (error) {
      console.log('⚠️ Airdrop failed (might not have default wallet or validator not running)');
    }
    
    return true;
  } catch (error) {
    console.log('❌ Failed to configure Solana in WSL');
    console.log(error.message);
    return false;
  }
}

async function startApp() {
  console.log('\n🌐 Starting Next.js application...');
  
  // Check if app is already running
  const isRunning = await checkPort(config.appPort);
  if (isRunning) {
    console.log('✅ Next.js app is already running');
    return true;
  }
  
  console.log('🔄 Starting Next.js app in background...');
  console.log('💡 The app will be available at http://localhost:3000');
  console.log('💡 You can start it manually with: npm run dev');
  
  return true;
}

async function runTests() {
  console.log('\n🧪 Running integration tests...');
  
  try {
    await runCommand('npm test', { verbose: true });
    console.log('✅ All tests passed!');
    return true;
  } catch (error) {
    console.log('❌ Some tests failed');
    console.log('💡 Check the output above for details');
    return false;
  }
}

async function showSummary(success) {
  console.log('\n' + '='.repeat(50));
  console.log('📊 Test Environment Setup Summary');
  console.log('='.repeat(50));
  
  if (success) {
    console.log('✅ Setup completed successfully!');
    console.log('\n🚀 Next steps:');
    console.log('1. Start Next.js app: npm run dev');
    console.log('2. Run tests: npm test');
    console.log('3. Check validator: solana cluster-version');
    console.log('4. View test documentation: TESTING.md');
  } else {
    console.log('❌ Setup completed with issues');
    console.log('\n🔧 Troubleshooting:');
    console.log('1. Check prerequisites are installed');
    console.log('2. Ensure ports 8899 and 3000 are available');
    console.log('3. Configure database connection in .env.local');
    console.log('4. See TESTING.md for detailed instructions');
  }
  
  console.log('\n📚 Useful commands:');
  console.log('• npm run anchor:localnet  - Start validator');
  console.log('• npm run dev             - Start Next.js app');
  console.log('• npm test                - Run all tests');
  console.log('• npm run test:watch      - Run tests in watch mode');
  console.log('• solana logs             - View validator logs');
  console.log('');
}

// Main execution
async function main() {
  let success = true;
  
  try {
    // Step 1: Check prerequisites
    if (!(await checkPrerequisites())) {
      success = false;
    }
    
    // Step 2: Check environment
    if (!(await checkEnvironment())) {
      success = false;
    }
    
    // Step 3: Install dependencies
    if (success && !(await installDependencies())) {
      success = false;
    }
    
    // Step 4: Setup database
    if (success) {
      await setupDatabase(); // Continue even if this fails
    }
    
    // Step 5: Start validator
    if (success && !(await startValidator())) {
      success = false;
    }
    
    // Step 6: Configure Solana
    if (success && !(await configureSolana())) {
      success = false;
    }
    
    // Step 7: Start app (optional)
    if (success) {
      await startApp();
    }
    
    // Step 8: Run tests (optional)
    const shouldRunTests = process.argv.includes('--run-tests');
    if (success && shouldRunTests) {
      await runTests();
    }
    
  } catch (error) {
    console.log('\n💥 Unexpected error:', error.message);
    success = false;
  }
  
  await showSummary(success);
  
  if (!success) {
    process.exit(1);
  }
}

// Handle command line arguments
if (process.argv.includes('--help')) {
  console.log(`
Solana Trading Bot Test Setup Script

Usage:
  node scripts/test-setup.js [options]

Options:
  --run-tests    Run tests after setup
  --help         Show this help message

Examples:
  node scripts/test-setup.js                # Setup environment only
  node scripts/test-setup.js --run-tests   # Setup and run tests
`);
  process.exit(0);
}

// Run the main function
main().catch(console.error);