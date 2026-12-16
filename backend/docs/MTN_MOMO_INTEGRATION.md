# ParkFlow MTN Mobile Money (MoMo) Rwanda Integration Guide

## 1. Overview & Architecture

ParkFlow integrates with the official [MTN Mobile Money Collections API](https://momodeveloper.mtn.com/) to process digital parking fee payments in Rwanda (currency: `RWF`).

### Core Architectural Principles

1. **Backend-Calculated Fees (Zero Client Trust)**
   - The fee is never accepted from the frontend or mobile client.
   - The amount due is calculated strictly on the backend by the parking session and pricing engine when the vehicle checks out (`EXIT_PENDING`).
   - The payment module queries the session's `amountDue` directly from the database within a locked transaction.

2. **Decoupled Payment Initiation & Session Completion**
   - Initiating payment **does not** complete the session.
   - Payment initiation transitions the session: `EXIT_PENDING` -> `PAYMENT_PENDING`.
   - Only a **verified successful transaction** completes the session: `PAYMENT_PENDING` -> `COMPLETED`, which releases the parking slot back to `AVAILABLE` in the same atomic database transaction.

3. **Authoritative Provider Verification (Anti-Spoofing Webhooks)**
   - ParkFlow never trusts incoming webhook payloads alone to confirm payment.
   - When a webhook notification is received, the backend immediately queries MTN's `GET /collection/v1_0/requesttopay/{referenceId}` endpoint directly to verify the authentic transaction status and amount.

4. **Idempotency & Concurrency Safety**
   - All state transitions use database row locks (`SELECT ... FOR UPDATE`).
   - Multiple concurrent status checks or webhook deliveries cannot double-complete a session or generate duplicate receipts.

---

### Sequence Flow: Payment Lifecycle

```
[Attendant / Cashier]           [ParkFlow Backend]                    [MTN MoMo API]               [Customer Phone]
         |                              |                                    |                            |
         | 1. POST /payments/mtn-momo/initiate                               |                            |
         |----------------------------->|                                    |                            |
         |                              | 2. Lock session, verify EXIT_PENDING|                           |
         |                              | 3. Create PENDING payment record   |                            |
         |                              | 4. Transition session: PAYMENT_PENDING                          |
         |                              | 5. POST /collection/v1_0/requesttopay                           |
         |                              |----------------------------------->|                            |
         |                              |<-----------------------------------| 6. USSD Prompt Pushed       |
         |                              |    202 Accepted                    |--------------------------->|
         | 7. 201 Created (PaymentView) |                                    |                            |
         |<-----------------------------|                                    | 8. Customer enters PIN     |
         |                              |                                    |<---------------------------|
         |                              |                                    |                            |
         |                              | [Path A: Webhook Callback]         |                            |
         |                              |<-----------------------------------|                            |
         |                              | POST /api/v1/payments/webhooks/mtn-momo                         |
         |                              |                                    |                            |
         |                              | [Path B: Frontend / Staff Polling] |                            |
         | 9. GET /payments/:id/status  |                                    |                            |
         |----------------------------->|                                    |                            |
         |                              | 10. Query MTN Transaction Status   |                            |
         |                              | GET /collection/v1_0/requesttopay/{ref}                         |
         |                              |----------------------------------->|                            |
         |                              |<-----------------------------------|                            |
         |                              |    { status: "SUCCESSFUL" }        |                            |
         |                              |                                    |                            |
         |                              | 11. Transaction (atomic):          |                            |
         |                              |     - Lock payment (verify PENDING)|                            |
         |                              |     - Update payment: SUCCESSFUL   |                            |
         |                              |     - Create PaymentReceipt        |                            |
         |                              |     - Complete session: COMPLETED  |                            |
         |                              |     - Release slot: AVAILABLE      |                            |
         |                              |     - Write audit log              |                            |
         | 12. 200 OK (Payment + Receipt)                                    |                            |
         |<-----------------------------|                                    |                            |
```

---

## 2. State Machine Transitions

### Payment Status

| State | Allowed Next States | Description |
|---|---|---|
| `PENDING` | `SUCCESSFUL`, `FAILED`, `CANCELLED`, `EXPIRED` | RequestToPay accepted by MTN; waiting for customer approval |
| `SUCCESSFUL` | *(Terminal)* | Payment verified with MTN; receipt issued; session completed |
| `FAILED` | *(Terminal)* | Customer rejected, insufficient balance, timeout, or provider failure |
| `CANCELLED` | *(Terminal)* | Payment request cancelled |
| `EXPIRED` | *(Terminal)* | Request timed out without user interaction |

### Parking Session Transitions (Payments Impact)

```
[ACTIVE]
   │  (attendant checkout)
   ▼
[EXIT_PENDING]  ◄───────────┐
   │  (payment initiation)  │ (retry after failure)
   ▼                        │
[PAYMENT_PENDING] ──────────┘ (if payment fails -> [PAYMENT_FAILED])
   │
   │  (verified successful payment)
   ▼
[COMPLETED] ── (Slot released to AVAILABLE atomically)
```

---

## 3. Environment Configuration

The following variables must be configured in `.env` (development/staging/production):

```env
# ============================================================
# MTN MOMO PAYMENT CONFIGURATION
# ============================================================

PAYMENT_PROVIDER=MTN_MOMO
MOMO_ENABLED=true

# Environment (sandbox or production)
MOMO_ENV=sandbox
MOMO_BASE_URL=https://sandbox.momodeveloper.mtn.com
MOMO_TARGET_ENVIRONMENT=sandbox

# MTN Collections Credentials
MOMO_COLLECTION_SUBSCRIPTION_KEY=your_primary_or_secondary_subscription_key
MOMO_API_USER=your_momo_api_user_uuid
MOMO_API_KEY=your_momo_api_key

# Callback Configuration
MOMO_CALLBACK_HOST=api.yourdomain.rw
MOMO_CALLBACK_URL=https://api.yourdomain.rw/api/v1/payments/webhooks/mtn-momo

# Transaction Configuration
MOMO_CURRENCY=RWF

# API Configuration
MOMO_REQUEST_TIMEOUT_MS=15000
MOMO_TOKEN_CACHE_BUFFER_SECONDS=60

# Status Polling
MOMO_STATUS_POLL_INTERVAL_MS=5000
MOMO_STATUS_MAX_ATTEMPTS=12
```

### Sandbox Provisioning Steps

1. Register an account on [https://momodeveloper.mtn.com/](https://momodeveloper.mtn.com/).
2. Subscribe to the **Collections** product to obtain your `Ocp-Apim-Subscription-Key`.
3. Provision sandbox API user:
   ```bash
   # Generate UUID v4
   API_USER=$(uuidgen)
   
   # Create API User in MTN Sandbox
   curl -X POST https://sandbox.momodeveloper.mtn.com/v1_0/apiuser \
     -H "X-Reference-Id: $API_USER" \
     -H "Ocp-Apim-Subscription-Key: <your_subscription_key>" \
     -H "Content-Type: application/json" \
     -d '{"providerCallbackHost": "api.yourdomain.rw"}'
   ```
4. Generate API Key:
   ```bash
   curl -X POST https://sandbox.momodeveloper.mtn.com/v1_0/apiuser/$API_USER/apikey \
     -H "Ocp-Apim-Subscription-Key: <your_subscription_key>"
   ```
5. Populate `MOMO_API_USER` and `MOMO_API_KEY` in your environment.

---

## 4. API Endpoints Reference

All endpoints are registered under `/api/v1/payments`.

### 1. Initiate MTN MoMo Payment
- **Route**: `POST /api/v1/payments/mtn-momo/initiate`
- **Auth**: Bearer token (`PARKING_OWNER`, `MANAGER`, `ATTENDANT`, `CASHIER`)
- **Request Body**:
  ```json
  {
    "parkingSessionId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "phoneNumber": "0788123456",
    "payerMessage": "Parking fee payment"
  }
  ```
- **Response** (`201 Created`):
  ```json
  {
    "success": true,
    "data": {
      "id": "6a1f8b3c-1d2e-4f5a-8b9c-0d1e2f3a4b5c",
      "organizationId": "1b2c3d4e-5f6a-7b8c-9d0e-1f2a3b4c5d6e",
      "parkingSessionId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "userId": "2c3d4e5f-6a7b-8c9d-0e1f-2a3b4c5d6e7f",
      "amount": 1500,
      "currency": "RWF",
      "provider": "MTN_MOMO",
      "providerReference": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "externalTransactionId": null,
      "phoneNumber": "+250788123456",
      "maskedPhone": "+25078***3456",
      "status": "PENDING",
      "failureReason": null,
      "initiatedAt": "2026-11-10T12:00:00.000Z",
      "completedAt": null,
      "createdAt": "2026-11-10T12:00:00.000Z",
      "updatedAt": "2026-11-10T12:00:00.000Z"
    },
    "message": "MTN MoMo payment initiated successfully. Please prompt the user to approve on their handset."
  }
  ```

### 2. Verify Payment Status
- **Route**: `GET /api/v1/payments/:paymentId/status`
- **Auth**: Bearer token (`PARKING_OWNER`, `MANAGER`, `ATTENDANT`, `CASHIER`)
- **Response** (`200 OK` - Completed):
  ```json
  {
    "success": true,
    "data": {
      "payment": {
        "id": "6a1f8b3c-1d2e-4f5a-8b9c-0d1e2f3a4b5c",
        "status": "SUCCESSFUL",
        "amount": 1500,
        "currency": "RWF",
        "externalTransactionId": "1234567890",
        "completedAt": "2026-11-10T12:01:15.000Z"
      },
      "receipt": {
        "id": "8f1a2b3c-4d5e-6f7a-8b9c-0d1e2f3a4b5c",
        "receiptNumber": "REC-20261110-A1B2C3",
        "amount": 1500,
        "currency": "RWF",
        "provider": "MTN_MOMO",
        "payerPhone": "+250788123456",
        "maskedPhone": "+25078***3456",
        "transactionReference": "1234567890",
        "issuedAt": "2026-11-10T12:01:15.000Z"
      }
    },
    "message": "Payment status checked successfully."
  }
  ```

### 3. Get Payment Details
- **Route**: `GET /api/v1/payments/:paymentId`
- **Auth**: Bearer token (`PARKING_OWNER`, `MANAGER`, `ATTENDANT`, `CASHIER`)

### 4. Get My Payments History
- **Route**: `GET /api/v1/payments/my-payments?page=1&pageSize=10&status=SUCCESSFUL`
- **Auth**: Bearer token (`PARKING_OWNER`, `MANAGER`, `ATTENDANT`, `CASHIER`)

### 5. Get Official Receipt
- **Route**: `GET /api/v1/payments/:paymentId/receipt`
- **Auth**: Bearer token (`PARKING_OWNER`, `MANAGER`, `ATTENDANT`, `CASHIER`)

### 6. Webhook Callback
- **Route**: `POST /api/v1/payments/webhooks/mtn-momo`
- **Auth**: Public (Incoming notification from MTN; verified against MTN Collections API)
- **Headers**:
  - `X-Reference-Id`: UUID of the payment transaction
- **Response** (`200 OK`):
  ```json
  {
    "success": true,
    "data": {
      "received": true,
      "processed": true,
      "status": "SUCCESSFUL"
    },
    "message": "Webhook processed."
  }
  ```

---

## 5. Security & Sensitive Data Handling

1. **Secret & Credential Masking**
   - API keys, OAuth access tokens, subscription keys, and passwords are **never** logged to the console or returned in error payloads.
   - Phone numbers are masked in all audit logs and customer-facing views (e.g. `+25078***3456`).
2. **Strict Multi-Tenant Isolation**
   - All payment records belong to an `organization_id`.
   - All database queries enforce tenant isolation: staff cannot initiate or view payments belonging to other organizations or lots they cannot access.
3. **Database Constraints**
   - CHECK constraint on payments table: `amount > 0`.
   - Unique index on `provider_reference` prevents duplicate transaction tracking.
   - Restrict foreign keys prevent orphaned payments.

---

## 6. Testing Guide

### Running Unit Tests
Unit tests run entirely in-memory with zero database or network dependencies:
```bash
npm test -- __tests__/unit/payment.utils.test.ts __tests__/unit/momo.client.test.ts __tests__/unit/payment.service.test.ts
```

### Running Integration Tests
Integration tests run against `TEST_DATABASE_URL`:
```bash
npm test -- __tests__/integration/
```

### Postman Testing Workflow

1. Open Postman and import `docs/postman/parkflow-backend.postman_collection.json`.
2. Login as parking owner or attendant (`Auth > Sign in with email or phone`).
3. Create a lot and an available slot (`Lots and slots > Create lot` and `Create slot`).
4. Record vehicle entry (`Parking sessions > Record vehicle entry`).
5. Checkout session to calculate fee (`Parking sessions > Checkout session`).
6. Navigate to `Payments > MTN MoMo > Initiate payment` and send.
7. Check payment status (`Payments > MTN MoMo > Check payment status`).
8. View receipt (`Payments > MTN MoMo > Get payment receipt`).
9. Run negative test cases in the `Payments > MTN MoMo` folder to verify error validation.

---

## 7. Troubleshooting & Common MTN MoMo Error Codes

| Error Code / Status | Meaning | Resolution |
|---|---|---|
| `401 Unauthorized` | Invalid API user, API key, or expired token | Check `MOMO_API_USER`, `MOMO_API_KEY`, and `MOMO_COLLECTION_SUBSCRIPTION_KEY`. The client auto-refreshes tokens on 401. |
| `404 Not Found` | Reference ID not found on MTN | Verify that the transaction was successfully dispatched to MTN before querying status. |
| `PAYER_NOT_FOUND` | Phone number not registered on MTN MoMo Rwanda | Ensure the customer provided an active MTN Rwanda mobile number formatted as `078...` or `079...`. |
| `NOT_ENOUGH_FUNDS` | Customer has insufficient mobile money balance | Prompt the customer to top up their account or pay using another method. |
| `APPROVAL_REJECTED` | Customer cancelled or entered wrong PIN | Prompt attendant to re-initiate payment if the customer wishes to retry. |
| `TRANSACTION_CANCELLED` | Customer timed out or cancelled the USSD prompt | Re-initiate payment. |
| `PAYMENT_ALREADY_PENDING` | Active transaction already in flight | Poll status using `GET /payments/:id/status` rather than spamming new requests. |
