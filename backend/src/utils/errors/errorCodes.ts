/**
 * Application Error Codes
 * 
 * @module ErrorCodes
 * @description Central repository for all application error codes with documentation
 */

/**
 * Error definition structure
 */
interface ErrorDefinition {
    code: string;
    message: string;
    httpStatus: number;
}

/**
 * Authentication & Authorization Errors (401, 403)
 */
export const AUTH_ERRORS = {
    UNAUTHORIZED: {
        code: 'UNAUTHORIZED',
        message: 'Access denied. Unauthorized.',
        httpStatus: 401,
    },
    INVALID_CREDENTIALS: {
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email/phone or password.',
        httpStatus: 401,
    },
    INVALID_TOKEN: {
        code: 'INVALID_TOKEN',
        message: 'Invalid access token.',
        httpStatus: 401,
    },
    TOKEN_EXPIRED: {
        code: 'TOKEN_EXPIRED',
        message: 'Access token has expired.',
        httpStatus: 401,
    },
    REFRESH_TOKEN_INVALID: {
        code: 'REFRESH_TOKEN_INVALID',
        message: 'Invalid or expired refresh token.',
        httpStatus: 401,
    },
    REFRESH_TOKEN_REUSED: {
        code: 'REFRESH_TOKEN_REUSED',
        message: 'Refresh token was already used. Please sign in again.',
        httpStatus: 401,
    },
    FORBIDDEN: {
        code: 'FORBIDDEN',
        message: 'You do not have permission to perform this action.',
        httpStatus: 403,
    },
    ACCOUNT_DISABLED: {
        code: 'ACCOUNT_DISABLED',
        message: 'This account has been disabled. Contact your administrator.',
        httpStatus: 403,
    },
    ORGANIZATION_SUSPENDED: {
        code: 'ORGANIZATION_SUSPENDED',
        message: 'Your organization is suspended. Contact support.',
        httpStatus: 403,
    },
    ACCOUNT_LOCKED: {
        code: 'ACCOUNT_LOCKED',
        message: 'Account temporarily locked due to too many failed attempts.',
        httpStatus: 429,
    },
    TOO_MANY_REQUESTS: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many requests. Please try again later.',
        httpStatus: 429,
    },
    REGISTRATION_DISABLED: {
        code: 'REGISTRATION_DISABLED',
        message: 'Public registration is disabled.',
        httpStatus: 403,
    },
    CURRENT_PASSWORD_INCORRECT: {
        code: 'CURRENT_PASSWORD_INCORRECT',
        message: 'Current password is incorrect.',
        httpStatus: 400,
    },
    RESET_TOKEN_INVALID: {
        code: 'RESET_TOKEN_INVALID',
        message: 'Password reset link is invalid or has expired.',
        httpStatus: 400,
    },
} as const satisfies Record<string, ErrorDefinition>;

/**
 * Validation Errors (400, 404, 409, 422)
 */
export const VALIDATION_ERRORS = {
    BAD_REQUEST: {
        code: 'BAD_REQUEST',
        message: 'Bad request. Invalid or malformed input.',
        httpStatus: 400,
    },
    MISSING_FIELD: {
        code: 'MISSING_FIELD',
        message: 'A required field is missing.',
        httpStatus: 400,
    },
    VALIDATION_FAILED: {
        code: 'VALIDATION_FAILED',
        message: 'Validation failed.',
        httpStatus: 400,
    },
    NOT_FOUND: {
        code: 'NOT_FOUND',
        message: 'Resource not found.',
        httpStatus: 404,
    },
    EMAIL_ALREADY_EXISTS: {
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this email already exists.',
        httpStatus: 409,
    },
    PHONE_ALREADY_EXISTS: {
        code: 'PHONE_ALREADY_EXISTS',
        message: 'An account with this phone number already exists.',
        httpStatus: 409,
    },
} as const satisfies Record<string, ErrorDefinition>;

/**
 * Lots & Slots Errors (400, 404, 409)
 */
export const LOT_SLOT_ERRORS = {
    LOT_NOT_FOUND: {
        code: 'LOT_NOT_FOUND',
        message: 'Parking lot not found.',
        httpStatus: 404,
    },
    SLOT_NOT_FOUND: {
        code: 'SLOT_NOT_FOUND',
        message: 'Parking slot not found.',
        httpStatus: 404,
    },
    SLOT_NUMBER_EXISTS: {
        code: 'SLOT_NUMBER_EXISTS',
        message: 'A slot with this number already exists in this lot.',
        httpStatus: 409,
    },
    SLOT_OCCUPIED: {
        code: 'SLOT_OCCUPIED',
        message: 'Slot is occupied and cannot be modified, deactivated, or deleted.',
        httpStatus: 400,
    },
    INVALID_SLOT_STATUS_CHANGE: {
        code: 'INVALID_SLOT_STATUS_CHANGE',
        message: 'Invalid slot status change.',
        httpStatus: 400,
    },
    SLOT_HAS_HISTORY: {
        code: 'SLOT_HAS_HISTORY',
        message: 'Slot has existing parking session history and cannot be deleted.',
        httpStatus: 400,
    },
    LOT_HAS_OCCUPIED_SLOTS: {
        code: 'LOT_HAS_OCCUPIED_SLOTS',
        message: 'Cannot deactivate parking lot while it has occupied slots.',
        httpStatus: 400,
    },
} as const satisfies Record<string, ErrorDefinition>;

export const VEHICLE_PRICING_ERRORS = {
    VEHICLE_NOT_FOUND: {
        code: 'VEHICLE_NOT_FOUND',
        message: 'Vehicle not found.',
        httpStatus: 404,
    },
    PRICING_RULE_NOT_FOUND: {
        code: 'PRICING_RULE_NOT_FOUND',
        message: 'No pricing rule is effective for this lot, vehicle type, and time.',
        httpStatus: 404,
    },
    PRICING_RULE_OVERLAP: {
        code: 'PRICING_RULE_OVERLAP',
        message: 'An active pricing rule already overlaps this effective window.',
        httpStatus: 409,
    },
    PRICING_RULE_USED: {
        code: 'PRICING_RULE_USED',
        message: 'A pricing rule used by a parking session cannot be deactivated.',
        httpStatus: 409,
    },
    INVALID_PLATE_NUMBER: {
        code: 'INVALID_PLATE_NUMBER',
        message: 'Plate number must contain 1 to 20 letters or digits after normalization.',
        httpStatus: 400,
    },
    INVALID_PHONE_NUMBER: {
        code: 'INVALID_PHONE_NUMBER',
        message: 'Phone number is not a valid Rwandan mobile number.',
        httpStatus: 400,
    },
    INVALID_PRICING_DURATION: {
        code: 'INVALID_PRICING_DURATION',
        message: 'Exit time must not be earlier than entry time.',
        httpStatus: 400,
    },
} as const satisfies Record<string, ErrorDefinition>;

/**
 * Parking Session Errors (400, 404, 409)
 */
export const SESSION_ERRORS = {
    SESSION_NOT_FOUND: {
        code: 'SESSION_NOT_FOUND',
        message: 'Parking session not found.',
        httpStatus: 404,
    },
    SLOT_NOT_AVAILABLE: {
        code: 'SLOT_NOT_AVAILABLE',
        message: 'This slot is not available.',
        httpStatus: 409,
    },
    SLOT_TYPE_MISMATCH: {
        code: 'SLOT_TYPE_MISMATCH',
        message: 'This slot does not accept this vehicle type.',
        httpStatus: 409,
    },
    VEHICLE_ALREADY_PARKED: {
        code: 'VEHICLE_ALREADY_PARKED',
        message: 'This vehicle already has an open parking session.',
        httpStatus: 409,
    },
    VEHICLE_TYPE_NOT_SUPPORTED: {
        code: 'VEHICLE_TYPE_NOT_SUPPORTED',
        message: 'This vehicle type cannot be parked or billed yet.',
        httpStatus: 400,
    },
    LOT_INACTIVE: {
        code: 'LOT_INACTIVE',
        message: 'This parking lot is not active.',
        httpStatus: 409,
    },
    INVALID_SESSION_TRANSITION: {
        code: 'INVALID_SESSION_TRANSITION',
        message: 'This status change is not allowed for the session.',
        httpStatus: 409,
    },
    IDEMPOTENCY_KEY_CONFLICT: {
        code: 'IDEMPOTENCY_KEY_CONFLICT',
        message: 'This Idempotency-Key was already used for a different request.',
        httpStatus: 409,
    },
} as const satisfies Record<string, ErrorDefinition>;

export const PHOTO_ERRORS = {
    PHOTO_REQUIRED: { code: "PHOTO_REQUIRED", message: "photo is required", httpStatus: 400 },
    MULTIPART_REQUIRED: { code: "MULTIPART_REQUIRED", message: "Request must use multipart/form-data.", httpStatus: 415 },
    PHOTO_TYPE_NOT_ALLOWED: { code: "PHOTO_TYPE_NOT_ALLOWED", message: "Photo must be a JPEG, PNG, or WebP image.", httpStatus: 415 },
    PHOTO_TOO_LARGE: { code: "PHOTO_TOO_LARGE", message: "Photo exceeds the maximum upload size.", httpStatus: 413 },
    PHOTO_INVALID_IMAGE: { code: "PHOTO_INVALID_IMAGE", message: "Photo is unreadable or invalid.", httpStatus: 422 },
    STORAGE_UPLOAD_FAILED: { code: "STORAGE_UPLOAD_FAILED", message: "Photo upload failed.", httpStatus: 502 },
    STORAGE_UNAVAILABLE: { code: "STORAGE_UNAVAILABLE", message: "Photo storage is unavailable.", httpStatus: 503 },
} as const satisfies Record<string, ErrorDefinition>;

/**
 * Payment & MoMo Errors (400, 404, 409, 502, 503)
 */
export const PAYMENT_ERRORS = {
    PAYMENT_NOT_FOUND: {
        code: 'PAYMENT_NOT_FOUND',
        message: 'Payment not found.',
        httpStatus: 404,
    },
    PAYMENT_ALREADY_COMPLETED: {
        code: 'PAYMENT_ALREADY_COMPLETED',
        message: 'This payment has already been completed.',
        httpStatus: 409,
    },
    PAYMENT_ALREADY_PENDING: {
        code: 'PAYMENT_ALREADY_PENDING',
        message: 'A payment request is already pending for this parking session.',
        httpStatus: 409,
    },
    SESSION_NOT_PAYABLE: {
        code: 'SESSION_NOT_PAYABLE',
        message: 'This parking session is not eligible for payment.',
        httpStatus: 400,
    },
    INVALID_PAYMENT_AMOUNT: {
        code: 'INVALID_PAYMENT_AMOUNT',
        message: 'Parking fee must be greater than zero to initiate payment.',
        httpStatus: 400,
    },
    PAYMENT_AMOUNT_MISMATCH: {
        code: 'PAYMENT_AMOUNT_MISMATCH',
        message: 'Verified payment amount does not match the session fee.',
        httpStatus: 400,
    },
    PAYMENT_CURRENCY_MISMATCH: {
        code: 'PAYMENT_CURRENCY_MISMATCH',
        message: 'Verified payment currency does not match the expected currency.',
        httpStatus: 400,
    },
    PAYMENT_PROVIDER_ERROR: {
        code: 'PAYMENT_PROVIDER_ERROR',
        message: 'Payment provider request failed.',
        httpStatus: 502,
    },
    PAYMENT_PROVIDER_UNAVAILABLE: {
        code: 'PAYMENT_PROVIDER_UNAVAILABLE',
        message: 'Payment service is currently unavailable.',
        httpStatus: 503,
    },
    MOMO_DISABLED: {
        code: 'MOMO_DISABLED',
        message: 'MTN Mobile Money payments are currently disabled.',
        httpStatus: 503,
    },
    RECEIPT_NOT_FOUND: {
        code: 'RECEIPT_NOT_FOUND',
        message: 'Receipt not found.',
        httpStatus: 404,
    },
} as const satisfies Record<string, ErrorDefinition>;

/**
 * Server Errors (500, 503)
 */
export const SERVER_ERRORS = {
    INTERNAL_SERVER_ERROR: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error.',
        httpStatus: 500,
    },
    DATABASE_ERROR: {
        code: 'DATABASE_ERROR',
        message: 'Database operation failed.',
        httpStatus: 500,
    },
    DATABASE_URL_MISSING: {
        code: 'DATABASE_URL_MISSING',
        message: 'The DATABASE_URL environment variable is not defined.',
        httpStatus: 500,
    },
    SERVER_PORT_MISSING: {
        code: 'SERVER_PORT_MISSING',
        message: 'Server port is not configured.',
        httpStatus: 500,
    },
    INVALID_ENV_VARIABLE: {
        code: 'INVALID_ENV_VARIABLE',
        message: 'An environment variable has an invalid format or value.',
        httpStatus: 500,
    },
} as const satisfies Record<string, ErrorDefinition>;

/**
 * Combined error codes object
 */
export const ERROR_CODES = {
    ...AUTH_ERRORS,
    ...VALIDATION_ERRORS,
    ...LOT_SLOT_ERRORS,
    ...VEHICLE_PRICING_ERRORS,
    ...SESSION_ERRORS,
    ...PHOTO_ERRORS,
    ...PAYMENT_ERRORS,
    ...SERVER_ERRORS,
} as const;

/**
 * Type for error code keys
 */
export type ErrorCodeKey = keyof typeof ERROR_CODES;

/**
 * Type for error definitions
 */
export type ErrorDefinitionType = typeof ERROR_CODES[ErrorCodeKey];
