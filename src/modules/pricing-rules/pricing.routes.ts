import { Router } from "express";
import { authenticate, authorize } from "@/middlewares/auth.middleware.js";
import * as controller from "./pricing.controller.js";

const router = Router();
const staffRoles = ["PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"] as const;

/**
 * @openapi
 * tags:
 *   - name: Pricing Rules
 *     description: Effective-dated parking tariffs and fee previews
 */

/**
 * @openapi
 * /api/v1/lots/{lotId}/pricing-rules:
 *   get:
 *     tags: [Pricing Rules]
 *     summary: List pricing rules for a lot
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: lotId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: vehicleType
 *         schema: { type: string, enum: [CAR, MOTORCYCLE, TRUCK, ANY] }
 *       - in: query
 *         name: active
 *         schema: { type: string, enum: ["true", "false"] }
 *     responses:
 *       200:
 *         description: Pricing rule history
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   rules:
 *                     - id: "9b68b51e-54fd-4c5a-8dc1-99ef9d170001"
 *                       organizationId: "95cecd0c-cb69-42b7-a877-bb8dbce84218"
 *                       lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                       vehicleType: "CAR"
 *                       gracePeriodMinutes: 10
 *                       firstBlockMinutes: 60
 *                       firstBlockPrice: 1000
 *                       additionalBlockMinutes: 60
 *                       additionalBlockPrice: 500
 *                       dailyMaxPrice: 5000
 *                       currency: "RWF"
 *                       effectiveFrom: "2026-10-01T00:00:00.000Z"
 *                       effectiveTo: null
 *                       status: "ACTIVE"
 *                       version: 1
 *                       createdBy: "3ad5605f-b1e1-4ae3-aa3d-06e3a9d50001"
 *                       createdAt: "2026-10-01T00:00:00.000Z"
 *                 meta:
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 *       404:
 *         description: Lot not found or inaccessible
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: LOT_NOT_FOUND
 *                   message: Parking lot not found.
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 */
router.get(
  "/lots/:lotId/pricing-rules",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER"),
  controller.listRules
);

/**
 * @openapi
 * /api/v1/lots/{lotId}/pricing-rules/current:
 *   get:
 *     tags: [Pricing Rules]
 *     summary: Resolve the currently effective rule for a vehicle type
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: lotId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: vehicleType
 *         required: true
 *         schema: { type: string, enum: [CAR, MOTORCYCLE, TRUCK] }
 *     responses:
 *       200:
 *         description: Resolved pricing rule
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   rule:
 *                     id: "9b68b51e-54fd-4c5a-8dc1-99ef9d170001"
 *                     organizationId: "95cecd0c-cb69-42b7-a877-bb8dbce84218"
 *                     lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                     vehicleType: "CAR"
 *                     gracePeriodMinutes: 10
 *                     firstBlockMinutes: 60
 *                     firstBlockPrice: 1000
 *                     additionalBlockMinutes: 60
 *                     additionalBlockPrice: 500
 *                     dailyMaxPrice: 5000
 *                     currency: "RWF"
 *                     effectiveFrom: "2026-10-01T00:00:00.000Z"
 *                     effectiveTo: null
 *                     status: "ACTIVE"
 *                     version: 1
 *                     createdBy: "3ad5605f-b1e1-4ae3-aa3d-06e3a9d50001"
 *                     createdAt: "2026-10-01T00:00:00.000Z"
 *                 meta:
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 *       404:
 *         description: Rule not found or lot inaccessible
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: PRICING_RULE_NOT_FOUND
 *                   message: No pricing rule is effective for this lot, vehicle type, and time.
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 */
router.get(
  "/lots/:lotId/pricing-rules/current",
  authenticate,
  authorize(...staffRoles),
  controller.getCurrentRule
);

/**
 * @openapi
 * /api/v1/lots/{lotId}/pricing-rules:
 *   post:
 *     tags: [Pricing Rules]
 *     summary: Create an effective-dated pricing rule
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: lotId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [vehicleType, firstBlockMinutes, firstBlockPrice, additionalBlockMinutes, additionalBlockPrice, effectiveFrom]
 *             properties:
 *               vehicleType: { type: string, enum: [CAR, MOTORCYCLE, TRUCK, ANY] }
 *               gracePeriodMinutes: { type: integer, minimum: 0, default: 0 }
 *               firstBlockMinutes: { type: integer, minimum: 1 }
 *               firstBlockPrice: { type: integer, minimum: 0 }
 *               additionalBlockMinutes: { type: integer, minimum: 1 }
 *               additionalBlockPrice: { type: integer, minimum: 0 }
 *               dailyMaxPrice: { type: integer, nullable: true }
 *               effectiveFrom: { type: string, format: date-time }
 *     responses:
 *       201:
 *         description: Rule created
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   rule:
 *                     id: "9b68b51e-54fd-4c5a-8dc1-99ef9d170001"
 *                     organizationId: "95cecd0c-cb69-42b7-a877-bb8dbce84218"
 *                     lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                     vehicleType: "CAR"
 *                     gracePeriodMinutes: 10
 *                     firstBlockMinutes: 60
 *                     firstBlockPrice: 1000
 *                     additionalBlockMinutes: 60
 *                     additionalBlockPrice: 500
 *                     dailyMaxPrice: 5000
 *                     currency: "RWF"
 *                     effectiveFrom: "2026-10-29T10:00:00.000Z"
 *                     effectiveTo: null
 *                     status: "ACTIVE"
 *                     version: 1
 *                     createdBy: "3ad5605f-b1e1-4ae3-aa3d-06e3a9d50001"
 *                     createdAt: "2026-10-29T10:00:00.000Z"
 *                 message: "Pricing rule created successfully"
 *                 meta:
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 *       409:
 *         description: Overlapping active rule
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: PRICING_RULE_OVERLAP
 *                   message: An active pricing rule already overlaps this effective window.
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 */
router.post(
  "/lots/:lotId/pricing-rules",
  authenticate,
  authorize("PARKING_OWNER"),
  controller.createRule
);

/**
 * @openapi
 * /api/v1/pricing-rules/{id}/replace:
 *   post:
 *     tags: [Pricing Rules]
 *     summary: Close a rule and create its next immutable version
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [vehicleType, firstBlockMinutes, firstBlockPrice, additionalBlockMinutes, additionalBlockPrice, effectiveFrom]
 *             properties:
 *               vehicleType: { type: string, enum: [CAR, MOTORCYCLE, TRUCK, ANY] }
 *               gracePeriodMinutes: { type: integer, minimum: 0 }
 *               firstBlockMinutes: { type: integer, minimum: 1 }
 *               firstBlockPrice: { type: integer, minimum: 0 }
 *               additionalBlockMinutes: { type: integer, minimum: 1 }
 *               additionalBlockPrice: { type: integer, minimum: 0 }
 *               dailyMaxPrice: { type: integer, nullable: true }
 *               effectiveFrom: { type: string, format: date-time }
 *     responses:
 *       201:
 *         description: New immutable version created
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   rule:
 *                     id: "f47fbf7d-0653-4e15-8b10-a81c1bdc0002"
 *                     organizationId: "95cecd0c-cb69-42b7-a877-bb8dbce84218"
 *                     lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                     vehicleType: "CAR"
 *                     gracePeriodMinutes: 10
 *                     firstBlockMinutes: 60
 *                     firstBlockPrice: 1500
 *                     additionalBlockMinutes: 60
 *                     additionalBlockPrice: 700
 *                     dailyMaxPrice: 6000
 *                     currency: "RWF"
 *                     effectiveFrom: "2026-11-01T00:00:00.000Z"
 *                     effectiveTo: null
 *                     status: "ACTIVE"
 *                     version: 2
 *                     createdBy: "3ad5605f-b1e1-4ae3-aa3d-06e3a9d50001"
 *                     createdAt: "2026-10-29T10:00:00.000Z"
 *                 message: "Pricing rule version created successfully"
 *                 meta:
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 *       409:
 *         description: Overlapping active rule
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: PRICING_RULE_OVERLAP
 *                   message: An active pricing rule already overlaps this effective window.
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 */
router.post(
  "/pricing-rules/:id/replace",
  authenticate,
  authorize("PARKING_OWNER"),
  controller.replaceRule
);

/**
 * @openapi
 * /api/v1/pricing-rules/{id}/deactivate:
 *   patch:
 *     tags: [Pricing Rules]
 *     summary: Deactivate an unused pricing rule
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Rule deactivated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   rule:
 *                     id: "9b68b51e-54fd-4c5a-8dc1-99ef9d170001"
 *                     organizationId: "95cecd0c-cb69-42b7-a877-bb8dbce84218"
 *                     lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1"
 *                     vehicleType: "CAR"
 *                     gracePeriodMinutes: 10
 *                     firstBlockMinutes: 60
 *                     firstBlockPrice: 1000
 *                     additionalBlockMinutes: 60
 *                     additionalBlockPrice: 500
 *                     dailyMaxPrice: 5000
 *                     currency: "RWF"
 *                     effectiveFrom: "2026-10-01T00:00:00.000Z"
 *                     effectiveTo: "2026-10-29T10:00:00.000Z"
 *                     status: "INACTIVE"
 *                     version: 1
 *                     createdBy: "3ad5605f-b1e1-4ae3-aa3d-06e3a9d50001"
 *                     createdAt: "2026-10-01T00:00:00.000Z"
 *                 message: "Pricing rule deactivated successfully"
 *                 meta:
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 *       409:
 *         description: Rule has been used by a fee calculation
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: PRICING_RULE_USED
 *                   message: A pricing rule used by a parking session cannot be deactivated.
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 */
router.patch(
  "/pricing-rules/:id/deactivate",
  authenticate,
  authorize("PARKING_OWNER"),
  controller.deactivateRule
);

/**
 * @openapi
 * /api/v1/lots/{lotId}/pricing-rules/preview:
 *   post:
 *     tags: [Pricing Rules]
 *     summary: Preview a fee without persisting a pricing or usage change
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: lotId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [vehicleType, entryTime, exitTime]
 *             properties:
 *               vehicleType: { type: string, enum: [CAR, MOTORCYCLE, TRUCK] }
 *               entryTime: { type: string, format: date-time }
 *               exitTime: { type: string, format: date-time }
 *     responses:
 *       200:
 *         description: Calculated fee and pricing snapshot
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   fee:
 *                     durationMinutes: 65
 *                     billableMinutes: 65
 *                     blocks: 2
 *                     amount: 1500
 *                     breakdown:
 *                       - period: 1
 *                         durationMinutes: 65
 *                         blocks: 2
 *                         uncappedAmount: 1500
 *                         amount: 1500
 *                         capped: false
 *                     capped: false
 *                     pricingSnapshot:
 *                       ruleId: "9b68b51e-54fd-4c5a-8dc1-99ef9d170001"
 *                       version: 1
 *                       vehicleType: "CAR"
 *                       gracePeriodMinutes: 10
 *                       firstBlockMinutes: 60
 *                       firstBlockPrice: 1000
 *                       additionalBlockMinutes: 60
 *                       additionalBlockPrice: 500
 *                       dailyMaxPrice: 5000
 *                       currency: "RWF"
 *                       effectiveFrom: "2026-10-01T00:00:00.000Z"
 *                       effectiveTo: null
 *                 meta:
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 *       404:
 *         description: Rule not found or lot inaccessible
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: PRICING_RULE_NOT_FOUND
 *                   message: No pricing rule is effective for this lot, vehicle type, and time.
 *                   timestamp: "2026-10-29T10:00:00.000Z"
 */
router.post(
  "/lots/:lotId/pricing-rules/preview",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER"),
  controller.previewFee
);

export default router;
