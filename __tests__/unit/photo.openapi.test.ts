import { describe, expect, it } from "@jest/globals";
import { specs } from "@/config/swagger-doc.js";

const asRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected an OpenAPI object.");
  }
  return value as Record<string, unknown>;
};

describe("photo endpoint OpenAPI", () => {
  it("generates valid multipart file-picker requests and reusable photo schemas", () => {
    const document = asRecord(specs);
    const paths = asRecord(document.paths);
    const requestPhotoSchema = (path: string) => {
      const operation = asRecord(asRecord(paths[path]).post);
      const body = asRecord(operation.requestBody);
      const content = asRecord(body.content);
      const multipart = asRecord(content["multipart/form-data"]);
      const schema = asRecord(multipart.schema);
      return asRecord(schema.properties).photo;
    };
    expect(requestPhotoSchema("/api/v1/parking-sessions")).toMatchObject({
      type: "string",
      format: "binary",
    });
    expect(requestPhotoSchema("/api/v1/parking-sessions/{id}/checkout")).toMatchObject({
      type: "string",
      format: "binary",
    });
    const schemas = asRecord(asRecord(document.components).schemas);
    expect(schemas).toHaveProperty("Photo");
    expect(schemas).toHaveProperty("SessionVehicle");
    expect(schemas).toHaveProperty("ErrorResponse");
  });
});
