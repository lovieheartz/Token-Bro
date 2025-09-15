# Sol Trading Bot - 2-Min Demo Presentation

## 1. Project Overview
- Next.js application for server-mediated token swaps on the Solana blockchain.
- Users deposit tokens via a signed transaction; server executes optimized swaps.
- Swap modes supported: Instant, TWAP, VWAP, and third-party API integrations.

## 2. Tech Stack & Architecture
- Framework: Next.js with API routes and React components.
- Language: TypeScript.
- Blockchain: Solana SDK for transaction construction and token transfers.
- Swap Aggregator: REST API for best price quotes.
- Database: PostgreSQL for recording orders and statuses.
- UI: React with Tailwind CSS for styling, featuring slider controls for spread and allocation.
- Testing: Mocha & Chai for backend tests.

## 3. Interaction Flow
1. **Deposit Request**
   - Client calls the swap endpoint with order details.
   - Server constructs a deposit transaction (SOL or SPL transfers).
   - Transaction is serialized and returned for the client to sign and submit.

2. **Client Signing**
   - User wallet signs and submits the deposit on-chain.
   - Blockchain confirmation triggers the server to start execution.

3. **Server Execution**
   - Server retrieves the deposit record and parses order parameters.
   - Depending on the chosen mode:
     - **Instant**: Single transaction for the full amount.
     - **TWAP**: Split execution into equal time intervals with fractional allocation support.
     - **VWAP**: Distribute volume based on elapsed time with fractional allocation support.
     - **External API**: Integrate with third-party services for specialized swaps.
   - Each swap is signed by the server’s wallet and broadcast on-chain.

**Quote & Execution Details:**
- **Instant**: Retrieve a best-price quote for the full trade amount, build and sign a single swap transaction on the server, and broadcast it immediately.
- **TWAP**: Divide the total amount into equal slices based on intervals; for each slice, fetch a fresh quote and execute sequential transactions with fixed time delays. Supports fractional allocations.
- **VWAP**: Allocate trade volume proportionally over the entire duration by calculating slice size based on elapsed time; obtain quotes and execute each slice dynamically. Supports fractional allocations.
- **External API**: Send order parameters to a third-party swap service; receive a pre-built transaction payload; sign on the server and submit to the blockchain.

## 4. Logging & Persistence
- All requests and responses are logged for auditing.
- Order details, statuses, and transaction signatures are saved in the database.
- Error handling and retry mechanisms ensure reliability.

## 5. Demo Flow (2 mins)
1. Open the UI and connect a Solana wallet.
2. Check wallet balance and subscription status.
3. Execute an **Instant** swap and view the on-chain transaction.
4. Run a **TWAP** order with fractional allocation and observe interval executions.
5. Run a **VWAP** order with fractional allocation and verify dynamic distribution.
6. Review order history and logs for details.

## 6. Next Steps & Q&A
- Add more swap providers and analytics dashboards.
- Enhance UI with real-time monitoring.
- Open for questions.