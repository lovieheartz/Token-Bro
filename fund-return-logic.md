# Fund Return Logic and Error Handling

This document specifies how to calculate and return remaining funds when a TWAP execution is reset, and how to handle failures.

## 1. Calculate Remaining Funds
- On `reset` request, fetch the `OrderRecord` from DB by `id`.
- Remaining funds are stored in `order.remaining_amount`.

## 2. Determine Asset Type
- The original deposit details (SOL vs SPL) are encoded in `order.details` JSON:
  ```json
  {
    "tradingSource": "pumpfun"|"jupiter",
    "denominatedInSol": true|false,
    "inputToken": "...",
    "amount": 1.2345,
    ...
  }
  ```
- If `denominatedInSol` is `true` or `inputToken === "SOL"`, treat as SOL lamports.
- Otherwise, treat as SPL token using `inputToken` / `pumpUrl` mint address.

## 3. Return Transaction Flow
1. **Construct Refund Transaction**  
   - For SOL:
     ```ts
     const lamports = Math.floor(remaining_amount * LAMPORTS_PER_SOL);
     const tx = new Transaction().add(
       SystemProgram.transfer({
         fromPubkey: tradeKeypair.publicKey,
         toPubkey: new PublicKey(order.public_key),
         lamports,
       })
     );
     ```
   - For SPL:
     ```ts
     const mintKey = new PublicKey(tokenMint);
     const destATA = await getAssociatedTokenAddress(mintKey, new PublicKey(order.public_key));
     const tx = new Transaction().add(
       createTransferInstruction(
         serverATA,
         destATA,
         tradeKeypair.publicKey,
         tokenUnits
       )
     );
     ```
2. **Sign & Send**  
   - Use `signAndSendTransaction` helper:
     ```ts
     const signature = await signAndSendTransaction(txBase64);
     await updateOrder(id, { status: 'refunded', tx_id: signature });
     ```
3. **Finalize DB State**  
   - Set `execution_state = 'stopped'`, `remaining_amount = 0`, `paused_at = null`.

## 4. Error Handling
- Wrap refund logic in `try/catch`:
  - On failure, log error:  
    ```
    console.error(`Refund failed for order ${id}:`, error);
    ```
  - Respond with HTTP 500 and include error message in response JSON:
    ```json
    { "success": false, "error": "Refund transaction failed: <message>" }
    ```
  - Do **not** update `execution_state`; leave as `paused` to allow retry.
- Optionally expose a retry endpoint or mechanism for manual refunds.

## 5. Edge Cases
- **Zero Remaining Amount**:  
  Immediately set `execution_state = 'stopped'` without sending a transaction.
- **Invalid Public Key**:  
  Validate `order.public_key` before constructing transaction; respond 400 if invalid.
- **Concurrent Resets**:  
  Use a database lock or check-and-update pattern to ensure idempotence.