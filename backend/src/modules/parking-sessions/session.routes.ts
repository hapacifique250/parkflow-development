import { Router } from "express";
import { authenticate, authorize } from "@/middlewares/auth.middleware.js";
import { sessionPhotoRateLimiter } from "@/middlewares/rate-limit.middleware.js";
import { photoUpload } from "@/middlewares/photo-upload.middleware.js";
import * as controller from "./session.controller.js";

const router = Router();

/**
 * @openapi
 * tags:
 *   - name: Parking Sessions
 *     description: Vehicle entry, lookup, checkout, manual completion and cancellation
 *
 * components:
 *   schemas:
 *     ParkingSession:
 *       type: object
 *       properties:
 *         entryPhoto: { $ref: '#/components/schemas/Photo' }
 *         exitPhoto: { $ref: '#/components/schemas/Photo', nullable: true }
 *       example:
 *         id: "5a0f6a74-9d4f-4a7b-9a3e-0d3a8b7c1e11"
 *         ticketNumber: "PKG-20261102-000001"
 *         status: ACTIVE
 *         entryTime: "2026-11-02T08:15:32.000Z"
 *         exitTime: null
 *         elapsedMinutes: 42
 *         durationMinutes: null
 *         amountDue: null
 *         currency: null
 *         entryPhoto: { id: "75b4bff2-6afc-47ac-b9e3-7ac354ca1a1b", url: "https://your-project-ref.supabase.co/storage/v1/object/sign/vehicle-photos/<org>/<lot>/2026/11/06/<uuid>.jpg?token=<jwt>", expiresAt: "2026-11-06T08:30:32.000Z", width: 1600, height: 1200, byteSize: 241873, capturedAt: "2026-11-06T08:15:32.000Z" }
 *         exitPhoto: null
 *         pricingRuleId: null
 *         closeReason: null
 *         lot: { id: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1", name: "Town Centre" }
 *         slot: { id: "7c98b64e-0a56-4221-a4b5-7c34d6ee11b2", slotNumber: "A-001" }
 *         vehicle:
 *           id: "0b7a3c0e-6f61-4a56-8a39-0a1c0f4b3e22"
 *           plateNumber: "RAD 123 A"
 *           plateNumberNormalized: "RAD123A"
 *           vehicleType: CAR
 *           ownerName: "Jean Claude"
 *           ownerPhone: "+250788123456"
 *     SessionVehicle:
 *       type: object
 *       description: |
 *         Vehicle record linked to a session. There is no standalone vehicle endpoint: vehicles are
 *         created automatically by the first entry for a plate (unique per organization) and
 *         reused by later entries.
 *       properties:
 *         id: { type: string, format: uuid }
 *         plateNumber: { type: string, example: "RAD 123 A" }
 *         plateNumberNormalized: { type: string, example: "RAD123A" }
 *         vehicleType: { type: string, enum: [CAR, MOTORCYCLE, TRUCK, OTHER] }
 *         ownerName: { type: string, nullable: true }
 *         ownerPhone: { type: string, nullable: true, example: "+250788123456" }
 *     Photo:
 *       oneOf:
 *         - type: object
 *           required: [id, url, expiresAt, width, height, byteSize, capturedAt]
 *           properties:
 *             id: { type: string, format: uuid }
 *             url: { type: string, format: uri, description: "Short-lived signed URL; never a public URL" }
 *             expiresAt: { type: string, format: date-time }
 *             width: { type: integer }
 *             height: { type: integer }
 *             byteSize: { type: integer }
 *             capturedAt: { type: string, format: date-time }
 *         - type: object
 *           required: [id, deleted]
 *           properties:
 *             id: { type: string, format: uuid }
 *             deleted: { type: boolean, enum: [true] }
 *     ErrorResponse:
 *       type: object
 *       required: [success, error]
 *       properties:
 *         success: { type: boolean, example: false }
 *         error:
 *           type: object
 *           required: [code, message, timestamp]
 *           properties:
 *             code: { type: string }
 *             message: { type: string }
 *             timestamp: { type: string, format: date-time }
 *             details: { type: object, nullable: true }
 */

/**
 * @openapi
 * /api/v1/parking-sessions:
 *   post:
 *     tags: [Parking Sessions]
 *     summary: Record vehicle entry with an evidence photo
 *     description: |
 *       Multipart photo capture only; there is no standalone upload endpoint. The server validates
 *       the bytes as JPEG/PNG/WebP (max PHOTO_MAX_BYTES), strips metadata, auto-rotates, resizes and
 *       re-encodes JPEG. The object is uploaded before the database transaction and signed URLs are
 *       created only after commit. The client MIME type and filename are ignored.
 *
 *       Existing plate normalization, vehicle upsert, fill-only-empty owner details, slot checks,
 *       ticket creation and auditing remain atomic. Idempotency-Key retries for the same slot and
 *       normalized plate return HTTP 200 without processing or uploading the repeated photo.
 *
 *       Attendants may use any lot in their organization, regardless of lot assignment or session
 *       creator.
 *
 *       Example:
 *       ```bash
 *       curl -X POST https://api.example.com/api/v1/parking-sessions -H "Authorization: Bearer <token>" -H "Idempotency-Key: entry-20261106-001" -F "lotId=<lot-uuid>" -F "slotId=<slot-uuid>" -F "plateNumber=RAD 123 A" -F "vehicleType=CAR" -F "ownerName=Jean Claude" -F "ownerPhone=0788123456" -F "photo=@entry.jpg;type=image/jpeg"
 *       ```
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: header
 *         name: Idempotency-Key
 *         required: false
 *         schema: { type: string, minLength: 8, maxLength: 128 }
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [lotId, slotId, plateNumber, vehicleType, photo]
 *             properties:
 *               lotId: { type: string, format: uuid, example: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1" }
 *               slotId: { type: string, format: uuid, example: "7c98b64e-0a56-4221-a4b5-7c34d6ee11b2" }
 *               plateNumber: { type: string, minLength: 1, maxLength: 40, example: "RAD 123 A" }
 *               vehicleType: { type: string, enum: [CAR, MOTORCYCLE, TRUCK], example: CAR }
 *               ownerName: { type: string, maxLength: 160, example: "Jean Claude" }
 *               ownerPhone: { type: string, maxLength: 30, example: "0788123456" }
 *               photo: { type: string, format: binary, description: "JPEG, PNG, or WebP; maximum PHOTO_MAX_BYTES (default 5 MiB)." }
 *           encoding:
 *             photo:
 *               contentType: image/jpeg, image/png, image/webp
 *     responses:
 *       201:
 *         description: New session created
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *             examples:
 *               created:
 *                 value:
 *                   success: true
 *                   data:
 *                     session:
 *                       id: "5a0f6a74-9d4f-4a7b-9a3e-0d3a8b7c1e11"
 *                       ticketNumber: "PKG-20261106-000001"
 *                       status: ACTIVE
 *                       entryTime: "2026-11-06T08:15:32.000Z"
 *                       exitTime: null
 *                       elapsedMinutes: 0
 *                       amountDue: null
 *                       lot: { id: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1", name: "Town Centre" }
 *                       slot: { id: "7c98b64e-0a56-4221-a4b5-7c34d6ee11b2", slotNumber: "A-001" }
 *                       vehicle: { id: "0b7a3c0e-6f61-4a56-8a39-0a1c0f4b3e22", plateNumber: "RAD 123 A", plateNumberNormalized: "RAD123A", vehicleType: CAR, ownerName: "Jean Claude", ownerPhone: "+250788123456" }
 *                       entryPhoto: { id: "75b4bff2-6afc-47ac-b9e3-7ac354ca1a1b", url: "https://your-project-ref.supabase.co/storage/v1/object/sign/vehicle-photos/<org>/<lot>/2026/11/06/<uuid>.jpg?token=<jwt>", expiresAt: "2026-11-06T08:30:32.000Z", width: 1600, height: 1200, byteSize: 241873, capturedAt: "2026-11-06T08:15:32.000Z" }
 *                       exitPhoto: null
 *                     vehicle: { id: "0b7a3c0e-6f61-4a56-8a39-0a1c0f4b3e22", plateNumber: "RAD 123 A", plateNumberNormalized: "RAD123A", vehicleType: CAR, ownerName: "Jean Claude", ownerPhone: "+250788123456" }
 *                     isNewVehicle: true
 *                     vehicleTypeMismatch: false
 *                     qrPayload: "https://app.example.com/s/PKG-20261106-000001"
 *                   message: "Vehicle entry recorded successfully"
 *                   meta: { timestamp: "2026-11-06T08:15:32.000Z" }
 *       200:
 *         description: Idempotent replay; no photo is processed or uploaded
 *         content:
 *           application/json:
 *             examples:
 *               replay:
 *                 value:
 *                   success: true
 *                   data:
 *                     session: { id: "5a0f6a74-9d4f-4a7b-9a3e-0d3a8b7c1e11", status: ACTIVE, entryPhoto: { id: "75b4bff2-6afc-47ac-b9e3-7ac354ca1a1b", url: "https://example.supabase.co/storage/v1/object/sign/private/key?token=<jwt>", expiresAt: "2026-11-06T08:30:32.000Z", width: 1600, height: 1200, byteSize: 241873, capturedAt: "2026-11-06T08:15:32.000Z" }, exitPhoto: null }
 *                     vehicle: { id: "0b7a3c0e-6f61-4a56-8a39-0a1c0f4b3e22", plateNumber: "RAD 123 A", plateNumberNormalized: "RAD123A", vehicleType: CAR, ownerName: "Jean Claude", ownerPhone: "+250788123456" }
 *                     isNewVehicle: true
 *                     vehicleTypeMismatch: false
 *                     qrPayload: "https://app.example.com/s/PKG-20261106-000001"
 *                   message: "Existing parking session returned"
 *                   meta: { timestamp: "2026-11-06T08:15:32.000Z" }
 *       400:
 *         description: Validation, required photo, invalid plate/phone or unsupported vehicle type
 *         content:
 *           application/json:
 *             examples:
 *               missingField: { value: { success: false, error: { code: VALIDATION_FAILED, message: "lotId is required", timestamp: "2026-11-06T08:15:32.000Z", details: [{ field: lotId, message: "lotId is required" }] } } }
 *               missingPhoto: { value: { success: false, error: { code: PHOTO_REQUIRED, message: "photo is required", timestamp: "2026-11-06T08:15:32.000Z" } } }
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             examples:
 *               unauthorized:
 *                 value: { success: false, error: { code: UNAUTHORIZED, message: "Access denied. Unauthorized.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       403:
 *         description: Role is not allowed
 *         content:
 *           application/json:
 *             examples:
 *               forbidden:
 *                 value: { success: false, error: { code: FORBIDDEN, message: "You do not have permission to perform this action.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       404:
 *         description: LOT_NOT_FOUND or SLOT_NOT_FOUND, including inaccessible lots
 *         content:
 *           application/json:
 *             examples:
 *               lotNotFound:
 *                 value: { success: false, error: { code: LOT_NOT_FOUND, message: "Parking lot not found.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *               slotNotFound:
 *                 value: { success: false, error: { code: SLOT_NOT_FOUND, message: "Parking slot not found.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       409:
 *         description: Vehicle already parked, slot unavailable/type mismatch, inactive lot or idempotency conflict
 *         content:
 *           application/json:
 *             examples:
 *               vehicleAlreadyParked:
 *                 value: { success: false, error: { code: VEHICLE_ALREADY_PARKED, message: "Vehicle RAD 123 A already has an open parking session (ticket PKG-20261106-000001, status ACTIVE).", timestamp: "2026-11-06T08:15:32.000Z", details: { sessionId: "5a0f6a74-9d4f-4a7b-9a3e-0d3a8b7c1e11", ticketNumber: "PKG-20261106-000001", status: ACTIVE } } }
 *               idempotencyConflict:
 *                 value: { success: false, error: { code: IDEMPOTENCY_KEY_CONFLICT, message: "This Idempotency-Key was already used for a different request.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       413:
 *         description: PHOTO_TOO_LARGE
 *         content:
 *           application/json:
 *             examples:
 *               tooLarge:
 *                 value: { success: false, error: { code: PHOTO_TOO_LARGE, message: "Photo exceeds the maximum upload size.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       415:
 *         description: PHOTO_TYPE_NOT_ALLOWED or MULTIPART_REQUIRED
 *         content:
 *           application/json:
 *             examples:
 *               wrongType:
 *                 value: { success: false, error: { code: PHOTO_TYPE_NOT_ALLOWED, message: "Photo must be a JPEG, PNG, or WebP image.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *               multipartRequired:
 *                 value: { success: false, error: { code: MULTIPART_REQUIRED, message: "Request must use multipart/form-data.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       422:
 *         description: PHOTO_INVALID_IMAGE
 *         content:
 *           application/json:
 *             examples:
 *               invalidImage:
 *                 value: { success: false, error: { code: PHOTO_INVALID_IMAGE, message: "Photo is unreadable or invalid.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       429:
 *         description: Rate limit exceeded; draft-7 RateLimit headers are returned
 *         headers:
 *           RateLimit:
 *             schema: { type: string }
 *             description: Draft-7 rate limit policy, remaining request count and reset time
 *         content:
 *           application/json:
 *             examples:
 *               rateLimited:
 *                 value: { success: false, error: { code: TOO_MANY_REQUESTS, message: "Too many requests. Please try again later.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             examples:
 *               internal:
 *                 value: { success: false, error: { code: INTERNAL_ERROR, message: "An unexpected error occurred.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       502:
 *         description: STORAGE_UPLOAD_FAILED
 *         content:
 *           application/json:
 *             examples:
 *               storageUploadFailed:
 *                 value: { success: false, error: { code: STORAGE_UPLOAD_FAILED, message: "Photo upload failed.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       503:
 *         description: STORAGE_UNAVAILABLE
 *         content:
 *           application/json:
 *             examples:
 *               storageUnavailable:
 *                 value: { success: false, error: { code: STORAGE_UNAVAILABLE, message: "Photo storage is unavailable.", timestamp: "2026-11-06T08:15:32.000Z" } }
 */
router.post(
  "/",
  authenticate,
  authorize("ATTENDANT", "MANAGER", "PARKING_OWNER"),
  sessionPhotoRateLimiter,
  photoUpload,
  controller.createEntry
);

/**
 * @openapi
 * /api/v1/parking-sessions/active:
 *   get:
 *     tags: [Parking Sessions]
 *     summary: List sessions that still hold a slot
 *     description: Non-terminal sessions (not COMPLETED or CANCELLED), newest first, limited to accessible lots. Attendants can access sessions from any lot in their organization, regardless of lot assignment or session creator. Responses include hasEntryPhoto and hasExitPhoto booleans only; no signed URLs are generated for list results.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: lotId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: pageSize, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Paginated list of sessions }
 *       401: { description: Not authenticated }
 *       403: { description: Forbidden }
 *       404: { description: LOT_NOT_FOUND (lotId outside your organization or role-specific lot scope) }
 */
router.get(
  "/active",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"),
  controller.listActive
);

/**
 * @openapi
 * /api/v1/parking-sessions/search:
 *   get:
 *     tags: [Parking Sessions]
 *     summary: Search sessions by ticket, plate, phone, slot, status or date range
 *     description: |
 *       This is also how you look up a vehicle's history (there is no vehicle endpoint): search by
 *       `plate` without a `status` filter to get every visit of that plate, newest first. Each
 *       result carries the linked vehicle record.
 *
 *       `ticket` is an exact match (case-insensitive), `plate` is a partial match on the normalized
 *       plate (spaces, dashes and case are ignored), `phone` is an exact match on the owner phone
 *       (any local or international format), `slotNumber` is an exact match. `from` / `to` filter on
 *       entry time.
 *
 *       Results include hasEntryPhoto and hasExitPhoto booleans only; no signed URLs are generated
 *       for list results.
 *
 *       Attendants can access sessions from any lot in their organization, regardless of lot
 *       assignment or session creator.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: ticket, schema: { type: string } }
 *       - { in: query, name: plate, schema: { type: string }, description: "Plate number, e.g. RAD123A or 'rad 123 a'" }
 *       - { in: query, name: phone, schema: { type: string } }
 *       - { in: query, name: slotNumber, schema: { type: string } }
 *       - { in: query, name: lotId, schema: { type: string, format: uuid } }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [ACTIVE, EXIT_PENDING, PAYMENT_PENDING, PAYMENT_FAILED, DISPUTED, COMPLETED, CANCELLED] }
 *       - { in: query, name: from, schema: { type: string, format: date-time } }
 *       - { in: query, name: to, schema: { type: string, format: date-time } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: pageSize, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Paginated list of sessions }
 *       400: { description: Validation error, INVALID_PLATE_NUMBER or INVALID_PHONE_NUMBER }
 *       401: { description: Not authenticated }
 *       403: { description: Forbidden }
 */
router.get(
  "/search",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"),
  controller.searchSessions
);

/**
 * @openapi
 * /api/v1/parking-sessions/{id}:
 *   get:
 *     tags: [Parking Sessions]
 *     summary: Get one session with freshly signed photo URLs, amount and status
 *     description: Each call generates new signed URLs using PHOTO_SIGNED_URL_TTL_SECONDS. Tombstoned photos return their id and deleted=true without a URL.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200:
 *         description: Session detail
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: object
 *                   properties:
 *                     session: { $ref: '#/components/schemas/ParkingSession' }
 *       401: { description: Not authenticated }
 *       403: { description: Forbidden }
 *       404: { description: SESSION_NOT_FOUND (also for other organizations or lots outside role scope) }
 */
router.get(
  "/:id",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"),
  controller.getSession
);

/**
 * @openapi
 * /api/v1/parking-sessions/{id}/checkout:
 *   post:
 *     tags: [Parking Sessions]
 *     summary: Capture exit, calculate duration and fee
 *     description: |
 *       Requires multipart/form-data with a single `photo` field (JPEG/PNG/WebP; maximum
 *       PHOTO_MAX_BYTES, default 5 MiB). Bytes are validated, metadata stripped, rotated and resized
 *       before storage. On an ACTIVE session the image is uploaded before the fee/session transaction;
 *       if pricing fails or the transaction rolls back, the new object is discarded. Signed URLs are
 *       generated after commit. For EXIT_PENDING retries the saved summary is returned without upload;
 *       a race that changes status while uploading also discards the duplicate object.
 *
 *       ACTIVE -> EXIT_PENDING stores the server exit time, amount and pricing snapshot. A zero fee
 *       completes the session and releases the slot in the same transaction.
 *
 *       Attendants may check out sessions from any lot in their organization, regardless of lot
 *       assignment or session creator.
 *
 *       Example:
 *       ```bash
 *       curl -X POST https://api.example.com/api/v1/parking-sessions/<session-uuid>/checkout -H "Authorization: Bearer <token>" -F "photo=@exit.jpg;type=image/jpeg"
 *       ```
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [photo]
 *             properties:
 *               photo: { type: string, format: binary, description: "JPEG, PNG, or WebP; maximum PHOTO_MAX_BYTES (default 5 MiB)." }
 *           encoding:
 *             photo:
 *               contentType: image/jpeg, image/png, image/webp
 *     responses:
 *       200:
 *         description: Checkout result, automatic zero-fee completion, or idempotent retry
 *         content:
 *           application/json:
 *             examples:
 *               checkoutStarted:
 *                 value:
 *                   success: true
 *                   data:
 *                     session: { id: "5a0f6a74-9d4f-4a7b-9a3e-0d3a8b7c1e11", status: EXIT_PENDING, entryPhoto: { id: "75b4bff2-6afc-47ac-b9e3-7ac354ca1a1b", url: "https://your-project-ref.supabase.co/storage/v1/object/sign/vehicle-photos/<key>?token=<jwt>", expiresAt: "2026-11-06T08:30:32.000Z", width: 1600, height: 1200, byteSize: 241873, capturedAt: "2026-11-06T08:15:32.000Z" }, exitPhoto: { id: "0aa9c77f-b1fc-42e5-bb83-2f1e947b07c5", url: "https://your-project-ref.supabase.co/storage/v1/object/sign/vehicle-photos/<key>?token=<jwt>", expiresAt: "2026-11-06T08:30:32.000Z", width: 1600, height: 1200, byteSize: 241873, capturedAt: "2026-11-06T09:20:32.000Z" } }
 *                     summary: { ticketNumber: "PKG-20261106-000001", plateNumber: "RAD 123 A", entryTime: "2026-11-06T08:15:32.000Z", exitTime: "2026-11-06T09:20:32.000Z", durationMinutes: 65, amountDue: 1500, currency: RWF, capped: false, breakdown: [], requiresPayment: true }
 *                     autoCompleted: false
 *                   message: "Checkout calculated successfully"
 *                   meta: { timestamp: "2026-11-06T09:20:32.000Z" }
 *               zeroFee:
 *                 value: { success: true, data: { session: { id: "5a0f6a74-9d4f-4a7b-9a3e-0d3a8b7c1e11", status: COMPLETED, entryPhoto: { id: "75b4bff2-6afc-47ac-b9e3-7ac354ca1a1b", url: "https://example.supabase.co/storage/v1/object/sign/private/key?token=<jwt>", expiresAt: "2026-11-06T08:30:32.000Z", width: 1600, height: 1200, byteSize: 241873, capturedAt: "2026-11-06T08:15:32.000Z" }, exitPhoto: { id: "0aa9c77f-b1fc-42e5-bb83-2f1e947b07c5", url: "https://example.supabase.co/storage/v1/object/sign/private/key?token=<jwt>", expiresAt: "2026-11-06T08:30:32.000Z", width: 1600, height: 1200, byteSize: 241873, capturedAt: "2026-11-06T08:20:32.000Z" } }, summary: { ticketNumber: "PKG-20261106-000001", plateNumber: "RAD 123 A", durationMinutes: 5, amountDue: 0, currency: RWF, capped: false, breakdown: [], requiresPayment: false }, autoCompleted: true }, message: "Checkout calculated successfully", meta: { timestamp: "2026-11-06T08:20:32.000Z" } }
 *               replay:
 *                 value: { success: true, data: { session: { id: "5a0f6a74-9d4f-4a7b-9a3e-0d3a8b7c1e11", status: EXIT_PENDING, exitTime: "2026-11-06T09:20:32.000Z", entryPhoto: { id: "75b4bff2-6afc-47ac-b9e3-7ac354ca1a1b", url: "https://example.supabase.co/storage/v1/object/sign/private/key?token=<jwt>", expiresAt: "2026-11-06T08:30:32.000Z", width: 1600, height: 1200, byteSize: 241873, capturedAt: "2026-11-06T08:15:32.000Z" }, exitPhoto: { id: "0aa9c77f-b1fc-42e5-bb83-2f1e947b07c5", url: "https://example.supabase.co/storage/v1/object/sign/private/key?token=<jwt>", expiresAt: "2026-11-06T09:35:32.000Z", width: 1600, height: 1200, byteSize: 241873, capturedAt: "2026-11-06T09:20:32.000Z" } }, summary: { ticketNumber: "PKG-20261106-000001", plateNumber: "RAD 123 A", durationMinutes: 65, amountDue: 1500, currency: RWF, capped: false, breakdown: [], requiresPayment: true }, autoCompleted: false }, message: "Checkout already started", meta: { timestamp: "2026-11-06T09:21:32.000Z" } }
 *       400:
 *         description: VALIDATION_FAILED or PHOTO_REQUIRED
 *         content:
 *           application/json:
 *             examples:
 *               invalidSessionId:
 *                 value: { success: false, error: { code: VALIDATION_FAILED, message: "Invalid session ID format", timestamp: "2026-11-06T08:15:32.000Z" } }
 *               missingPhoto:
 *                 value: { success: false, error: { code: PHOTO_REQUIRED, message: "photo is required", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             examples:
 *               unauthorized:
 *                 value: { success: false, error: { code: UNAUTHORIZED, message: "Access denied. Unauthorized.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       403:
 *         description: Role is not allowed
 *         content:
 *           application/json:
 *             examples:
 *               forbidden:
 *                 value: { success: false, error: { code: FORBIDDEN, message: "You do not have permission to perform this action.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       404:
 *         description: Session or pricing rule not found; no database state changes and uploaded photo is discarded
 *         content:
 *           application/json:
 *             examples:
 *               sessionNotFound:
 *                 value: { success: false, error: { code: SESSION_NOT_FOUND, message: "Parking session not found.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *               pricingRuleNotFound:
 *                 value: { success: false, error: { code: PRICING_RULE_NOT_FOUND, message: "No pricing rule is effective for this lot, vehicle type, and time.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       409:
 *         description: Session is not ACTIVE
 *         content:
 *           application/json:
 *             examples:
 *               invalidTransition:
 *                 value: { success: false, error: { code: INVALID_SESSION_TRANSITION, message: "A session in COMPLETED status cannot be checked out.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       413:
 *         description: PHOTO_TOO_LARGE
 *         content:
 *           application/json:
 *             examples:
 *               tooLarge:
 *                 value: { success: false, error: { code: PHOTO_TOO_LARGE, message: "Photo exceeds the maximum upload size.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       415:
 *         description: PHOTO_TYPE_NOT_ALLOWED or MULTIPART_REQUIRED
 *         content:
 *           application/json:
 *             examples:
 *               wrongType:
 *                 value: { success: false, error: { code: PHOTO_TYPE_NOT_ALLOWED, message: "Photo must be a JPEG, PNG, or WebP image.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *               multipartRequired:
 *                 value: { success: false, error: { code: MULTIPART_REQUIRED, message: "Request must use multipart/form-data.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       422:
 *         description: PHOTO_INVALID_IMAGE
 *         content:
 *           application/json:
 *             examples:
 *               invalidImage:
 *                 value: { success: false, error: { code: PHOTO_INVALID_IMAGE, message: "Photo is unreadable or invalid.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       429:
 *         description: Rate limit exceeded; draft-7 RateLimit headers are returned
 *         headers:
 *           RateLimit:
 *             schema: { type: string }
 *             description: Draft-7 rate limit policy, remaining request count and reset time
 *         content:
 *           application/json:
 *             examples:
 *               rateLimited:
 *                 value: { success: false, error: { code: TOO_MANY_REQUESTS, message: "Too many requests. Please try again later.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             examples:
 *               internal:
 *                 value: { success: false, error: { code: INTERNAL_ERROR, message: "An unexpected error occurred.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       502:
 *         description: STORAGE_UPLOAD_FAILED
 *         content:
 *           application/json:
 *             examples:
 *               uploadFailed:
 *                 value: { success: false, error: { code: STORAGE_UPLOAD_FAILED, message: "Photo upload failed.", timestamp: "2026-11-06T08:15:32.000Z" } }
 *       503:
 *         description: STORAGE_UNAVAILABLE
 *         content:
 *           application/json:
 *             examples:
 *               unavailable:
 *                 value: { success: false, error: { code: STORAGE_UNAVAILABLE, message: "Photo storage is unavailable.", timestamp: "2026-11-06T08:15:32.000Z" } }
 */
router.post(
  "/:id/checkout",
  authenticate,
  authorize("ATTENDANT", "MANAGER", "PARKING_OWNER"),
  sessionPhotoRateLimiter,
  photoUpload,
  controller.checkoutSession
);

/**
 * @openapi
 * /api/v1/parking-sessions/{id}/complete:
 *   post:
 *     tags: [Parking Sessions]
 *     summary: Manually complete a session (payment exception)
 *     description: |
 *       Manager/owner override. Allowed from EXIT_PENDING, PAYMENT_FAILED or DISPUTED, and requires a
 *       reason. Closes the session and releases the slot in one transaction and writes an audit event
 *       flagged `manual: true`. It does not record a payment. A PAYMENT_PENDING session cannot be
 *       completed manually while a provider request is in flight.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [reason]
 *             properties:
 *               reason: { type: string, minLength: 5, example: "Customer paid at head office; receipt 8841" }
 *     responses:
 *       200: { description: Session completed }
 *       400: { description: Validation error (reason too short) }
 *       401: { description: Not authenticated }
 *       403: { description: Requires MANAGER or PARKING_OWNER }
 *       404: { description: SESSION_NOT_FOUND }
 *       409: { description: INVALID_SESSION_TRANSITION }
 */
router.post(
  "/:id/complete",
  authenticate,
  authorize("MANAGER", "PARKING_OWNER"),
  controller.completeSession
);

/**
 * @openapi
 * /api/v1/parking-sessions/{id}/cancel:
 *   post:
 *     tags: [Parking Sessions]
 *     summary: Cancel an invalid or aborted session
 *     description: Manager/owner only; session must be ACTIVE or DISPUTED. Requires a reason. Releases the slot in the same transaction.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [reason]
 *             properties:
 *               reason: { type: string, minLength: 5, example: "Entered with the wrong plate number" }
 *     responses:
 *       200: { description: Session cancelled }
 *       400: { description: Validation error }
 *       401: { description: Not authenticated }
 *       403: { description: Requires MANAGER or PARKING_OWNER }
 *       404: { description: SESSION_NOT_FOUND }
 *       409: { description: INVALID_SESSION_TRANSITION }
 */
router.post(
  "/:id/cancel",
  authenticate,
  authorize("MANAGER", "PARKING_OWNER"),
  controller.cancelSession
);

export default router;
