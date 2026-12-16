import { describe, expect, it } from "@jest/globals";
import express from "express";
import request from "supertest";
import { config } from "@/config/env.js";
import { errorHandler } from "@/middlewares/error.middleware.js";
import { photoUpload } from "@/middlewares/photo-upload.middleware.js";

const app = express();
app.post("/upload", photoUpload, (req, res) => res.json({ file: req.file?.fieldname ?? null }));
app.use(errorHandler);

describe("photo multipart middleware", () => {
  it("rejects non-multipart requests with the photo-specific status", async () => {
    const response = await request(app).post("/upload").send({});
    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe("MULTIPART_REQUIRED");
  });

  it("maps unexpected file fields to a client error naming the field", async () => {
    const response = await request(app)
      .post("/upload")
      .attach("vehicleImage", Buffer.from("file"), "image.jpg");
    expect(response.status).toBe(400);
    expect(response.body.error.details.field).toBe("vehicleImage");
  });

  it("maps multer size-limit errors without exposing raw multer errors", async () => {
    const response = await request(app)
      .post("/upload")
      .attach("photo", Buffer.alloc(config.storage.maxBytes + 1), "large.jpg");
    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe("PHOTO_TOO_LARGE");
  });
});
