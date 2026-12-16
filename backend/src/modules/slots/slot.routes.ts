import { Router } from "express";
import { authenticate, authorize } from "@/middlewares/auth.middleware.js";
import * as controller from "./slot.controller.js";

const router = Router();

/**
 * @openapi
 * tags:
 *   - name: Slots
 *     description: Direct slot-level maintenance, manual status changes, and deletion
 */

/**
 * @openapi
 * /api/v1/slots/{slotId}:
 *   patch:
 *     tags: [Slots]
 *     summary: Update slot number, vehicle type, or manual status
 *     description: |
 *       - Only AVAILABLE <-> OUT_OF_SERVICE transitions can be set manually.
 *       - OCCUPIED status is reserved for the parking session engine.
 *       - An OCCUPIED slot cannot be modified.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: slotId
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
 *             properties:
 *               slotNumber: { type: string, example: "A-01-REVISED" }
 *               vehicleType: { type: string, enum: [CAR, MOTORCYCLE, TRUCK, ANY], example: "CAR" }
 *               status: { type: string, enum: [AVAILABLE, OUT_OF_SERVICE], example: "OUT_OF_SERVICE" }
 *     responses:
 *       200:
 *         description: Slot updated successfully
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
 *                     slotNumber: "A-01-REVISED"
 *                     vehicleType: "CAR"
 *                     status: "OUT_OF_SERVICE"
 *                     version: 1
 *                     createdAt: "2026-10-28T10:00:00.000Z"
 *                     updatedAt: "2026-10-28T10:30:00.000Z"
 *                 message: "Parking slot updated successfully"
 *                 meta:
 *                   timestamp: "2026-10-28T10:30:00.000Z"
 *       400:
 *         description: Slot is occupied or invalid status transition requested
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: SLOT_OCCUPIED
 *                   message: Slot is currently occupied and cannot be modified.
 *                   timestamp: "2026-10-28T10:30:00.000Z"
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
 *                   timestamp: "2026-10-28T10:30:00.000Z"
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
 *                   timestamp: "2026-10-28T10:30:00.000Z"
 *       404:
 *         description: Slot not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: SLOT_NOT_FOUND
 *                   message: Slot not found or not accessible.
 *                   timestamp: "2026-10-28T10:30:00.000Z"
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
 *                   message: A slot with this number already exists in this lot.
 *                   timestamp: "2026-10-28T10:30:00.000Z"
 */
router.patch(
  "/:slotId",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER", "SUPER_ADMIN"),
  controller.updateSlot
);

/**
 * @openapi
 * /api/v1/slots/{slotId}:
 *   delete:
 *     tags: [Slots]
 *     summary: Hard delete a parking slot
 *     description: |
 *       - Only PARKING_OWNER can delete slots.
 *       - An OCCUPIED slot cannot be deleted.
 *       - Slots with historical parking sessions cannot be deleted.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: slotId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Parking slot deleted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data: null
 *                 message: Parking slot deleted successfully
 *                 meta:
 *                   timestamp: "2026-10-28T10:45:00.000Z"
 *       400:
 *         description: Slot is occupied or has session history
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: SLOT_OCCUPIED
 *                   message: Cannot delete slot because it is currently occupied.
 *                   timestamp: "2026-10-28T10:45:00.000Z"
 *       403:
 *         description: Forbidden - requires PARKING_OWNER
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: FORBIDDEN
 *                   message: You do not have permission to perform this action.
 *                   timestamp: "2026-10-28T10:45:00.000Z"
 *       404:
 *         description: Slot not found
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: SLOT_NOT_FOUND
 *                   message: Slot not found or not accessible.
 *                   timestamp: "2026-10-28T10:45:00.000Z"
 */
router.delete(
  "/:slotId",
  authenticate,
  authorize("PARKING_OWNER", "SUPER_ADMIN"),
  controller.deleteSlot
);

export default router;
