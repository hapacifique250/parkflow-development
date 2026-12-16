import "dotenv/config";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { schema } from "./schemas/index.js";
import { AppError } from "../utils/errors/AppError.js";
import { ERROR_CODES } from "../utils/errors/errorCodes.js";
import { config } from "../config/env.js";

if (!config.database.url) {
  throw new AppError(ERROR_CODES.DATABASE_URL_MISSING);
}

// const ca = process.env.DATABASE_CERTIFICATE?.replace(/\\n/g, "\n");

// if (!ca) {
//   throw new AppError(ERROR_CODES.DATABASE_CERTIFICATE_MISSING);
// }

const isSeeding = process.env.DB_SEEDING === "true";
const isMigrating = process.env.DB_MIGRATING === "true";

const pool = new Pool({
  connectionString: config.database.url,
  ssl:
    config.environment === "production"
      ? { rejectUnauthorized: true }
      : false,
  // ssl:
  //   config.environment === "production"
  //     ? {
  //       rejectUnauthorized: true,
  //       ca,
  //     }
  //     : false,
  max: isSeeding || isMigrating ? 1 : 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

export const db = drizzle(pool, { schema });

export { pool };

process.on("SIGINT", async () => {
  console.log("SIGINT received. Closing Postgres pool...");
  await pool.end();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  console.log("SIGTERM received. Closing Postgres pool...");
  await pool.end();
  process.exit(0);
});
