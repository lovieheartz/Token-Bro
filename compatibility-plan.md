# Compatibility with Existing System

This plan describes how manual TWAP controls integrate into the current order-executor architecture and deployment.

## 1. Integration with `executeOrder` Flow
- **Deposit Phase Unchanged**  
  - Initial `/api/execute-order` POST generates and records a deposit with state `pending_deposit`.
  - After on-chain confirmation, client sets `execution_state = 'ready'` and `remaining_amount = depositAmt`.
- **Manual Control Activation**  
  - Client no longer invokes `/api/execute-order/process` directly; instead uses `/start/:id`.
  - The existing `processOrderFromDeposit` function is reused for slices, now gated by `execution_state` checks.
  - Ensure subscription checks and deposit record creation remain unchanged.

## 2. Database Migration and Backward Compatibility
- **Migration Script**  
  - The `execution_state` enum and new columns default to `ready`, `0`, `NULL`.
  - Existing orders will auto-migrate; `remaining_amount` must be populated on deposit record creation.
- **Fallback Behavior**  
  - Orders without `execution_state` default to legacy behavior: immediate execution.
  - Add logic in `executeOrder` route to detect legacy records and migrate them to `ready` state automatically.

## 3. Subscription and Authorization
- Manual control endpoints reuse subscription check middleware from `/execute-order`.
- Ensure `/start/:id`, `/pause/:id`, `/reset/:id` verify caller’s public key matches `order.public_key`.
- Return 403 Forbidden if mismatch or subscription invalid.

## 4. Monitoring and Logging
- Extend existing log files to include manual transitions:
  - `[MANUAL] start id=${id}`, `[MANUAL] pause id=${id}`, `[MANUAL] reset id=${id}`.
- Use existing `logs/execute-order-route.log`.

## 5. Deployment Considerations
- Update environment variables if new RPC endpoints or secrets are required for refund.
- Run database migration before deploying API handlers.
- Notify front-end consumers of breaking change: remove auto-start flag.

## 6. Testing Strategy
- Add unit tests for new route handlers in `tests/api/execute-order-control.test.ts`.
- Integration tests simulating full TWAP: deposit → start → pause → resume → reset.
- Validate on-chain refund transactions using test wallet.
