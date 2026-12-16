# ParkFlow Backend Postman Guide

Import [`parkflow-backend.postman_collection.json`](./parkflow-backend.postman_collection.json) into Postman to try the API endpoints currently implemented by this service.

## Setup

1. Start the backend and its configured database. With the default local setup, the API base URL is `http://localhost:3000`.
2. In Postman, open the imported **ParkFlow Backend API** collection and set its `baseUrl` collection variable if your server uses a different host or port. Do not add a trailing slash.
3. Send **Register organization owner** if public registration is enabled, or **Login** with an existing account. Successful responses save `accessToken` and `refreshToken`; protected requests use `accessToken` automatically. Logging in or registering clears IDs left over from a previous account.
4. In **Lots and slots**, send **Create lot** or **List accessible lots** first. The responses save `lotId` (the first accessible lot is selected from the list). Then create a slot or list existing slots to populate `slotId`.
5. In **Parking sessions**, send **Record vehicle entry** with an available `slotId` and a configured lot. In its `photo` form-data field, select the entry image from your computer. The response saves `sessionId` for lookup, checkout, completion, and cancellation requests. Checkout requires an effective pricing rule for the lot and vehicle type; select the exit image in its `photo` field.
6. For **Vehicles**, **Create or find vehicle** saves `vehicleId`. For **Pricing rules**, create a rule in a lot you own before previewing, replacing, or deactivating it; rule IDs are saved automatically.
7. Requests containing an unset URL, body, or required-token Postman variable are skipped with a message in the Postman Console instead of being sent with empty values. Open **View > Show Postman Console** to see the variable that needs to be set. You can also set IDs manually in the collection variables.

The collection uses a Postman **collection variable**, not a separate environment. Keep tokens private and clear them when finished, especially when using a shared Postman workspace.

## Endpoints

| Method | Path | Authentication | Purpose |
| --- | --- | --- | --- |
| GET | `/` | Public | Root service status |
| GET | `/health` | Public | Health check |
| POST | `/api/v1/auth/register` | Public* | Create an organization and owner |
| POST | `/api/v1/auth/login` | Public | Sign in with email or phone |
| POST | `/api/v1/auth/refresh` | Refresh token | Rotate the refresh token and issue a fresh pair |
| POST | `/api/v1/auth/logout` | Refresh token | Revoke one device session |
| POST | `/api/v1/auth/logout-all` | Bearer access token | Revoke all user sessions |
| GET | `/api/v1/auth/me` | Bearer access token | Get the current user and organization |
| POST | `/api/v1/auth/change-password` | Bearer access token | Change password and revoke other sessions |
| POST | `/api/v1/auth/forgot-password` | Public | Request a password-reset email |
| POST | `/api/v1/auth/reset-password` | Reset token | Set a password using the emailed token |
| POST | `/api/v1/auth/staff` | Owner or manager bearer token | Create an allowed staff account |
| GET | `/api/v1/lots` | Bearer token | List accessible lots and slot occupancy counts |
| POST | `/api/v1/lots` | Owner bearer token | Create a parking lot |
| PATCH | `/api/v1/lots/{lotId}` | Owner bearer token | Update a parking lot |
| GET | `/api/v1/lots/{lotId}/slots` | Bearer token | List lot slots and occupancy summary; optionally filter by status or vehicle type |
| POST | `/api/v1/lots/{lotId}/slots` | Owner or manager bearer token | Create one parking slot |
| POST | `/api/v1/lots/{lotId}/slots/bulk` | Owner or manager bearer token | Create up to 500 slots atomically |
| PATCH | `/api/v1/slots/{slotId}` | Owner or manager bearer token | Update a slot; manual status changes are limited to AVAILABLE and OUT_OF_SERVICE |
| DELETE | `/api/v1/slots/{slotId}` | Owner bearer token | Delete a slot that is not occupied and has no session history |
| GET | `/api/v1/vehicles?plate=&phone=&page=&pageSize=` | Staff bearer token | Search tenant vehicles by partial normalized plate or exact normalized phone |
| GET | `/api/v1/vehicles/{id}` | Staff bearer token | Get a vehicle in the authenticated organization |
| POST | `/api/v1/vehicles` | Attendant, manager, or owner bearer token | Find or create a vehicle by normalized plate |
| PATCH | `/api/v1/vehicles/{id}` | Manager or owner bearer token | Update vehicle owner details or type |
| POST | `/api/v1/parking-sessions` | Attendant, manager, or owner bearer token | Record a vehicle entry and reserve a slot |
| GET | `/api/v1/parking-sessions/active` | Staff bearer token | List active sessions in accessible lots |
| GET | `/api/v1/parking-sessions/search` | Staff bearer token | Search sessions by ticket, plate, phone, slot, status, lot, or entry-time range |
| GET | `/api/v1/parking-sessions/{id}` | Staff bearer token | Get session details |
| POST | `/api/v1/parking-sessions/{id}/checkout` | Attendant, manager, or owner bearer token | Capture exit and calculate the parking fee |
| POST | `/api/v1/parking-sessions/{id}/complete` | Manager or owner bearer token | Manually complete a session with a reason |
| POST | `/api/v1/parking-sessions/{id}/cancel` | Manager or owner bearer token | Cancel an active or disputed session with a reason |
| GET | `/api/v1/lots/{lotId}/pricing-rules` | Manager or owner bearer token | List pricing history, optionally filtered by vehicle type and active status |
| GET | `/api/v1/lots/{lotId}/pricing-rules/current?vehicleType=` | Lot-access staff bearer token | Resolve the effective rule; exact vehicle type takes precedence over ANY |
| POST | `/api/v1/lots/{lotId}/pricing-rules` | Owner bearer token | Create an effective-dated pricing rule |
| POST | `/api/v1/pricing-rules/{id}/replace` | Owner bearer token | Close a rule and create a new immutable version |
| PATCH | `/api/v1/pricing-rules/{id}/deactivate` | Owner bearer token | Deactivate a rule not yet used by a parking session |
| POST | `/api/v1/lots/{lotId}/pricing-rules/preview` | Manager or owner bearer token | Calculate a fee without persisting it |
| POST | `/api/v1/payments/mtn-momo/initiate` | Staff bearer token | Initiate an MTN Mobile Money payment for an EXIT_PENDING session |
| GET | `/api/v1/payments/{paymentId}/status` | Staff bearer token | Query status from MTN MoMo API; completes session & releases slot on success |
| GET | `/api/v1/payments/my-payments?page=&pageSize=` | Staff bearer token | Get paginated list of payments initiated by current user |
| GET | `/api/v1/payments/{paymentId}` | Staff bearer token | Get payment details by ID |
| GET | `/api/v1/payments/{paymentId}/receipt` | Staff bearer token | Get official receipt for a completed payment |
| POST | `/api/v1/payments/webhooks/mtn-momo` | Public (MTN callback) | Handle MTN transaction notification with direct verification check |

The collection stores the latest created lot, slot, vehicle, pricing rule, parking session, and payment IDs in `lotId`, `slotId`, `vehicleId`, `pricingRuleId`, `sessionId`, `paymentId`, and `referenceId`. Pricing create/replace requests supply effective timestamps automatically; preview supplies an entry time shortly after now and an exit 65 minutes later. Slot numbers must be unique within their lot. Bulk creation rolls back if any generated number already exists.

\* Registration is controlled by the server's `ALLOW_PUBLIC_REGISTRATION` setting.

## Authentication flow

- Access tokens are short-lived JWTs; send them as `Authorization: Bearer <accessToken>`. The collection attaches the saved access token automatically to protected requests.
- Login returns tokens only. Use **Current user** to fetch the authenticated user's profile and organization.
- Refresh tokens are single-use. Send the current `refreshToken` to **Refresh tokens**; Postman's collection script replaces both saved tokens with the returned pair. Do not retry a refresh request with the old token: token reuse revokes that session.
- **Logout this device** requires the current refresh token. **Logout all devices** requires the access token.
- Password reset tokens arrive in the reset link sent by email. Copy the token into the collection's `resetToken` variable, then send **Reset password**. Password reset revokes all sessions; log in again.

## Request and response conventions

Send JSON request bodies with `Content-Type: application/json`. Parking-session entry and checkout requests instead use `multipart/form-data` with a `photo` file field; select a JPEG, PNG, or WebP image within the configured upload-size limit (5 MiB by default). Leave the `Content-Type` header unset so Postman can add the multipart boundary. Successful API responses use the shape:

```json
{
  "success": true,
  "data": {},
  "message": "Optional message",
  "meta": {
    "timestamp": "2026-10-26T09:00:00.000Z"
  }
}
```

Errors use `success: false` and an `error` object containing a code, message, and timestamp. The same JSON error envelope is returned for unknown routes and malformed JSON; stack traces are not included in responses. Root and health-check responses use the success envelope too. Validation failures return HTTP 400. Duplicate email/phone values return 409; missing or invalid credentials/tokens return 401; disabled registration, blocked accounts, and role restrictions may return 403; throttling or account lockout may return 429.

Passwords must be 8-64 characters and contain at least one letter and one number. Registration needs `organizationName`, `name`, `email`, and `password`; `phone` is optional. Staff creation requires `name`, `password`, and `role`, plus at least one of `email` or `phone`. Allowed staff roles are `MANAGER`, `ATTENDANT`, and `CASHIER`, subject to the creator's role.

## API reference

The running service also exposes Swagger UI at `/api/documentation`.
