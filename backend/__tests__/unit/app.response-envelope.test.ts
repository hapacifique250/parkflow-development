import { describe, expect, it } from "@jest/globals";
import request from "supertest";
import app from "@/app.js";

describe("API response envelope", () => {
  it.each(["/", "/health"])("%s returns the standard success envelope", async (path) => {
    const response = await request(app).get(path);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      data: { status: "ok" },
      meta: { timestamp: expect.any(String) },
    });
    expect(response.body.data.currentTime).toEqual(expect.any(String));
  });

  it("returns the standard error envelope for unauthorized requests", async () => {
    const response = await request(app).get("/api/v1/auth/me");

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message: expect.any(String),
        timestamp: expect.any(String),
      },
    });
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.body.error).not.toHaveProperty("stack");
  });

  it("returns the standard error envelope for malformed JSON", async () => {
    const response = await request(app)
      .post("/api/v1/auth/login")
      .set("Content-Type", "application/json")
      .send("{");

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: "BAD_REQUEST",
        message: "Malformed JSON in request body.",
        timestamp: expect.any(String),
      },
    });
  });

  it("returns the standard error envelope for unknown routes", async () => {
    const response = await request(app).get("/api/v1/not-a-route");

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: expect.any(String),
        timestamp: expect.any(String),
      },
    });
  });
});
