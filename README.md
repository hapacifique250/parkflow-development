# ParkFlow

ParkFlow is a full-stack parking management application with an Express/TypeScript backend and a React/Vite frontend.

## Repository layout

- `backend/` - REST API, authentication, database, payments, photo storage, and tests
- `frontend/` - React web application

Component documentation:

- [Backend README](backend/README.md)
- [Frontend README](frontend/README.md)

## Prerequisites

- Node.js 20 or later
- npm
- PostgreSQL
- Supabase account (or `STORAGE_PROVIDER=memory` for local photo testing)

## Quick start

### 1. Configure the backend

```sh
cd backend
cp .env.example .env.development
npm install
```

Update `.env.development` with the PostgreSQL connection, JWT secret, frontend URL, and storage settings. At minimum, set:

- `DATABASE_URL`
- `JWT_ACCESS_SECRET`
- `WEB_APP_URL`
- `STORAGE_PROVIDER`

For Supabase Storage, also set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

Start the database schema and storage bucket:

```sh
npm run db:push
npm run storage:ensure-bucket
```

Start the API:

```sh
npm run dev
```

The API normally runs at `http://localhost:3000`. Swagger documentation is available at `http://localhost:3000/doc`.

### 2. Configure the frontend

Open a second terminal:

```sh
cd frontend
npm install
npm run dev
```

The frontend normally runs at `http://localhost:5173`. It proxies `/api` and `/health` to `http://localhost:3000` by default. Set `VITE_PROXY_TARGET` to change the backend target.

## Environment

The frontend can use `VITE_API_BASE_URL` to override the API base URL. If it is not set, the app uses `/api/v1` and the Vite development proxy.

Backend environment variables are validated in `backend/src/config/env.ts`. Use `backend/.env.example` as the configuration reference.

## Docker

The backend includes Docker Compose support:

```sh
cd backend
docker compose up --build
```

Docker Compose loads `backend/.env.development` and exposes the API on port `3000` by default.

## Tests and quality checks

### Backend

```sh
cd backend
npm test
npm run lint
npm run build
```

### Frontend

```sh
cd frontend
npm run lint
npm run build
npm run preview
```

## API structure

Backend endpoints are grouped under `/api/v1`, including authentication, organizations, parking lots, slots, parking sessions, pricing rules, vehicles, and payments.
