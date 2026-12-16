import { Router } from "express";
import { authenticate, authorize } from "@/middlewares/auth.middleware.js";
import * as controller from "./payment.controller.js";

const router = Router();

const STAFF_ROLES = ["PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"] as const;

/**
 * @openapi
 * tags:
 *   - name: Payments
 *     description: MTN Mobile Money Rwanda payment integration, status verification, receipts, and webhooks
 *
 * components:
 *   schemas:
 *     Payment:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         organizationId:
 *           type: string
 *           format: uuid
 *         parkingSessionId:
 *           type: string
 *           format: uuid
 *         userId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         amount:
 *           type: integer
 *           description: Amount in Rwandan Francs (RWF)
 *           example: 1000
 *         currency:
 *           type: string
 *           example: RWF
 *         provider:
 *           type: string
 *           enum: [MTN_MOMO]
 *         providerReference:
 *           type: string
 *           description: Unique transaction reference sent to MTN (UUID v4)
 *         externalTransactionId:
 *           type: string
 *           nullable: true
 *           description: Financial transaction ID assigned by MTN
 *         phoneNumber:
 *           type: string
 *           example: "+250788123456"
 *         maskedPhone:
 *           type: string
 *           example: "+25078***3456"
 *         status:
 *           type: string
 *           enum: [PENDING, SUCCESSFUL, FAILED, CANCELLED, EXPIRED]
 *         failureReason:
 *           type: string
 *           nullable: true
 *         initiatedAt:
 *           type: string
 *           format: date-time
 *         completedAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *
 *     PaymentReceipt:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         organizationId:
 *           type: string
 *           format: uuid
 *         paymentId:
 *           type: string
 *           format: uuid
 *         parkingSessionId:
 *           type: string
 *           format: uuid
 *         receiptNumber:
 *           type: string
 *           example: "REC-20261110-A1B2C3"
 *         amount:
 *           type: integer
 *           example: 1000
 *         currency:
 *           type: string
 *           example: RWF
 *         provider:
 *           type: string
 *           example: MTN_MOMO
 *         payerPhone:
 *           type: string
 *           example: "+250788123456"
 *         maskedPhone:
 *           type: string
 *           example: "+25078***3456"
 *         transactionReference:
 *           type: string
 *         issuedAt:
 *           type: string
 *           format: date-time
 *         metadata:
 *           type: object
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *
 *     InitiatePaymentRequest:
 *       type: object
 *       required:
 *         - parkingSessionId
 *         - phoneNumber
 *       properties:
 *         parkingSessionId:
 *           type: string
 *           format: uuid
 *           description: ID of an EXIT_PENDING parking session
 *         phoneNumber:
 *           type: string
 *           example: "0788123456"
 *           description: Rwandan mobile number (MTN MoMo)
 *         payerMessage:
 *           type: string
 *           maxLength: 100
 *           description: Optional message to show on the customer handset
 */

/**
 * @openapi
 * /payments/mtn-momo/initiate:
 *   post:
 *     tags: [Payments]
 *     summary: Initiate MTN Mobile Money payment for a parking session
 *     description: |
 *       Initiates a RequestToPay on the MTN Collections API.
 *       The parking session must be in EXIT_PENDING status (checked out).
 *       The amount is determined exclusively by the backend calculation and cannot be overridden by the client.
 *       Transitions the session from EXIT_PENDING to PAYMENT_PENDING.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/InitiatePaymentRequest'
 *     responses:
 *       201:
 *         description: Payment initiated successfully; USSD prompt dispatched to customer
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/Payment' }
 *                 message: { type: string }
 *                 meta: { type: object }
 *       400:
 *         description: Validation failed or session not payable
 *       404:
 *         description: Session not found
 *       409:
 *         description: Payment already pending or session already completed
 *       502:
 *         description: MTN MoMo provider unavailable or API error
 */
router.post(
  "/mtn-momo/initiate",
  authenticate,
  authorize(...STAFF_ROLES),
  controller.initiatePayment
);

/**
 * @openapi
 * /payments/my-payments:
 *   get:
 *     tags: [Payments]
 *     summary: List payments initiated by the authenticated user
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, default: 10 }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [PENDING, SUCCESSFUL, FAILED, CANCELLED, EXPIRED] }
 *     responses:
 *       200:
 *         description: Paginated payment history
 */
router.get(
  "/my-payments",
  authenticate,
  authorize(...STAFF_ROLES),
  controller.getMyPayments
);

/**
 * @openapi
 * /payments/{paymentId}/status:
 *   get:
 *     tags: [Payments]
 *     summary: Verify payment status against MTN MoMo Collections API
 *     description: |
 *       If the payment is currently PENDING, this endpoint queries MTN MoMo's RequestToPay status endpoint.
 *       If verified as SUCCESSFUL, the payment is marked SUCCESSFUL, a receipt is created,
 *       and the parking session is marked COMPLETED (releasing the parking slot) in a single database transaction.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: paymentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Current payment status and receipt if completed
 *       404:
 *         description: Payment record not found
 *       502:
 *         description: MTN MoMo service unavailable
 */
router.get(
  "/:paymentId/status",
  authenticate,
  authorize(...STAFF_ROLES),
  controller.getPaymentStatus
);

/**
 * @openapi
 * /payments/{paymentId}/receipt:
 *   get:
 *     tags: [Payments]
 *     summary: Get payment receipt
 *     description: Retrieves the official receipt for a completed parking payment.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: paymentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Payment receipt details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/PaymentReceipt' }
 *       404:
 *         description: Receipt not found
 */
router.get(
  "/:paymentId/receipt",
  authenticate,
  authorize(...STAFF_ROLES),
  controller.getReceipt
);

/**
 * @openapi
 * /payments/{paymentId}:
 *   get:
 *     tags: [Payments]
 *     summary: Get payment details by ID
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: paymentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Payment details
 *       404:
 *         description: Payment not found
 */
router.get(
  "/:paymentId",
  authenticate,
  authorize(...STAFF_ROLES),
  controller.getPayment
);

/**
 * @openapi
 * /payments/webhooks/mtn-momo:
 *   post:
 *     tags: [Payments]
 *     summary: MTN Mobile Money webhook handler
 *     description: |
 *       Processes asynchronous transaction notifications from MTN MoMo.
 *       To ensure security and authenticity, this endpoint always performs a direct
 *       status check against the MTN MoMo API before updating payment or session state.
 *     responses:
 *       200:
 *         description: Webhook received and processed
 */
router.post("/webhooks/mtn-momo", controller.handleMomoWebhook);

export default router;
