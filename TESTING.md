# Solana Trading Bot - Testing Guide

This guide explains how to test the Solana trading bot locally using Anchor framework for comprehensive integration testing.

## 🎯 **Current Test Status: 18/18 PASSING** ✅

**Last Test Run Results:**

```
  18 passing (12s)
  0 failing
  100% success rate
```

**Complete Test Coverage:**

- ✅ Local Validator Health & Connectivity
- ✅ Wallet Integration & Balance Management
- ✅ Price Discovery (SOL/USDC, USDC/SOL, RAY/SOL via Jupiter API)
- ✅ Subscription System (Status, Creation, Access Control, Expiration)
- ✅ Trading API Protection & Parameter Validation
- ✅ Subscribed User Trading & Order Execution
- ✅ Analytics Dashboard & Transaction History with Pagination
- ✅ Performance Testing & Concurrent Request Handling

## Prerequisites

Before running tests, ensure you have:

1. **Node.js 18+** installed
2. **PostgreSQL** database running
3. **Solana CLI tools** installed
4. **Dependencies** installed: `npm install`

## Installation

### 1. Install Solana CLI (WSL Setup)

Since you have Solana CLI installed in WSL, all Solana commands will be prefixed with `wsl`:

```bash
# Verify WSL Solana installation
wsl solana --version

# If not installed in WSL, install it:
wsl sh -c "$(curl -sSfL https://release.solana.com/v1.18.17/install)"

# Add to WSL PATH in ~/.bashrc or ~/.profile
wsl echo 'export PATH="/home/$USER/.local/share/solana/install/active_release/bin:$PATH"' >> ~/.bashrc
```

### 2. Install Test Dependencies

All test dependencies are already included in `package.json`:

```bash
npm install
```

## Testing Environment Setup

### Local Environment Configuration

The project includes several environment configurations:

- **`.env.example`** - Template for production/development
- **`.env.local`** - Local testing configuration (already created)
- **`Anchor.toml`** - Anchor framework configuration

### Database Setup

Ensure your database is configured in `.env.local`:

```bash
DATABASE_URL=postgresql://username:password@localhost:5432/solana_trading_bot_test
```

Initialize the database:

```bash
npm run setup-db
```

## Running Tests

### 1. Start Local Solana Validator

Open a terminal and start the local Solana test validator via WSL:

```bash
# Start local validator (keep this running) - uses WSL
npm run anchor:localnet

# Alternative: Start directly with WSL
wsl solana-test-validator --reset --quiet --rpc-port 8899 --websocket-port 8900
```

### 2. Configure Solana CLI (Optional)

Set up Solana CLI to use the local validator:

```bash
# Set cluster to localhost (via WSL)
npm run solana:config

# Create/fund a test wallet (via WSL)
npm run solana:airdrop

# Or manually via WSL:
wsl solana config set --url localhost
wsl solana airdrop 2
```

### 3. Start the Trading Bot Application

In a second terminal, start your Next.js application:

```bash
npm run dev
```

The app should be running on `http://localhost:3000`

### 4. Run Integration Tests

In a third terminal, run the test suite:

```bash
# Run all tests
npm test

# Run tests with detailed output
npm run test:integration

# Run tests in watch mode (re-run on changes)
npm run test:watch
```

## Test Structure

### Test Files

- **`tests/trading-bot.ts`** - Main integration test suite
- **`tests/test-utils.ts`** - Testing utilities and helpers
- **`tsconfig.test.json`** - TypeScript configuration for tests

### Test Categories

1. **Local Validator Health**
   - Validator connectivity
   - Wallet creation and funding
   - Basic blockchain operations

2. **Wallet Integration**
   - Wallet info API
   - Balance checking
   - Address validation

3. **Price Discovery**
   - Jupiter API integration
   - Multiple token pairs
   - Price validation

4. **Subscription System**
   - Subscription status checking
   - Subscription creation
   - Access control validation

5. **Trading API (Protected Routes)**
   - Order execution (without subscription)
   - Parameter validation
   - Error handling

6. **Analytics & History**
   - Analytics data retrieval
   - Transaction history
   - Pagination testing

7. **Performance Tests**
   - Concurrent API requests
   - Response time validation
   - Load testing basics

## Available NPM Scripts

```json
{
  "test": "ts-mocha -p ./tsconfig.json -t 30000 tests/**/*.ts",
  "test:integration": "npm run test",
  "test:watch": "ts-mocha -p ./tsconfig.json -t 30000 --watch tests/**/*.ts",
  "anchor:localnet": "solana-test-validator --reset --quiet",
  "anchor:test": "npm run test",
  "anchor:build": "echo 'No custom programs to build'",
  "solana:config": "solana config set --url localhost",
  "solana:airdrop": "solana airdrop 2",
  "test:setup": "npm run solana:config && npm run solana:airdrop"
}
```

## Test Workflow

### Complete Testing Workflow

```bash
# Terminal 1: Start local validator
npm run anchor:localnet

# Terminal 2: Start application
npm run dev

# Terminal 3: Run tests
npm test
```

### Quick Setup

```bash
# One-time setup
npm run test:setup

# Then run tests
npm test
```

## Test Configuration

### Environment Variables (.env.local)

```bash
# Local Test Validator
SOLANA_RPC_URL=http://localhost:8899

# Test Database
DATABASE_URL=postgresql://username:password@localhost:5432/solana_trading_bot_test

# Platform Wallet (test address)
NEXT_PUBLIC_PLATFORM_WALLET=11111111111111111111111111111111

# Test Configuration
TEST_TIMEOUT=30000
TEST_SOL_AMOUNT=2.0
```

### Anchor Configuration (Anchor.toml)

The project is configured to:

- Use local validator on port 8899
- Clone Jupiter V6 program for testing
- Include SOL, USDC, and other token programs
- Support 30-second test timeouts

## Troubleshooting

### Common Issues

1. **"anchor command not found"**
   - Anchor CLI has limited Windows support
   - Use `solana-test-validator` directly instead
   - All tests work without Anchor CLI

2. **"Connection refused to localhost:8899"**
   - Ensure local validator is running: `npm run anchor:localnet`
   - Check if port 8899 is available
   - Verify firewall settings

3. **"Database connection failed"**
   - Ensure PostgreSQL is running
   - Check DATABASE_URL in `.env.local`
   - Run `npm run setup-db` to initialize tables

4. **"Airdrop failed"**
   - Local validator might be reset
   - Restart validator: `npm run anchor:localnet`
   - Try manual airdrop: `solana airdrop 2`

5. **"Tests timeout"**
   - Increase timeout in test files
   - Check if all services (validator, app, database) are running
   - Verify network connectivity

### Debug Mode

For detailed debugging, you can:

```bash
# Run with verbose logging
DEBUG=* npm test

# Run specific test file
npx ts-mocha -p ./tsconfig.json tests/trading-bot.ts

# Run single test case
npx ts-mocha -p ./tsconfig.json tests/trading-bot.ts --grep "Should fetch SOL/USDC price"
```

## Test Coverage

### 🤖 Automated Integration Tests (18/18 Passing)

The comprehensive test suite covers:

- ✅ **Local Validator Connectivity** - Health checks, block progression, validator info
- ✅ **Wallet Creation & Management** - Test wallet generation, funding, balance validation
- ✅ **API Endpoint Testing** - All routes with proper error handling and validation
- ✅ **Price Discovery via Jupiter** - SOL/USDC, USDC/SOL, RAY/SOL with real-time data
- ✅ **Subscription System** - Status checking, creation, expiration, access control
- ✅ **Trading API Protection** - Subscription-gated routes, parameter validation
- ✅ **Order Execution** - Instant orders with transaction preparation and database recording
- ✅ **Analytics & History** - Dashboard data, pagination, filtering, real-time updates
- ✅ **Performance Testing** - Concurrent requests, response time validation, load testing
- ✅ **Database Operations** - PostgreSQL CRUD, transaction atomicity, status synchronization
- ✅ **Error Handling** - Network failures, validation errors, subscription blocks

### 🖱️ Manual UI Testing with Phantom Wallet

**Full End-to-End Testing Capabilities:**

- ✅ **Phantom Wallet Integration** - Real wallet connection on localhost
- ✅ **Transaction Signing** - Both versioned and legacy transaction support
- ✅ **Fallback Methods** - Primary `signTransaction` with `signAndSendTransaction` fallback
- ✅ **Database Synchronization** - UI status updates synchronized with database records
- ✅ **Status Progression** - Real-time progression: pending → completed
- ✅ **Error Management** - User-friendly error messages, popup handling, network issues
- ✅ **Localhost Compatibility** - Special configuration for development environment
- ✅ **WSL Integration** - Seamless Solana CLI integration via Windows Subsystem for Linux

### 📊 Test Statistics

```
Total Tests: 18
Passing: 18 (100%)
Failing: 0 (0%)
Test Categories: 8
Test Execution Time: ~12 seconds
Coverage: Complete system functionality
Manual Testing: Full Phantom wallet integration
```

## Development Workflow

### Adding New Tests

1. Add test cases to `tests/trading-bot.ts`
2. Use helper functions from `tests/test-utils.ts`
3. Follow existing patterns for error handling
4. Include both success and failure scenarios

### Test Utilities

The `test-utils.ts` file provides:

- `TestWalletManager` - Wallet creation and management
- `APITestHelper` - API endpoint testing
- `ValidatorTestHelper` - Local validator operations
- `TestAssertions` - Common test assertions
- `setupTestEnvironment()` - Environment initialization

## Production Testing

For production-like testing:

1. Use mainnet-fork or devnet
2. Update RPC URL in `.env.local`
3. Use real token addresses
4. Test with actual SOL amounts

```bash
# Devnet testing
SOLANA_RPC_URL=https://api.devnet.solana.com
```

## CI/CD Integration

For automated testing in CI/CD:

```yaml
# Example GitHub Actions workflow
- name: Setup Solana
  run: |
    sh -c "$(curl -sSfL https://release.solana.com/v1.18.17/install)"
    export PATH="/home/runner/.local/share/solana/install/active_release/bin:$PATH"

- name: Start Test Validator
  run: |
    solana-test-validator --quiet &
    sleep 10

- name: Run Tests
  run: npm test
```

This testing setup provides comprehensive coverage of your Solana trading bot functionality with local development convenience and production-ready validation.
