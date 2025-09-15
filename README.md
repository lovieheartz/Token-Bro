# TokenBro

A modern, production-ready Solana trading bot built with Next.js, TypeScript, shadcn/ui, and PostgreSQL. Features a minimal dark design with advanced trading strategies including TWAP and VWAP.

## ✨ Features

- **🚀 Modern Stack**: Next.js 15, TypeScript, Tailwind CSS, PostgreSQL
- **🎨 Beautiful UI**: shadcn/ui components with minimal dark theme
- **💼 Wallet Integration**: Phantom wallet support with client-side signing
- **💰 SOL Subscription System**: Monthly SOL-based payments (0.01 SOL/month)
- **📊 Trading Strategies**:
  - Instant orders
  - TWAP (Time-Weighted Average Price)
  - VWAP (Volume-Weighted Average Price)
- **📈 Analytics Dashboard**: Real-time charts and transaction history
- **🔒 Secure**: Client-side wallet integration with Jupiter API
- **🗄️ Database**: PostgreSQL with connection pooling and ACID compliance
- **⚡ Access Control**: Subscription-protected trading with real-time verification
- **Enhanced Trading Interface**: Slider controls for spread/allocation
- **Precision Trading**: Support for fractional allocations

## 🛠 Tech Stack

- **Framework**: Next.js 15 with App Router
- **Language**: TypeScript with strict mode
- **Styling**: Tailwind CSS + shadcn/ui
- **Database**: PostgreSQL with connection pooling
- **Charts**: Recharts
- **Blockchain**: Solana Web3.js + Jupiter API
- **Theme**: Dark mode with next-themes

## 📦 Installation

1. Navigate to the Next.js project directory:

```bash
cd solana-trading-bot-nextjs
```

2. Install dependencies:

```bash
npm install
```

3. Set up environment variables:

```bash
cp .env.example .env
```

Edit the `.env` file with your configuration:

```bash
# Solana RPC Configuration (Required for wallet balance fetching)
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com

# Database Configuration (Required - PostgreSQL)
DATABASE_URL=postgresql://username:password@localhost:5432/solana_trading_bot

# Subscription System (Required - Platform wallet for receiving payments)
NEXT_PUBLIC_PLATFORM_WALLET=YOUR_SOLANA_WALLET_ADDRESS_HERE

# Next.js Configuration (Optional)
NEXT_PUBLIC_APP_NAME=TokenBro
```
## 🔄 Deposit-First Flow

Any trading request now generates a deposit transaction (native SOL or SPL token) to the server’s trade wallet. Users must sign and submit this deposit via the `/api/execute-order/submit` endpoint (providing `signedTransaction` and `transactionId`) before the backend auto-executes the trade.

4. Initialize the database:

```bash
npx run scripts/setup-database-v2.js
```

5. Run the development server:

```bash
npm run dev
```

6. Open [http://localhost:3000](http://localhost:3000) in your browser

7. Connect your Phantom wallet and subscribe (0.01 SOL/month) to start trading

## 🧪 Testing

This project includes comprehensive integration tests with **100% pass rate (18/18 tests)** using Anchor framework for complete Solana ecosystem simulation.

### 🎯 Current Test Status: **18/18 PASSING** ✅

**Complete Test Coverage:**

- ✅ Local Solana Validator Health & Connectivity
- ✅ Wallet Integration & Balance Management
- ✅ Price Discovery (SOL/USDC, USDC/SOL, RAY/SOL)
- ✅ Subscription System (Status, Creation, Access Control)
- ✅ Trading API Protection & Parameter Validation
- ✅ Subscribed User Trading & Order Execution
- ✅ Analytics Dashboard & Transaction History
- ✅ Performance Testing & Concurrent Requests

### Quick Start Testing

```bash
# Automated setup and testing
npm run setup:testing:full
```

### Manual Testing Setup

```bash
# 1. Start Solana test validator
npm run anchor:localnet

# 2. Start the application (in another terminal)
npm run dev

# 3. Run tests (in another terminal)
npm test
```

### 🚀 Manual UI Testing with Phantom Wallet

The system supports full end-to-end manual testing with **complete database synchronization**:

1. **Phantom Wallet Integration**: Real wallet connection & signing (localhost compatible)
2. **Transaction Signing**: Both versioned and legacy transaction support with fallback methods
3. **Database Synchronization**: UI and automated tests show consistent statuses
4. **Status Updates**: Real-time progression (pending → completed) with API synchronization
5. **Error Handling**: Network failures, validation, subscription blocks, popup management
6. **Localhost Environment**: Special configuration for development testing with test validator
7. **Transaction Status API**: Dedicated endpoint for status updates between UI and database

### Testing Features

- **Local Solana Validator**: Full blockchain simulation with WSL support
- **Integration Tests**: Complete API and wallet testing with 18 test cases
- **Automated Setup**: One-command environment setup with wallet generation
- **Performance Tests**: Concurrent request testing and response time validation
- **Error Handling**: Comprehensive subscription and validation testing
- **Manual UI Testing**: Full Phantom wallet integration for E2E validation

For detailed testing instructions, see [`TESTING.md`](TESTING.md).

## 🔧 Environment Configuration

### Database Setup Options

**Local PostgreSQL:**

```bash
DATABASE_URL=postgresql://username:password@localhost:5432/solana_trading_bot
```

**Vercel Postgres (Production):**

```bash
DATABASE_URL=your_vercel_postgres_connection_string
```

**Other Cloud Providers:**

```bash
# AWS RDS
DATABASE_URL=postgresql://user:pass@your-rds-endpoint:5432/dbname

# Heroku Postgres
DATABASE_URL=postgres://user:pass@hostname:port/database

# Supabase
DATABASE_URL=postgresql://user:pass@db.supabase.co:5432/postgres
```

### RPC Endpoints

Choose the appropriate RPC endpoint for your needs:

```bash
# Mainnet (Production)
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com

# Devnet (Testing)
SOLANA_RPC_URL=https://api.devnet.solana.com

# Custom RPC (High performance)
SOLANA_RPC_URL=https://your-custom-rpc-endpoint.com

# Backup endpoints
SOLANA_RPC_URL=https://solana-api.projectserum.com
```

## 🚀 Usage

1. **Connect Wallet**: Click "Connect Wallet" to link your Phantom wallet
2. **Subscribe**: Pay 0.01 SOL/month for unlimited trading access
   - Automatic blockchain verification
   - Instant activation upon payment confirmation
   - Monthly recurring access (30 days)
3. **Choose Strategy**: Select between Instant, TWAP, or VWAP orders
4. **Configure Trade**: Set token pair, amount, and strategy parameters
5. **Execute**: Submit the order and sign the transaction
6. **Monitor**: View real-time status and analytics

## 📁 Project Structure

```
solana-trading-bot-nextjs/
├── src/
│   ├── app/
│   │   ├── api/                 # API routes
│   │   │   ├── wallet-info/
│   │   │   ├── price/
│   │   │   ├── execute-order/
│   │   │   ├── history/
│   │   │   ├── analytics/
│   │   │   └── subscription/    # Subscription system
│   │   │       ├── status/
│   │   │       ├── subscribe/
│   │   │       └── confirm/
│   │   ├── globals.css          # Global styles
│   │   ├── layout.tsx           # Root layout
│   │   └── page.tsx             # Home page
│   ├── components/
│   │   ├── ui/                  # shadcn/ui components
│   │   ├── analytics.tsx        # Analytics dashboard
│   │   ├── trading-form.tsx     # Trading interface
│   │   ├── wallet-connection.tsx # Wallet integration
│   │   ├── subscription-banner.tsx # Subscription status
│   │   ├── subscription-modal.tsx # Subscription management
│   │   └── theme-provider.tsx   # Theme provider
│   └── lib/
│       ├── database.ts          # PostgreSQL utilities
│       ├── payment.ts           # SOL payment processing
│       └── utils.ts             # Utility functions
├── scripts/
│   └── setup-database.js        # Database initialization
├── components.json              # shadcn/ui config
└── package.json
```

## 📊 Trading Strategies

### Instant Orders

- Immediate execution at best available price
- Single transaction with Jupiter swap
- Real-time price discovery
- Phantom wallet signing integration
- Database transaction tracking with status updates

### TWAP (Time-Weighted Average Price)

- Split large orders into smaller intervals
- Execute over specified time duration
- Reduces market impact and price slippage
- Configurable intervals and duration
- Full backend implementation with UI support

### VWAP (Volume-Weighted Average Price)

- Dynamic order sizing based on time elapsed
- Continuous execution until duration expires
- Optimizes for volume-weighted pricing
- Time-based execution strategy
- Production-ready with comprehensive testing

## 🎯 Key Features

### SOL Subscription System

- **Simple Pricing**: 0.01 SOL per month (no complex tokens)
- **Automatic Verification**: Blockchain-based payment confirmation
- **Real-time Status**: Live subscription status updates
- **Access Control**: All trading features protected by subscription
- **Payment History**: Complete transaction tracking
- **Phantom Integration**: Seamless wallet-based payments

### Trading Interface

- **Dark Theme**: Elegant minimal design with proper contrast
- **Responsive**: Works seamlessly on desktop and mobile
- **Real-time Pricing**: Live Jupiter API integration
- **Strategy Parameters**: Configurable TWAP/VWAP settings
- **Subscription Alerts**: Clear notifications for subscription requirements

### Analytics Dashboard

- **Transaction History**: Paginated table with filters
- **Success Rate Charts**: Visual success/failure metrics
- **Volume Analysis**: Trading volume by token pairs
- **Token Distribution**: Usage patterns across supported tokens

### API Routes

- `POST /api/wallet-info` - Get wallet balance and info
- `GET /api/price/[from]/[to]` - Real-time token prices via Jupiter API
- `POST /api/execute-order` - Execute trading strategies (subscription protected)
- `POST /api/transaction/update-status` - Update transaction status in database
- `GET /api/history` - Transaction history with pagination and filters
- `GET /api/analytics` - Trading analytics and metrics dashboard
- `GET /api/subscription/status` - Check subscription status with expiration
- `POST /api/subscription/subscribe` - Create new subscription (0.01 SOL)
- `POST /api/subscription/confirm` - Confirm SOL payment and activate subscription

**All APIs include:**

- ✅ Comprehensive error handling and validation
- ✅ TypeScript interfaces for type safety
- ✅ Database transaction support with ACID compliance
- ✅ Real-time status updates and synchronization
- ✅ Performance optimization for production loads

## 🪙 Supported Tokens

- **SOL** - Solana native token
- **USDC** - USD Coin
- **USDT** - Tether USD
- **RAY** - Raydium Protocol Token

## 🗄️ Data Persistence

The application uses PostgreSQL for robust data storage:

- **Orders Table**: Complete transaction history with metadata
- **Users Table**: Wallet addresses and user management
- **Subscriptions Table**: SOL payment tracking and access control
- **Connection Pooling**: Efficient database connections
- **ACID Compliance**: Reliable transaction processing
- **Type Safety**: Full TypeScript interfaces for database operations

## 🎨 Design System

- **Color Scheme**: Zinc-based dark theme
- **Typography**: Geist Sans font family
- **Components**: Consistent shadcn/ui design system
- **Icons**: Lucide React icons
- **Animations**: Smooth transitions and hover effects

## 🔒 Security Features

- **Client-side Security**: Private keys never leave your browser
- **Transaction Signing**: All transactions require Phantom wallet approval
- **Subscription Protection**: Trading access controlled by verified payments
- **Database Security**: Connection pooling with proper error handling
- **Input Validation**: All API routes validate and sanitize inputs
- **Type Safety**: Complete TypeScript coverage with strict mode
- **No Key Storage**: Zero server-side private key storage
- **Customizable RPC**: Use your own RPC endpoint for enhanced security

## 📋 Available Scripts

### Development & Production

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run start` - Start production server
- `npm run lint` - Run ESLint
- `npm run type-check` - Run TypeScript type checking
- `npm run setup-db` - Initialize PostgreSQL database with subscription tables

### Testing & Local Development

- `npm test` - Run integration tests
- `npm run test:integration` - Run full integration test suite
- `npm run test:watch` - Run tests in watch mode (re-run on changes)
- `npm run anchor:localnet` - Start Solana test validator
- `npm run anchor:test` - Run tests against local validator
- `npm run solana:config` - Configure Solana CLI for localhost
- `npm run solana:airdrop` - Airdrop test SOL to default wallet
- `npm run test:setup` - Quick Solana setup for testing
- `npm run setup:testing` - Complete testing environment setup
- `npm run setup:testing:full` - Setup environment and run tests

## 🚨 Requirements

- Node.js 18+
- PostgreSQL database
- Phantom Wallet browser extension
- SOL tokens for trading and subscription (0.01 SOL/month)
- Platform wallet address for receiving payments

## 🏗️ Architecture

- **Frontend**: Next.js 15 + React 19 + TypeScript
- **UI**: shadcn/ui + Tailwind CSS v4
- **API**: Next.js API Routes with middleware protection
- **Database**: PostgreSQL with connection pooling and ACID compliance
- **Blockchain**: Solana Web3.js + Jupiter API v6
- **Payments**: Native SOL transfers (no SPL tokens)
- **Wallet**: Phantom integration with transaction signing
- **Subscription**: Real-time blockchain verification system

## 🚀 Production Deployment

### Environment Variables

```bash
# Required for production
DATABASE_URL=postgresql://user:pass@host:5432/db
NEXT_PUBLIC_PLATFORM_WALLET=your_solana_wallet_address
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com

# Optional
NEXT_PUBLIC_APP_NAME=TokenBro
NODE_ENV=production
```

### Deployment Steps

1. Set up PostgreSQL database (Vercel Postgres, AWS RDS, etc.)
2. Configure environment variables
3. Run database initialization: `npm run setup-db`
4. Build and deploy: `npm run build && npm run start`
5. Test subscription flow end-to-end

### Monitoring

- Monitor subscription payments to platform wallet
- Track database performance and connection pooling
- Watch for failed transactions and subscription expirations
- Set up alerts for system health and revenue metrics

## 📝 License

MIT License - feel free to use this project for learning and development.

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

---

**Built with ❤️ using Next.js 15, TypeScript, shadcn/ui, and Solana**
