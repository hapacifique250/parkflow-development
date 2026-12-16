import { describe, expect, it } from "@jest/globals";
import express from "express";
import request from "supertest";
import { requestId } from "@/middlewares/request-id.middleware.js";
import { requireSupportedContentType } from "@/middlewares/request-guards.middleware.js";

const app = express();
app.use(requestId);
app.use(express.json());
app.use("/api", requireSupportedContentType);
app.post("/api", (_req, res) => res.status(204).end());

describe("request guard middleware", () => {
  it("adds a unique request ID response header", async () => {
    const [first, second] = await Promise.all([
      request(app).post("/api").send({ ok: true }),
      request(app).post("/api").send({ ok: true }),
    ]);

    expect(first.headers["x-request-id"]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
    expect(second.headers["x-request-id"]).not.toBe(first.headers["x-request-id"]);
  });

  it("accepts JSON and multipart request bodies", async () => {
    const json = await request(app).post("/api").send({ ok: true });
    const multipart = await request(app).post("/api").field("ok", "true");

    expect(json.status).toBe(204);
    expect(multipart.status).toBe(204);
  });

  it("rejects unsupported request body content types", async () => {
    const response = await request(app)
      .post("/api")
      .set("Content-Type", "text/plain")
      .send("payload");

    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
    expect(response.headers["x-request-id"]).toBeTruthy();
  });
});
