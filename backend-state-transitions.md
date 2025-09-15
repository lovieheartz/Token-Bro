# Backend State Transition Logic for Manual TWAP Control

This document outlines the intended behavior for the three new API handlers (`start`, `pause`, `reset`) and how they interact with the database and the existing TWAP execution engine.

## Common Setup

1. **Database Access:**  
   Use `getOrderDB()` to fetch and update the `orders` table.
2. **OrderRecord Fields:**  
   - `execution_state` (`ready` | `executing` | `paused` | `stopped`)  
   - `remaining_amount`: funds left to execute  
   - `paused_at`: timestamp when paused  
   - Original deposit details in `details` JSON to rehydrate execution parameters.

---

## 1. Start Handler (`/api/execute-order/start/:id`)

- **Preconditions:**  
  - `execution_state` must be `ready` or `paused`.
- **Actions:**  
  1. `updateOrder(id, { execution_state: "executing", paused_at: null })`  
  2. Invoke existing `processOrderFromDeposit(id)` to resume or start slices:
     - Resumes where paused: uses `remaining_amount` from DB to calculate slices.
  3. Upon completion, `updateOrder(id, { execution_state: "stopped", remaining_amount: 0 })`.
- **Error Handling:**  
  - Invalid state → 409 Conflict with `currentState`.

---

## 2. Pause Handler (`/api/execute-order/pause/:id`)

- **Preconditions:**  
  - `execution_state` must be `executing`.
- **Actions:**  
  1. Record timestamp: `const pausedAt = now()`.  
  2. `updateOrder(id, { execution_state: "paused", paused_at: pausedAt })`.
- **Effect on Execution Engine:**  
  - `processOrderFromDeposit` should check `execution_state` before each slice and abort if changed to `paused`.
- **Error Handling:**  
  - Invalid state → 409 Conflict with `currentState`.

---

## 3. Reset Handler (`/api/execute-order/reset/:id`)

- **Preconditions:**  
  - `execution_state` must be `executing` or `paused`.
- **Actions:**  
  1. Calculate `returnedAmount = remaining_amount` (from DB).  
  2. Trigger fund return transaction:
     - For SOL deposits: use server wallet to transfer lamports back to user.  
     - For SPL tokens: use associated token transfer.  
  3. Update DB:  
     ```js
     updateOrder(id, {
       execution_state: "stopped",
       remaining_amount: 0
     });
     ```
- **Response:**  
  - Return JSON `{ success: true, message: "Execution reset", returnedAmount }`.
- **Error Handling:**  
  - Invalid state → 409 Conflict  
  - Fund transfer failure → 500 Error

---

## Integration with TWAP Engine

- **Slice Loop Checks:**  
  Before each iteration, check `execution_state` in DB. If not `executing`, break loop.
- **Remaining Amount Tracking:**  
  After each successful slice, decrement `remaining_amount` in DB:
  ```js
  updateOrder(id, { remaining_amount: newRemaining });
  ```
- **Atomicity & Concurrency:**  
  - Use database transactions or row-level locking when updating `remaining_amount` to avoid race conditions.
- **Logging & Auditing:**  
  - Log each transition (`start`, `pause`, `reset`) with timestamp and user.
  - Persist state changes in application logs.
