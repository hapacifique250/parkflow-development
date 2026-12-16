import express from "express";
import cors from "cors";
import helmet from "helmet";

import routes from "@/app_routes.js";
import { errorHandler, notFoundHandler } from "@/middlewares/error.middleware.js";
import { config } from "@/config/env.js";
import { corsOptions } from '@/config/cors.js';
import { specs, swaggerUi } from '@/config/swagger-doc.js';
import { ApiResponse } from "@/utils/api-response.js";
import { requestId } from "@/middlewares/request-id.middleware.js";
import { requireSupportedContentType, requestTimeout } from "@/middlewares/request-guards.middleware.js";

const app = express();

// Behind a reverse proxy (Nginx, Render, Railway...) set TRUST_PROXY so req.ip
// (used by rate limiting and session metadata) is the real client address.
if (config.trustProxy > 0) {
    app.set("trust proxy", config.trustProxy);
}

// Middleware
// Request id first, so every response and error body can carry it.
app.use(requestId);
app.use(requestTimeout);
app.use(express.json({ limit: "1mb" }));
app.use(cors(corsOptions));
app.use(
    helmet({
        contentSecurityPolicy: false,
        crossOriginEmbedderPolicy: false,
    })
);

// Routes

app.use("/api/v1", requireSupportedContentType, routes);


// Healthcheck
app.get("/health", (_req, res) => {
    return ApiResponse.ok(res, {
        status: "ok",
        currentTime: new Date().toISOString(),
    });
});

app.get("/", (_req, res) => {
    return ApiResponse.ok(res, {
        status: "ok",
        currentTime: new Date().toISOString(),
    });
});


app.use(
    '/api/documentation',
    swaggerUi.serve,
    swaggerUi.setup(specs, {
        swaggerOptions: {
            persistAuthorization: true,
            validatorUrl: null,
            defaultModelsExpandDepth: -1,
        },
        customSiteTitle: 'ParkFlow Backend API Docs',
    })
);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
