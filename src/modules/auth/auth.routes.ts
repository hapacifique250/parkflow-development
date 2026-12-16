import { Router } from "express";
import { authenticate, authorize } from "@/middlewares/auth.middleware.js";
import {
  credentialsRateLimiter,
  sensitiveActionRateLimiter,
} from "@/middlewares/rate-limit.middleware.js";
import * as controller from "./auth.controller.js";

const router = Router();

/**
 * @openapi
 * tags:
 *   - name: Auth
 *     description: Registration, sessions, passwords and staff accounts
 */

/**
 * @openapi
 * /api/v1/auth/register:
 *   post:
 *     tags: [Auth]
 *     summary: Create an organization and its owner account
 *     description: Disabled when ALLOW_PUBLIC_REGISTRATION=false.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [organizationName, name, email, password]
 *             properties:
 *               organizationName: { type: string, example: Kigali City Parking Ltd }
 *               name: { type: string, example: Jean Mugabo }
 *               email: { type: string, format: email, example: owner@kcp.rw }
 *               phone: { type: string, example: "0788123456" }
 *               password: { type: string, minLength: 8, example: Parking2026 }
 *     responses:
 *       201:
 *         description: Account created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   user:
 *                     id: "usr_01J8KCP001"
 *                     name: Jean Mugabo
 *                     email: owner@kcp.rw
 *                     phone: "+250788123456"
 *                     role: PARKING_OWNER
 *                     status: ACTIVE
 *                     organizationId: "org_01J8KCP001"
 *                     organization:
 *                       id: "org_01J8KCP001"
 *                       name: Kigali City Parking Ltd
 *                       status: ACTIVE
 *                       currency: RWF
 *                     lastLoginAt: "2026-10-28T03:00:00.000Z"
 *                     createdAt: "2026-10-28T03:00:00.000Z"
 *                   tokens:
 *                     accessToken: "eyJhbGciOiJIUzI1NiJ9.example-access-token"
 *                     refreshToken: "example-refresh-token-value"
 *                     tokenType: Bearer
 *                     expiresIn: 900
 *                 message: Account created successfully
 *                 meta:
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *       400:
 *         description: Validation failed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: VALIDATION_FAILED
 *                   message: Invalid email address
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *                   details:
 *                     - field: email
 *                       message: Invalid email address
 *       409:
 *         description: Email or phone already in use
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: EMAIL_ALREADY_EXISTS
 *                   message: An account with this email already exists.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 */
router.post("/register", sensitiveActionRateLimiter, controller.register);

/**
 * @openapi
 * /api/v1/auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: Sign in with email or phone and password
 *     description: After 5 consecutive failures the account is locked for 15 minutes.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [identifier, password]
 *             properties:
 *               identifier: { type: string, example: owner@kcp.rw, description: Email or phone number }
 *               password: { type: string, example: Parking2026 }
 *     responses:
 *       200:
 *         description: 'Signed in with tokens only; fetch the profile separately from /auth/me.'
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   tokens:
 *                     accessToken: "eyJhbGciOiJIUzI1NiJ9.example-access-token"
 *                     refreshToken: "example-refresh-token-value"
 *                     tokenType: Bearer
 *                     expiresIn: 900
 *                 message: Login successful
 *                 meta:
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *       401:
 *         description: Invalid credentials
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: INVALID_CREDENTIALS
 *                   message: Invalid email/phone or password.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *       403:
 *         description: Account disabled or organization suspended
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: ACCOUNT_DISABLED
 *                   message: This account has been disabled. Contact your administrator.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *       429:
 *         description: Account locked or rate limited
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: ACCOUNT_LOCKED
 *                   message: Too many failed attempts. Try again later.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *                   details:
 *                     retryAfterSeconds: 900
 */
router.post("/login", credentialsRateLimiter, controller.login);

/**
 * @openapi
 * /api/v1/auth/refresh:
 *   post:
 *     tags: [Auth]
 *     summary: Exchange a refresh token for a new access + refresh token pair
 *     description: Refresh tokens are single-use. Re-using an old one revokes the whole session.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken]
 *             properties:
 *               refreshToken: { type: string }
 *     responses:
 *       200:
 *         description: New tokens
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   tokens:
 *                     accessToken: "eyJhbGciOiJIUzI1NiJ9.example-new-access-token"
 *                     refreshToken: "example-new-refresh-token-value"
 *                     tokenType: Bearer
 *                     expiresIn: 900
 *                 message: Token refreshed
 *                 meta:
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *       401:
 *         description: 'Invalid, expired or reused refresh token'
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: REFRESH_TOKEN_INVALID
 *                   message: Invalid or expired refresh token.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 */
router.post("/refresh", credentialsRateLimiter, controller.refresh);

/**
 * @openapi
 * /api/v1/auth/logout:
 *   post:
 *     tags: [Auth]
 *     summary: Sign out this device (revokes the refresh token's session)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken]
 *             properties:
 *               refreshToken: { type: string }
 *     responses:
 *       200:
 *         description: 'Logged out (idempotent)'
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data: null
 *                 message: Logged out
 *                 meta:
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 */
router.post("/logout", controller.logout);

/**
 * @openapi
 * /api/v1/auth/logout-all:
 *   post:
 *     tags: [Auth]
 *     summary: Sign out every device
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: All sessions revoked
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data: null
 *                 message: Logged out from all devices
 *                 meta:
 *                   timestamp: "2026-10-28T03:00:00.000Z"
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
 *                   message: Access denied. Unauthorized.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 */
router.post("/logout-all", authenticate, controller.logoutAll);

/**
 * @openapi
 * /api/v1/auth/me:
 *   get:
 *     tags: [Auth]
 *     summary: Current user and organization
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Current user profile
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   user:
 *                     id: "usr_01J8KCP001"
 *                     name: Jean Mugabo
 *                     email: owner@kcp.rw
 *                     phone: "+250788123456"
 *                     role: PARKING_OWNER
 *                     status: ACTIVE
 *                     organizationId: "org_01J8KCP001"
 *                     organization:
 *                       id: "org_01J8KCP001"
 *                       name: Kigali City Parking Ltd
 *                       status: ACTIVE
 *                       currency: RWF
 *                     lastLoginAt: "2026-10-28T03:00:00.000Z"
 *                     createdAt: "2026-10-28T03:00:00.000Z"
 *                 meta:
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *       401:
 *         description: 'Missing, invalid or expired access token'
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: UNAUTHORIZED
 *                   message: Access denied. Unauthorized.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 */
router.get("/me", authenticate, controller.me);

/**
 * @openapi
 * /api/v1/auth/change-password:
 *   post:
 *     tags: [Auth]
 *     summary: Change password; other devices are signed out
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [currentPassword, newPassword]
 *             properties:
 *               currentPassword: { type: string, example: Parking2026 }
 *               newPassword: { type: string, minLength: 8, example: NewParking2026 }
 *     responses:
 *       200:
 *         description: 'Password changed; returns a fresh token pair for this device'
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   accessToken: "eyJhbGciOiJIUzI1NiJ9.example-access-token"
 *                   refreshToken: "example-refresh-token-value"
 *                   tokenType: Bearer
 *                   expiresIn: 900
 *                 message: Password changed. Other devices were signed out.
 *                 meta:
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *       400:
 *         description: Current password incorrect or validation failed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: CURRENT_PASSWORD_INCORRECT
 *                   message: Current password is incorrect.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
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
 *                   message: Access denied. Unauthorized.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 */
router.post("/change-password", authenticate, controller.changePassword);

/**
 * @openapi
 * /api/v1/auth/forgot-password:
 *   post:
 *     tags: [Auth]
 *     summary: Email a password reset link
 *     description: Always answers 200, whether or not the email is registered.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email: { type: string, format: email, example: owner@kcp.rw }
 *     responses:
 *       200:
 *         description: Request accepted
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data: null
 *                 message: If an account exists for that email, a reset link has been sent.
 *                 meta:
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 */
router.post("/forgot-password", sensitiveActionRateLimiter, controller.forgotPassword);

/**
 * @openapi
 * /api/v1/auth/reset-password:
 *   post:
 *     tags: [Auth]
 *     summary: Set a new password using an emailed token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token, newPassword]
 *             properties:
 *               token: { type: string }
 *               newPassword: { type: string, minLength: 8, example: NewParking2026 }
 *     responses:
 *       200:
 *         description: 'Password reset; all sessions revoked and any lockout cleared'
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data: null
 *                 message: Password reset successful. Please sign in.
 *                 meta:
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *       400:
 *         description: Invalid or expired token
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: RESET_TOKEN_INVALID
 *                   message: Password reset link is invalid or has expired.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 */
router.post("/reset-password", sensitiveActionRateLimiter, controller.resetPassword);

/**
 * @openapi
 * /api/v1/auth/staff:
 *   post:
 *     tags: [Auth]
 *     summary: Create a staff account in your organization
 *     description: Owners can create MANAGER / ATTENDANT / CASHIER; managers can create ATTENDANT / CASHIER.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, password, role]
 *             properties:
 *               name: { type: string, example: Eric Manzi }
 *               email: { type: string, format: email, example: attendant@kcp.rw }
 *               phone: { type: string, example: "0788999888" }
 *               password: { type: string, minLength: 8, example: StaffPass2026 }
 *               role: { type: string, enum: [MANAGER, ATTENDANT, CASHIER], example: ATTENDANT }
 *     responses:
 *       201:
 *         description: Staff account created
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: true
 *                 data:
 *                   user:
 *                     id: "usr_01J8KCP002"
 *                     name: Eric Manzi
 *                     email: attendant@kcp.rw
 *                     phone: "+250788999888"
 *                     role: ATTENDANT
 *                     status: ACTIVE
 *                     organizationId: "org_01J8KCP001"
 *                     organization:
 *                       id: "org_01J8KCP001"
 *                       name: Kigali City Parking Ltd
 *                       status: ACTIVE
 *                       currency: RWF
 *                     lastLoginAt: null
 *                     createdAt: "2026-10-28T03:00:00.000Z"
 *                 message: Staff account created
 *                 meta:
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *       403:
 *         description: Role not allowed to create this account type
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: FORBIDDEN
 *                   message: You do not have permission to perform this action.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 *       409:
 *         description: Email or phone already in use
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               example:
 *                 success: false
 *                 error:
 *                   code: EMAIL_ALREADY_EXISTS
 *                   message: An account with this email already exists.
 *                   timestamp: "2026-10-28T03:00:00.000Z"
 */
router.post(
  "/staff",
  authenticate,
  authorize("PARKING_OWNER", "MANAGER"),
  controller.createStaff
);

export default router;
