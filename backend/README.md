# ParkFlow Backend

A modular, scalable Node.js backend built with Express and TypeScript.
Designed with clean architecture principles, structured error handling, Docker support, and Swagger documentation.

---

## Tech Stack

* Node.js
* Express
* TypeScript
* Drizzle ORM
* Docker & Docker Compose
* Swagger UI
* Jest
* ESLint

---

## Project Structure

```
├── __tests__/                     # Unit & integration tests
├── src
│   ├── config/                    # Application configuration
│   │   ├── cors.ts                # CORS configuration
│   │   ├── env.ts                 # Environment variable loading & validation
│   │   └── swagger-doc.ts         # Swagger configuration
│   ├── db/                        # Database layer
│   │   ├── schemas/               # Drizzle schema definitions
│   │   │   └── index.ts
│   │   └── index.ts               # Database connection setup
│   ├── middlewares/               # Express middlewares
│   │   └── error.middleware.ts    # Global error handler
│   ├── modules/                   # Feature-based modules
│   │   └── _blueprint/            # Module template for scaffolding
│   │       ├── README.md
│   │       ├── _blueprint.controller.ts
│   │       ├── _blueprint.repo.ts
│   │       ├── _blueprint.routes.ts
│   │       ├── _blueprint.service.ts
│   │       ├── _blueprint.types.ts
│   │       └── _blueprint.utils.ts
│   ├── shared/                    # Cross-module reusable logic
│   │   └── services/              # Shared domain/integration services
│   ├── types/                     # Global TypeScript types
│   │   └── db.t.ts
│   ├── utils/                     # Shared utilities
│   │   ├── errors/                # Centralized error system
│   │   │   ├── AppError.ts
│   │   │   ├── error-helpers.ts
│   │   │   └── errorCodes.ts
│   │   ├── api-response.ts        # Standard API response wrapper
│   │   └── async-handler.ts       # Async controller wrapper
│   ├── app.ts                     # Express app configuration
│   ├── app_routes.ts              # Route aggregation layer
│   └── server.ts                  # Application entry point
├── Dockerfile                     # Docker image definition
├── compose.yaml                   # Docker Compose configuration
├── drizzle.config.ts              # Drizzle ORM config
├── eslint.config.ts               # ESLint configuration
├── jest.config.js                 # Jest configuration
├── nodemon.json                   # Development auto-reload config
├── scaffold.js                    # Module scaffolding script
└── tsconfig.json                  # TypeScript configuration
```

---

# Architecture Overview

This project follows a **feature-based modular architecture**.

Each feature module contains:

* `controller` → Handles the HTTP layer
* `service` → Business logic
* `repo` → Database access
* `routes` → Express route definitions
* `types` → Module-specific TypeScript types
* `utils` → Module helpers (if needed)

Modules are located in:

```
src/modules/
```

The `_blueprint` folder acts as a template for creating new modules with consistent structure.

---

# Configuration

## Environment Variables

Environment loading and validation:

```
src/config/env.ts
```

All required variables should be defined and validated here.

---

## CORS Configuration

Custom CORS configuration:

```
src/config/cors.ts
```

Applied globally in `app.ts`.

---

## Swagger API Documentation

Swagger setup:

```
src/config/swagger-doc.ts
```

Swagger UI is available at:

```
/doc
```

---

# 🗄 Database Layer

Database connection:

```
src/db/index.ts
```

Database schemas:

```
src/db/schemas/
```

Drizzle configuration:

```
drizzle.config.ts
```

---

# Routing Layer

All API routes are aggregated in:

```
src/app_routes.ts
```

Mounted in:

```
src/app.ts
```

Under:

```
/api
```

## Photos and storage

Vehicle evidence photos are captured as part of the existing parking-session requests; there is no
standalone upload endpoint. `POST /api/v1/parking-sessions` accepts vehicle details and an `photo`
file as `multipart/form-data`. `POST /api/v1/parking-sessions/:id/checkout` accepts the exit
`photo` in the same format. Both endpoints accept JPEG, PNG, or WebP up to `PHOTO_MAX_BYTES`
(default 5 MiB). The backend verifies the image bytes, strips metadata, auto-rotates, resizes and
stores a JPEG. Public URLs are never used. Session detail, entry, and checkout responses contain
short-lived signed URLs; GET the session again to refresh them. Active and search results contain
`hasEntryPhoto` and `hasExitPhoto` flags only.

Configure these values in the environment:

| Variable | Default | Description |
| --- | --- | --- |
| `STORAGE_PROVIDER` | `supabase` | `supabase` or non-persistent `memory` for local tests |
| `SUPABASE_URL` | required for Supabase | Project URL from Supabase Project Settings > API |
| `SUPABASE_SERVICE_ROLE_KEY` | required for Supabase | Server-side only; never place it in frontend configuration |
| `SUPABASE_STORAGE_BUCKET` | `vehicle-photos` | Private Storage bucket name |
| `PHOTO_MAX_BYTES` | `5242880` | Upload byte limit before image processing |
| `PHOTO_MAX_DIMENSION` | `1600` | Maximum output image side in pixels |
| `PHOTO_JPEG_QUALITY` | `80` | JPEG output quality (1-100) |
| `PHOTO_SIGNED_URL_TTL_SECONDS` | `900` | Signed URL lifetime |
| `PHOTO_ORPHAN_TTL_HOURS` | `24` | Age before an unreferenced storage object is considered orphaned |
| `PHOTO_RETENTION_DAYS` | empty | Retention for photos of completed/cancelled sessions; empty keeps photos indefinitely |

### Supabase setup

1. Create a Supabase project.
2. In Project Settings > API, copy the Project URL to `SUPABASE_URL` and the `service_role`
   secret key to the server environment as `SUPABASE_SERVICE_ROLE_KEY`. Never use the service-role
   key in browser code or expose it in logs.
3. Keep `STORAGE_PROVIDER=supabase`, then run `npm run storage:ensure-bucket`. The idempotent
   command creates the private `vehicle-photos` bucket with the configured file size and image
   MIME restrictions. Only this backend's service role accesses the bucket, so no Storage RLS
   policies are needed.
4. Before applying the migration, clear existing development parking sessions as described in the
   migration header. Then run `npm run db:migrate`.

The migration intentionally requires clearing existing `parking_sessions` rows because every
session must have an entry-photo foreign key. In a development database, run:

```sql
DELETE FROM parking_sessions;
```

Then run:

```sh
npm run db:migrate
```

Do not run the delete against a database whose session data must be retained.

### Maintenance

`npm run photos:purge-orphans` removes storage objects older than `PHOTO_ORPHAN_TTL_HOURS` that
have no `vehicle_photos` row. `npm run photos:purge-expired` is a no-op unless
`PHOTO_RETENTION_DAYS` is set; it removes eligible objects before tombstoning their rows and
writing `PHOTO_DELETED` audit records. These scripts are manual/owner-run; no scheduler is enabled.

### Docker and Sharp

The existing `node:20-alpine` image is supported by Sharp's prebuilt Linux musl binaries when the
installed Node 20 release is at least 20.9. The lockfile installs Sharp's platform-specific optional
binary during `npm install`. If a deployment reports that the Sharp binary cannot load, use a glibc
base such as `node:20-bookworm-slim` and reinstall dependencies in the image; avoid copying
`node_modules` from Windows into the container.

Example endpoint structure:

```
/api/v1/your-resource
```

---

# Middleware

## Global Error Handler

```
src/middlewares/error.middleware.ts
```

Must be registered last in `app.ts`.

---

## Async Handler Utility

```
src/utils/async-handler.ts
```

Wraps async controllers to automatically forward errors to the global error handler.

---

# Error Handling Strategy

Centralized error system located in:

```
src/utils/errors/
```

Includes:

* `AppError.ts` → Custom error class
* `error-helpers.ts` → Error factory helpers
* `errorCodes.ts` → Centralized error codes

Ensures consistent API error responses across the application.

---

# Standard API Response

Response wrapper utility:

```
src/utils/api-response.ts
```

Used to maintain a consistent response format across all endpoints.

---

# Shared Services

Reusable cross-module services:

```
src/shared/services/
```

Used for logic that does not belong to a single feature module (e.g., external integrations, reusable domain services, etc.).

---

# Testing

Tests are located in:

```
__tests__/
```

Run tests:

```bash
npm run test
```

Jest configuration:

```
jest.config.js
```

---

# Docker

Docker support is included.

Build and run:

```bash
docker compose up --build
```

Relevant files:

* `Dockerfile`
* `compose.yaml`
* `.DockerIgnore`

---

# Linting

ESLint configuration:

```
eslint.config.ts
```

Run linting:

```bash
npm run lint
```

---

# Authentication

Module: `src/modules/auth/` (guards live in `src/middlewares/auth.middleware.ts`).

**Model:** short-lived JWT access token (15 min) + single-use rotating refresh token (30 days, stored hashed, reuse detection revokes the whole session). Login by **email or phone** + password (bcrypt).

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| POST | `/api/v1/auth/register` | Public* | Create organization + owner (`*` set `ALLOW_PUBLIC_REGISTRATION=false` to disable) |
| POST | `/api/v1/auth/login` | Public | Sign in (5 failures → 15 min lockout) |
| POST | `/api/v1/auth/refresh` | Public | Rotate refresh token, get new access token |
| POST | `/api/v1/auth/logout` | Public | Revoke this session (needs the refresh token) |
| POST | `/api/v1/auth/logout-all` | Authenticated | Revoke every session |
| GET | `/api/v1/auth/me` | Authenticated | Current user + organization |
| POST | `/api/v1/auth/change-password` | Authenticated | Change password, sign out other devices |
| POST | `/api/v1/auth/forgot-password` | Public | Email a single-use reset link |
| POST | `/api/v1/auth/reset-password` | Public | Set a new password with the emailed token |
| POST | `/api/v1/auth/staff` | Owner, Manager | Create MANAGER / ATTENDANT / CASHIER users |

Protect any other route with the middlewares:

```ts
import { authenticate, authorize } from "@/middlewares/auth.middleware.js";

router.post("/pricing-rules", authenticate, authorize("PARKING_OWNER"), controller.create);
// inside a controller: req.user = { id, organizationId, role, name, email, phone }
```

Set `JWT_ACCESS_SECRET` (32+ chars) in `.env.development` before starting — see `.env.example`.
Database commands such as `npm run db:studio` and `npm run db:migrate` use `.env.development` when `NODE_ENV` is not set. Set `NODE_ENV` to `staging` or `production` to use the corresponding environment file. Migrations are in `src/db/migrations`.

**Tests:** `npm test` runs unit tests. To also run the end-to-end auth suite, point it at a throwaway Postgres database:

```bash
TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/parkflow_test npm test
```

---

# Running the Project

## Development

```bash
npm install
npm run dev
```

## Production

```bash
npm run build
npm start
```

---

# Entry Points

* `app.ts` → Express application configuration
* `server.ts` → Server bootstrap and startup logic

---

# Design Principles

* Clear separation of concerns
* Modular feature-based architecture
* Centralized error handling
* Typed database layer
* Scalable structure
* Docker-ready
* Clean and maintainable codebase
# parkflow-backend
# parkflow-development
