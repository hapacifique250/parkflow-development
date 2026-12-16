import { Router } from "express";
import { authenticate, authorize } from "@/middlewares/auth.middleware.js";
import * as lotController from "./lot.controller.js";
import * as slotController from "@/modules/slots/slot.controller.js";

const router = Router();

/**
 * @openapi
 * tags:
 *   - name: Lots
 *     description: Parking lots and associated slot management
 */

/**
 * @openapi
 * /api/v1/lots:
 *   get:
 *     tags: [Lots]
 *     summary: List accessible parking lots with slot occupancy counts
 *     description: Owners and attendants see every lot in their organization; SUPER_ADMIN sees all lots. Managers retain their existing lot scope, and cashiers see assigned lots.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of accessible parking lots
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   lots:
 *                     - id: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                       organizationId: "95cecd0c-cb69-42b7-a877-bb8dbce84218"
 *                       name: "Downtown Central Parking"
 *                       address: "KN 4 Ave, Kigali"
 *                       status: "ACTIVE"
 *                       createdAt: "2026-10-28T10:00:00.000Z"
 *                       updatedAt: "2026-10-28T10:00:00.000Z"
 *                       slotCounts:
 *                         total: 50
 *                         available: 35
 *                         occupied: 12
 *                         outOfService: 3
 *                 message: null
 *                 meta:
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: UNAUTHORIZED
 *                   message: Missing, invalid or expired access token
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 */
router.get(
  "/",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER", "SUPER_ADMIN"),
  lotController.listLots
);

/**
 * @openapi
 * /api/v1/lots:
 *   post:
 *     tags: [Lots]
 *     summary: Create a new parking lot
 *     description: Only organization owners can create parking lots.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name:
 *                 type: string
 *                 example: "Downtown Central Parking"
 *               address:
 *                 type: string
 *                 example: "KN 4 Ave, Kigali"
 *               status:
 *                 type: string
 *                 enum: [ACTIVE, INACTIVE]
 *                 default: "ACTIVE"
 *           example:
 *             name: "Downtown Central Parking"
 *             address: "KN 4 Ave, Kigali"
 *     responses:
 *       201:
 *         description: Parking lot created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   lot:
 *                     id: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                     organizationId: "95cecd0c-cb69-42b7-a877-bb8dbce84218"
 *                     name: "Downtown Central Parking"
 *                     address: "KN 4 Ave, Kigali"
 *                     status: "ACTIVE"
 *                     createdAt: "2026-10-28T10:00:00.000Z"
 *                     updatedAt: "2026-10-28T10:00:00.000Z"
 *                 message: "Parking lot created successfully"
 *                 meta:
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       400:
 *         description: Validation failed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: VALIDATION_ERROR
 *                   message: Parking lot name is required
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: UNAUTHORIZED
 *                   message: Missing, invalid or expired access token
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       403:
 *         description: Forbidden - requires PARKING_OWNER role
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: FORBIDDEN
 *                   message: You do not have permission to perform this action.
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 */
router.post(
  "/",
  authenticate,
  authorize("PARKING_OWNER", "SUPER_ADMIN"),
  lotController.createLot
);

/**
 * @openapi
 * /api/v1/lots/{lotId}:
 *   patch:
 *     tags: [Lots]
 *     summary: Update parking lot details or status
 *     description: Deactivating a lot is rejected if it currently contains OCCUPIED slots.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: lotId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: UUID of the parking lot
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string, example: "Updated Lot Name" }
 *               address: { type: string, example: "KN 5 Ave, Kigali" }
 *               status: { type: string, enum: [ACTIVE, INACTIVE] }
 *     responses:
 *       200:
 *         description: Parking lot updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   lot:
 *                     id: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                     organizationId: "95cecd0c-cb69-42b7-a877-bb8dbce84218"
 *                     name: "Downtown Central Parking (Renovated)"
 *                     address: "KN 5 Ave, Kigali"
 *                     status: "ACTIVE"
 *                     createdAt: "2026-10-28T10:00:00.000Z"
 *                     updatedAt: "2026-10-28T10:15:00.000Z"
 *                 message: "Parking lot updated successfully"
 *                 meta:
 *                   timestamp: "2026-10-28T10:15:00.000Z"
 *       400:
 *         description: Cannot deactivate lot while it contains occupied slots or validation failed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: LOT_HAS_OCCUPIED_SLOTS
 *                   message: Cannot deactivate lot while it contains 3 occupied slot(s).
 *                   timestamp: "2026-10-28T10:15:00.000Z"
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: UNAUTHORIZED
 *                   message: Missing, invalid or expired access token
 *                   timestamp: "2026-10-28T10:15:00.000Z"
 *       403:
 *         description: Forbidden - requires PARKING_OWNER role
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: FORBIDDEN
 *                   message: You do not have permission to perform this action.
 *                   timestamp: "2026-10-28T10:15:00.000Z"
 *       404:
 *         description: Parking lot not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: LOT_NOT_FOUND
 *                   message: Parking lot not found or not accessible.
 *                   timestamp: "2026-10-28T10:15:00.000Z"
 */
router.patch(
  "/:lotId",
  authenticate,
  authorize("PARKING_OWNER", "SUPER_ADMIN"),
  lotController.updateLot
);

/**
 * @openapi
 * /api/v1/lots/{lotId}/slots:
 *   get:
 *     tags: [Lots]
 *     summary: List parking slots in a lot with occupancy summary
 *     description: Attendants can view slots in any lot in their organization regardless of assignment. Other roles retain their existing lot scope.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: lotId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [AVAILABLE, OCCUPIED, OUT_OF_SERVICE]
 *       - in: query
 *         name: vehicleType
 *         schema:
 *           type: string
 *           enum: [CAR, MOTORCYCLE, TRUCK, ANY]
 *     responses:
 *       200:
 *         description: Slots retrieved with overall lot summary counts
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   summary:
 *                     total: 50
 *                     available: 35
 *                     occupied: 12
 *                     outOfService: 3
 *                   slots:
 *                     - id: "7c98b64e-0a56-4221-a4b5-7c34d6ee11b2"
 *                       lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                       slotNumber: "A-01"
 *                       vehicleType: "CAR"
 *                       status: "AVAILABLE"
 *                       version: 0
 *                       createdAt: "2026-10-28T10:00:00.000Z"
 *                       updatedAt: "2026-10-28T10:00:00.000Z"
 *                 message: null
 *                 meta:
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: UNAUTHORIZED
 *                   message: Missing, invalid or expired access token
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       404:
 *         description: Lot not found or outside the user's organization or assigned-lot scope
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: LOT_NOT_FOUND
 *                   message: Parking lot not found or not accessible.
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 */
router.get(
  "/:lotId/slots",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER", "SUPER_ADMIN"),
  slotController.listSlots
);

/**
 * @openapi
 * /api/v1/lots/{lotId}/slots:
 *   post:
 *     tags: [Lots]
 *     summary: Create a single parking slot in a lot
 *     description: Only PARKING_OWNER and MANAGER can create slots.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: lotId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [slotNumber]
 *             properties:
 *               slotNumber: { type: string, example: "A-01" }
 *               vehicleType: { type: string, enum: [CAR, MOTORCYCLE, TRUCK, ANY], default: "ANY" }
 *     responses:
 *       201:
 *         description: Slot created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   slot:
 *                     id: "7c98b64e-0a56-4221-a4b5-7c34d6ee11b2"
 *                     lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                     slotNumber: "A-01"
 *                     vehicleType: "CAR"
 *                     status: "AVAILABLE"
 *                     version: 0
 *                     createdAt: "2026-10-28T10:00:00.000Z"
 *                     updatedAt: "2026-10-28T10:00:00.000Z"
 *                 message: "Parking slot created successfully"
 *                 meta:
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       400:
 *         description: Validation failed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: VALIDATION_ERROR
 *                   message: Slot number is required
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: UNAUTHORIZED
 *                   message: Missing, invalid or expired access token
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       403:
 *         description: Forbidden - requires PARKING_OWNER or MANAGER role
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: FORBIDDEN
 *                   message: You do not have permission to perform this action.
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       404:
 *         description: Lot not found or unassigned
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: LOT_NOT_FOUND
 *                   message: Parking lot not found or not assigned to your account.
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       409:
 *         description: Slot number already exists in this lot
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: SLOT_NUMBER_EXISTS
 *                   message: "A slot with number 'A-01' already exists in this lot."
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 */
router.post(
  "/:lotId/slots",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER", "SUPER_ADMIN"),
  slotController.createSlot
);

/**
 * @openapi
 * /api/v1/lots/{lotId}/slots/bulk:
 *   post:
 *     tags: [Lots]
 *     summary: Bulk create parking slots atomically
 *     description: Generates up to 500 slots in a single transaction. If any slot exists, all fail.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: lotId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [start, count]
 *             properties:
 *               prefix: { type: string, example: "A-", default: "" }
 *               start: { type: integer, minimum: 0, example: 1 }
 *               count: { type: integer, minimum: 1, maximum: 500, example: 3 }
 *               padLength: { type: integer, minimum: 1, maximum: 10, example: 2 }
 *               vehicleType: { type: string, enum: [CAR, MOTORCYCLE, TRUCK, ANY], default: "ANY" }
 *     responses:
 *       201:
 *         description: Slots created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   count: 3
 *                   slots:
 *                     - id: "7c98b64e-0a56-4221-a4b5-7c34d6ee11b2"
 *                       lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                       slotNumber: "A-01"
 *                       vehicleType: "CAR"
 *                       status: "AVAILABLE"
 *                       version: 0
 *                       createdAt: "2026-10-28T10:00:00.000Z"
 *                       updatedAt: "2026-10-28T10:00:00.000Z"
 *                     - id: "8d09c75f-1b67-5332-b5c6-8d45e7ff22c3"
 *                       lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                       slotNumber: "A-02"
 *                       vehicleType: "CAR"
 *                       status: "AVAILABLE"
 *                       version: 0
 *                       createdAt: "2026-10-28T10:00:00.000Z"
 *                       updatedAt: "2026-10-28T10:00:00.000Z"
 *                     - id: "9e10d86a-2c78-6443-c6d7-9e56f8aa33d4"
 *                       lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                       slotNumber: "A-03"
 *                       vehicleType: "CAR"
 *                       status: "AVAILABLE"
 *                       version: 0
 *                       createdAt: "2026-10-28T10:00:00.000Z"
 *                       updatedAt: "2026-10-28T10:00:00.000Z"
 *                 message: "Parking slots created successfully"
 *                 meta:
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       400:
 *         description: Validation failed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: VALIDATION_ERROR
 *                   message: Count must be an integer between 1 and 500
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: UNAUTHORIZED
 *                   message: Missing, invalid or expired access token
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       403:
 *         description: Forbidden - requires PARKING_OWNER or MANAGER role
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: FORBIDDEN
 *                   message: You do not have permission to perform this action.
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       404:
 *         description: Lot not found or unassigned
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: LOT_NOT_FOUND
 *                   message: Parking lot not found or not assigned to your account.
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 *       409:
 *         description: One or more slot numbers already exist in this lot
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: SLOT_NUMBER_EXISTS
 *                   message: "One or more slot numbers already exist in this lot: A-01, A-02"
 *                   timestamp: "2026-10-28T10:00:00.000Z"
 */
router.post(
  "/:lotId/slots/bulk",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER", "SUPER_ADMIN"),
  slotController.bulkCreateSlots
);

export default router;
