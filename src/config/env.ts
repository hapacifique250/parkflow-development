import dotenv from "dotenv";
import path from "path";
import { z } from "zod";

import { AppError } from "../utils/errors/AppError.js";
import { ERROR_CODES } from "../utils/errors/errorCodes.js";
import { getFirstZodErrorMessage } from "../utils/errors/error-helpers.js"

/**
 * Loads environment variables from a .env file based on NODE_ENV.
 * Skips loading in 'production' as variables are expected from the platform.
 */
function loadEnvFile() {
    const nodeEnv = process.env.NODE_ENV;
    if (!nodeEnv) return;

    if (nodeEnv === "production" || process.env.CI === "true") {
        console.log(
            `✓ Running in ${nodeEnv} (CI=${process.env.CI}) - using platform environment variables.`
        );
        return;
    }

    // Construct the path: .env.development, .env.staging, etc.
    const envFileName = `.env.${nodeEnv}`;
    const envPath = path.resolve(process.cwd(), envFileName);
    const result = dotenv.config({ path: envPath });

    if (result.error) {
        console.warn(
            `⚠️ Warning: Could not load environment file from ${envPath}. Using platform environment variables.`
        );
    } else {
        console.log(`✓ Loaded environment variables from ${envPath}`);
    }
}

loadEnvFile();

/**
 * Defines the required shape and types of environment variables using Zod.
 */
const envSchema = z.object({
    // --- Application Environment ---
    NODE_ENV: z
        .enum(["development", "staging", "production", "test"]),
    SERVER_PORT: z.coerce.number().int().positive(),
    API_BASE_URL: z.string().url(),

    // --- Database ---
    DATABASE_URL: z.string().url("Invalid DATABASE_URL format"),

    // --- Authentication ---
    JWT_ACCESS_SECRET: z
        .string()
        .min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
    JWT_ACCESS_TTL_MINUTES: z.coerce.number().int().min(1).max(1440),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15),
    MAX_FAILED_LOGINS: z.coerce.number().int().min(3).max(20),
    LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(1440),
    ALLOW_PUBLIC_REGISTRATION: z
        .enum(["true", "false"])
        .transform((v) => v === "true"),
    /** Country code assumed for local phone numbers (0788... -> +250788...). */
    DEFAULT_COUNTRY_CODE: z.string().regex(/^\d{1,3}$/),
    /** Frontend base URL, used to build password-reset links. */
    WEB_APP_URL: z.string().url(),
    /** Number of reverse proxies in front of the API (for correct client IPs). */
    TRUST_PROXY: z.coerce.number().int().min(0),

    // --- Vehicle photo storage ---
    STORAGE_PROVIDER: z.enum(["supabase", "memory"]).default("supabase"),
    SUPABASE_URL: z.string().url().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
    SUPABASE_STORAGE_BUCKET: z.string().min(1).default("vehicle-photos"),
    PHOTO_MAX_BYTES: z.coerce.number().int().positive().default(5_242_880),
    PHOTO_MAX_DIMENSION: z.coerce.number().int().positive().default(1600),
    PHOTO_JPEG_QUALITY: z.coerce.number().int().min(1).max(100).default(80),
    PHOTO_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    PHOTO_ORPHAN_TTL_HOURS: z.coerce.number().int().positive().default(24),
    PHOTO_RETENTION_DAYS: z.preprocess(
        (value) => value === "" || value === undefined ? undefined : value,
        z.coerce.number().int().positive().optional()
    ),

    // --- Outbound email (SMTP) ---
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().optional(),
    SMTP_SECURE: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
    MAIL_FROM_EMAIL: z.email().optional(),
    MAIL_FROM_NAME: z.string().min(1).optional(),

    // --- CORS ---
    // Transforms comma-separated strings into arrays, handles undefined/empty strings
    CORS_ORIGINS_PRODUCTION: z
        .string()
        .optional()
        .transform((val) =>
            val
                ? val
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                : []
        ),
    CORS_ORIGINS_STAGING: z
        .string()
        .optional()
        .transform((val) =>
            val
                ? val
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                : []
        ),
    CORS_ORIGINS_DEVELOPMENT: z
        .string()
        .optional()
        .transform((val) =>
            val
                ? val
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                : []
        ),
    CORS_ORIGINS_LOCAL: z
        .string()
        .optional()
        .transform((val) =>
            val
                ? val
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                : []
        ),
}).superRefine((values, ctx) => {
    const smtpSettings = [
        ["SMTP_HOST", values.SMTP_HOST],
        ["SMTP_PORT", values.SMTP_PORT],
        ["SMTP_SECURE", values.SMTP_SECURE],
        ["SMTP_USER", values.SMTP_USER],
        ["SMTP_PASSWORD", values.SMTP_PASSWORD],
        ["MAIL_FROM_EMAIL", values.MAIL_FROM_EMAIL],
        ["MAIL_FROM_NAME", values.MAIL_FROM_NAME],
    ] as const;
    const hasSmtpSettings = smtpSettings.some(([, value]) => value !== undefined);

    if (values.NODE_ENV === "production" && !hasSmtpSettings) {
        ctx.addIssue({
            code: "custom",
            path: ["SMTP_HOST"],
            message: "SMTP settings are required in production to deliver email.",
        });
    }

    if (hasSmtpSettings) {
        for (const [key, value] of smtpSettings) {
            if (value === undefined) {
                ctx.addIssue({
                    code: "custom",
                    path: [key],
                    message: `${key} is required when SMTP is configured.`,
                });
            }
        }
    }

    if ((values.SMTP_USER === undefined) !== (values.SMTP_PASSWORD === undefined)) {
        ctx.addIssue({
            code: "custom",
            path: ["SMTP_USER"],
            message: "SMTP_USER and SMTP_PASSWORD must be provided together.",
        });
    }

    if (values.STORAGE_PROVIDER === "supabase") {
        for (const key of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"] as const) {
            if (values[key] === undefined) {
                ctx.addIssue({
                    code: "custom",
                    path: [key],
                    message: `${key} is required when STORAGE_PROVIDER=supabase.`,
                });
            }
        }
    }
});

// Validate process.env against the schema
const parsedEnvResult = envSchema.safeParse(process.env);

if (!parsedEnvResult.success) {
    const formattedFirstZodError = getFirstZodErrorMessage(parsedEnvResult.error);
    throw new AppError(ERROR_CODES.INVALID_ENV_VARIABLE, formattedFirstZodError);
}

// Export the validated and typed environment variables
export const env = parsedEnvResult.data;

const smtpConfig =
    env.SMTP_HOST !== undefined &&
    env.SMTP_PORT !== undefined &&
    env.SMTP_SECURE !== undefined &&
    env.MAIL_FROM_EMAIL !== undefined
        ? {
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_SECURE,
            username: env.SMTP_USER,
            password: env.SMTP_PASSWORD,
            fromEmail: env.MAIL_FROM_EMAIL,
            fromName: env.MAIL_FROM_NAME,
        }
        : undefined;

/**
 * Determines the appropriate CORS origins based on the current NODE_ENV.
 * Implements fallback logic (e.g., Staging uses Production if Staging-specific origins aren't set).
 */
function determineCorsOrigins(): string[] {
    const {
        NODE_ENV,
        CORS_ORIGINS_PRODUCTION,
        CORS_ORIGINS_STAGING,
        CORS_ORIGINS_DEVELOPMENT,
        CORS_ORIGINS_LOCAL,
    } = env;

    // Define origins map for clarity
    const originsMap: Record<typeof NODE_ENV, string[]> = {
        production: CORS_ORIGINS_PRODUCTION,
        staging:
            CORS_ORIGINS_STAGING.length > 0
                ? CORS_ORIGINS_STAGING
                : CORS_ORIGINS_PRODUCTION,
        development:
            CORS_ORIGINS_DEVELOPMENT.length > 0
                ? CORS_ORIGINS_DEVELOPMENT
                : CORS_ORIGINS_LOCAL,
        test: CORS_ORIGINS_LOCAL
    };

    const selectedOrigins = originsMap[NODE_ENV];

    if (NODE_ENV === "production" && selectedOrigins.length === 0) {
        console.warn(
            "⚠️ CORS_ORIGINS_PRODUCTION is empty or not set. This may block all cross-origin requests in production!"
        );
    }

    return selectedOrigins;
}

/**
 * Consolidated configuration object derived from validated environment variables.
 * Provides a structured way to access configuration throughout the application.
 */
export const config = {
    // --- Server ---
    port: env.SERVER_PORT,
    environment: env.NODE_ENV,
    apiBaseUrl: env.API_BASE_URL,

    // --- Database ---
    database: {
        url: env.DATABASE_URL,
    },

    // --- Authentication ---
    auth: {
        accessSecret: env.JWT_ACCESS_SECRET,
        accessTtlSeconds: env.JWT_ACCESS_TTL_MINUTES * 60,
        refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
        bcryptRounds: env.BCRYPT_ROUNDS,
        maxFailedLogins: env.MAX_FAILED_LOGINS,
        lockoutMinutes: env.LOCKOUT_MINUTES,
        resetTtlMinutes: env.PASSWORD_RESET_TTL_MINUTES,
        allowPublicRegistration: env.ALLOW_PUBLIC_REGISTRATION,
        defaultCountryCode: env.DEFAULT_COUNTRY_CODE,
        webAppUrl: env.WEB_APP_URL.replace(/\/+$/, ""),
    },
    mail: smtpConfig,
    storage: {
        provider: env.STORAGE_PROVIDER,
        supabaseUrl: env.SUPABASE_URL,
        supabaseServiceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
        bucket: env.SUPABASE_STORAGE_BUCKET,
        maxBytes: env.PHOTO_MAX_BYTES,
        maxDimension: env.PHOTO_MAX_DIMENSION,
        jpegQuality: env.PHOTO_JPEG_QUALITY,
        signedUrlTtlSeconds: env.PHOTO_SIGNED_URL_TTL_SECONDS,
        orphanTtlHours: env.PHOTO_ORPHAN_TTL_HOURS,
        retentionDays: env.PHOTO_RETENTION_DAYS,
    },
    trustProxy: env.TRUST_PROXY,

    corsOrigins: determineCorsOrigins(),
} as const;

console.log(
    `✓ CORS Origins for ${config.environment}: ${config.corsOrigins.join(", ") || "[]"
    }`
);
