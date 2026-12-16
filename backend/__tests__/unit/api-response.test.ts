/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, jest } from "@jest/globals";
import type { Response } from "express";
import { ApiResponse, sendSuccess } from "@/utils/api-response.js";

const mockResponse = () => {
  const res = {} as Partial<Response>;
  res.status = jest.fn().mockReturnValue(res) as any;
  res.json = jest.fn().mockReturnValue(res) as any;
  res.send = jest.fn().mockReturnValue(res) as any;
  return res as Response;
};

describe("ApiResponse utility", () => {
  it("sends standard success response with status 200", () => {
    const res = mockResponse();
    sendSuccess(res, { id: 1, name: "Test" }, { message: "Success" });

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: { id: 1, name: "Test" },
        message: "Success",
        meta: expect.objectContaining({
          timestamp: expect.any(String),
        }),
      })
    );
  });

  it("sends 201 Created response using ApiResponse.created", () => {
    const res = mockResponse();
    ApiResponse.created(res, { id: 2 }, "Item created");

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: { id: 2 },
        message: "Item created",
      })
    );
  });

  it("sends paginated response using ApiResponse.paginated", () => {
    const res = mockResponse();
    ApiResponse.paginated(
      res,
      [{ id: 1 }, { id: 2 }],
      { page: 1, limit: 10, total: 2, totalPages: 1 },
      "Items loaded"
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: [{ id: 1 }, { id: 2 }],
        message: "Items loaded",
        meta: expect.objectContaining({
          pagination: expect.objectContaining({
            page: 1,
            limit: 10,
            total: 2,
            totalPages: 1,
          }),
        }),
      })
    );
  });

  it("sends 204 No Content response using ApiResponse.noContent", () => {
    const res = mockResponse();
    ApiResponse.noContent(res);

    expect(res.status).toHaveBeenCalledWith(204);
    expect(res.send).toHaveBeenCalled();
  });
});
