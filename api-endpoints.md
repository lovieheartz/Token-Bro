# API Endpoint Definitions for Manual TWAP Control

**Note:** All quantity values now support up to 5 decimal places

This document defines three new endpoints to control TWAP execution state for a given deposit record.

---

## 1. POST /api/execute-order/start/:id

**Purpose:**  
Begin TWAP execution for a deposit that is in `ready` state.

**Path Parameters:**  
- `id` (integer, required) – Deposit record identifier returned from initial `/execute-order` call.

**Request Body:**  
None (all information encoded in `id`).

**Response:**  
- **200 OK**  
  ```json
  {
    "success": true,
    "message": "Execution started",
    "tradeResults": [ /* completed trades if synchronous */ ]
  }
  ```
- **400 Bad Request**  
  - Missing or invalid `id`:  
    ```json
    { "success": false, "error": "Missing or invalid transactionId" }
    ```
- **409 Conflict**  
  - Deposit not in `ready` state:  
    ```json
    { "success": false, "error": "Order is not in a startable state", "currentState": "paused" }
    ```
- **500 Internal Server Error**  
  - Unexpected failure:  
    ```json
    { "success": false, "error": "Internal server error" }
    ```

---

## 2. POST /api/execute-order/pause/:id

**Purpose:**  
Pause ongoing TWAP execution. Funds remain reserved on server.

**Path Parameters:**  
- `id` (integer, required) – Deposit record identifier.

**Request Body:**  
None.

**Response:**  
- **200 OK**  
  ```json
  {
    "success": true,
    "message": "Execution paused",
    "pausedAt": "2025-09-04T07:00:00.000Z"
  }
  ```
- **400 Bad Request**  
  - Missing or invalid `id`:  
    ```json
    { "success": false, "error": "Missing or invalid transactionId" }
    ```
- **409 Conflict**  
  - Cannot pause if not currently executing:  
    ```json
    { "success": false, "error": "Order not executing", "currentState": "ready" }
    ```
- **500 Internal Server Error**  
  - Unexpected failure.

---

## 3. POST /api/execute-order/reset/:id

**Purpose:**  
Stop TWAP execution and return any remaining funds to user wallet.

**Path Parameters:**  
- `id` (integer, required) – Deposit record identifier.

**Request Body:**  
None.

**Response:**  
- **200 OK**  
  ```json
  {
    "success": true,
    "message": "Execution reset",
    "returnedAmount": 1.2345
  }
  ```
- **400 Bad Request**  
  - Missing or invalid `id`:  
    ```json
    { "success": false, "error": "Missing or invalid transactionId" }
    ```
- **409 Conflict**  
  - Cannot reset if already stopped:  
    ```json
    { "success": false, "error": "Order already stopped", "currentState": "stopped" }
    ```
- **500 Internal Server Error**  
  - Unexpected failure during fund return.

---

### Error Codes Summary

| Status | Code   | When                                        |
|--------|--------|---------------------------------------------|
| 400    | 40001  | Missing or invalid `transactionId`          |
| 409    | 40901  | Invalid state transition for requested action |
| 500    | 50001  | Internal processing error                   |