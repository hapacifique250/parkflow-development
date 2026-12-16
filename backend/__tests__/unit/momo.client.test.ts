/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { MomoClient } from "@/shared/services/momo/momo-client.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import { AppError } from "@/utils/errors/AppError.js";

describe("MomoClient", () => {
  const originalFetch = global.fetch;

  let client: MomoClient;

  beforeEach(() => {
    client = new MomoClient({
      enabled: true,
      baseUrl: "https://sandbox.momodeveloper.mtn.com",
      targetEnvironment: "sandbox",
      collectionSubscriptionKey: "sub-key-123",
      apiUser: "user-456",
      apiKey: "key-789",
      callbackUrl: "https://api.parkflow.rw/api/v1/payments/webhooks/mtn-momo",
      currency: "RWF",
      requestTimeoutMs: 5000,
      tokenCacheBufferSeconds: 30,
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("fails when client is disabled", async () => {
    const disabledClient = new MomoClient({ enabled: false });
    await expect(disabledClient.getAccessToken()).rejects.toThrow(AppError);
    await expect(
      disabledClient.requestToPay({
        referenceId: "ref-1",
        amount: 1000,
        currency: "RWF",
        externalId: "PKG-001",
        payerPhone: "0788123456",
      })
    ).rejects.toThrow(AppError);
  });

  it("generates and caches access token", async () => {
    let fetchCalls = 0;
    global.fetch = jest.fn(async (url: any) => {
      fetchCalls++;
      if (String(url).includes("/collection/token/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "mock-jwt-token-123",
            token_type: "access_token",
            expires_in: 3600,
          }),
        } as any;
      }
      throw new Error(`Unexpected url: ${url}`);
    }) as any;

    const token1 = await client.getAccessToken();
    expect(token1).toBe("mock-jwt-token-123");
    expect(fetchCalls).toBe(1);

    // Call again - should be served from memory cache without another network call
    const token2 = await client.getAccessToken();
    expect(token2).toBe("mock-jwt-token-123");
    expect(fetchCalls).toBe(1);

    // Force refresh
    const token3 = await client.getAccessToken(true);
    expect(token3).toBe("mock-jwt-token-123");
    expect(fetchCalls).toBe(2);
  });

  it("dispatches requestToPay with correct headers and payload", async () => {
    let capturedHeaders: any = null;
    let capturedBody: any = null;

    global.fetch = jest.fn(async (url: any, init: any) => {
      if (String(url).includes("/collection/token/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "mock-jwt-token-123",
            expires_in: 3600,
          }),
        } as any;
      }

      if (String(url).includes("/collection/v1_0/requesttopay")) {
        capturedHeaders = init?.headers;
        capturedBody = JSON.parse(init?.body as string);
        return {
          ok: true,
          status: 202,
          text: async () => "",
        } as any;
      }

      throw new Error(`Unexpected url: ${url}`);
    }) as any;

    const res = await client.requestToPay({
      referenceId: "test-reference-uuid",
      amount: 1500,
      currency: "RWF",
      externalId: "PKG-20261110-000001",
      payerPhone: "0788123456",
      payerMessage: "Parking payment",
      payeeNote: "ParkFlow Downtown",
    });

    expect(res).toEqual({
      referenceId: "test-reference-uuid",
      status: "ACCEPTED",
    });

    expect(capturedHeaders["Authorization"]).toBe("Bearer mock-jwt-token-123");
    expect(capturedHeaders["X-Reference-Id"]).toBe("test-reference-uuid");
    expect(capturedHeaders["X-Target-Environment"]).toBe("sandbox");
    expect(capturedHeaders["Ocp-Apim-Subscription-Key"]).toBe("sub-key-123");

    expect(capturedBody).toEqual({
      amount: "1500",
      currency: "RWF",
      externalId: "PKG-20261110-000001",
      payer: {
        partyIdType: "MSISDN",
        partyId: "250788123456",
      },
      payerMessage: "Parking payment",
      payeeNote: "ParkFlow Downtown",
    });
  });

  it("handles 401 by refreshing token and retrying requestToPay", async () => {
    let requestAttempts = 0;
    let tokenRequests = 0;

    global.fetch = jest.fn(async (url: any) => {
      if (String(url).includes("/collection/token/")) {
        tokenRequests++;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_token: `token-${tokenRequests}`,
            expires_in: 3600,
          }),
        } as any;
      }

      if (String(url).includes("/collection/v1_0/requesttopay")) {
        requestAttempts++;
        if (requestAttempts === 1) {
          return {
            ok: false,
            status: 401,
            text: async () => "Unauthorized",
          } as any;
        }
        return {
          ok: true,
          status: 202,
          text: async () => "",
        } as any;
      }

      throw new Error(`Unexpected url: ${url}`);
    }) as any;

    const res = await client.requestToPay({
      referenceId: "ref-retry-test",
      amount: 500,
      currency: "RWF",
      externalId: "PKG-002",
      payerPhone: "+250788123456",
    });

    expect(res.status).toBe("ACCEPTED");
    expect(requestAttempts).toBe(2);
    expect(tokenRequests).toBe(2);
  });

  it("retrieves transaction status from MTN", async () => {
    global.fetch = jest.fn(async (url: any) => {
      if (String(url).includes("/collection/token/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "token-1",
            expires_in: 3600,
          }),
        } as any;
      }

      if (String(url).includes("/collection/v1_0/requesttopay/my-ref-id")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            amount: "1000",
            currency: "RWF",
            financialTransactionId: "fin-trans-999",
            externalId: "PKG-001",
            payer: { partyIdType: "MSISDN", partyId: "250788123456" },
            status: "SUCCESSFUL",
          }),
        } as any;
      }

      throw new Error(`Unexpected url: ${url}`);
    }) as any;

    const status = await client.getTransactionStatus("my-ref-id");
    expect(status.status).toBe("SUCCESSFUL");
    expect(status.financialTransactionId).toBe("fin-trans-999");
  });

  it("throws PAYMENT_NOT_FOUND when status endpoint returns 404", async () => {
    global.fetch = jest.fn(async (url: any) => {
      if (String(url).includes("/collection/token/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "token-1",
            expires_in: 3600,
          }),
        } as any;
      }

      if (String(url).includes("/collection/v1_0/requesttopay/unknown-ref")) {
        return {
          ok: false,
          status: 404,
          text: async () => "Not Found",
        } as any;
      }

      throw new Error(`Unexpected url: ${url}`);
    }) as any;

    try {
      await client.getTransactionStatus("unknown-ref");
      throw new Error("Should have thrown");
    } catch (err: any) {
      expect(err).toBeInstanceOf(AppError);
      expect(err.code).toBe(ERROR_CODES.PAYMENT_NOT_FOUND.code);
    }
  });
});
