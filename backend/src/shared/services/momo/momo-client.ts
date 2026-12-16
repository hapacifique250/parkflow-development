import { config } from "@/config/env.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import { maskPhoneNumber, toMtnMsisdn } from "@/modules/payments/payment.utils.js";
import type {
  MomoRequestToPayPayload,
  MomoTokenResponse,
  MomoTransactionStatusResponse,
  RequestToPayInput,
} from "./momo.types.js";

export interface MomoClientOptions {
  enabled?: boolean;
  baseUrl?: string;
  targetEnvironment?: string;
  collectionSubscriptionKey?: string;
  apiUser?: string;
  apiKey?: string;
  callbackHost?: string;
  callbackUrl?: string;
  currency?: string;
  requestTimeoutMs?: number;
  tokenCacheBufferSeconds?: number;
}

export class MomoClient {
  private enabled: boolean;
  private baseUrl: string;
  private targetEnvironment: string;
  private collectionSubscriptionKey: string;
  private apiUser: string;
  private apiKey: string;
  private callbackUrl?: string;
  private currency: string;
  private requestTimeoutMs: number;
  private tokenCacheBufferSeconds: number;

  private cachedToken: string | null = null;
  private tokenExpiresAt = 0;

  constructor(options?: MomoClientOptions) {
    this.enabled = options?.enabled ?? config.momo.enabled;
    this.baseUrl = (options?.baseUrl ?? config.momo.baseUrl).replace(/\/$/, "");
    this.targetEnvironment = options?.targetEnvironment ?? config.momo.targetEnvironment;
    this.collectionSubscriptionKey =
      options?.collectionSubscriptionKey ?? config.momo.subscriptionKey ?? "";
    this.apiUser = options?.apiUser ?? config.momo.apiUser ?? "";
    this.apiKey = options?.apiKey ?? config.momo.apiKey ?? "";
    this.callbackUrl = options?.callbackUrl ?? config.momo.callbackUrl;
    this.currency = options?.currency ?? config.momo.currency;
    this.requestTimeoutMs = options?.requestTimeoutMs ?? config.momo.requestTimeoutMs;
    this.tokenCacheBufferSeconds =
      options?.tokenCacheBufferSeconds ?? config.momo.tokenCacheBufferSeconds;
  }

  /**
   * Resets the in-memory token cache (useful in tests or when forcing invalidation).
   */
  public clearTokenCache(): void {
    this.cachedToken = null;
    this.tokenExpiresAt = 0;
  }

  /**
   * Fetches an OAuth 2.0 access token using MTN Collections API credentials.
   * Caches token in-memory until near expiration.
   */
  public async getAccessToken(forceRefresh = false): Promise<string> {
    if (!this.enabled) {
      throw new AppError(
        ERROR_CODES.MOMO_DISABLED,
        "MTN Mobile Money payments are currently disabled."
      );
    }

    if (!this.collectionSubscriptionKey || !this.apiUser || !this.apiKey) {
      throw new AppError(
        ERROR_CODES.PAYMENT_PROVIDER_ERROR,
        "MTN Mobile Money credentials are missing or incomplete."
      );
    }

    const now = Date.now();
    const bufferMs = this.tokenCacheBufferSeconds * 1000;
    if (!forceRefresh && this.cachedToken && now < this.tokenExpiresAt - bufferMs) {
      return this.cachedToken;
    }

    const tokenUrl = `${this.baseUrl}/collection/token/`;
    const basicAuth = Buffer.from(`${this.apiUser}:${this.apiKey}`).toString("base64");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);

    try {
      const response = await fetch(tokenUrl, {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "Ocp-Apim-Subscription-Key": this.collectionSubscriptionKey,
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        console.error(
          `[MomoClient] Failed to obtain access token (status: ${response.status})`
        );
        throw new AppError(
          ERROR_CODES.PAYMENT_PROVIDER_ERROR,
          `MTN MoMo token generation failed with status ${response.status}: ${errorText}`
        );
      }

      const data = (await response.json()) as MomoTokenResponse;
      if (!data.access_token) {
        throw new AppError(
          ERROR_CODES.PAYMENT_PROVIDER_ERROR,
          "MTN MoMo returned an invalid token response structure."
        );
      }

      this.cachedToken = data.access_token;
      this.tokenExpiresAt = Date.now() + (data.expires_in ?? 3600) * 1000;
      return this.cachedToken;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new AppError(
          ERROR_CODES.PAYMENT_PROVIDER_UNAVAILABLE,
          "MTN MoMo token service timed out."
        );
      }
      if (err instanceof AppError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      throw new AppError(
        ERROR_CODES.PAYMENT_PROVIDER_UNAVAILABLE,
        `MTN MoMo token service unreachable: ${message}`
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Initiates a RequestToPay on the MTN Collections API.
   * MTN returns HTTP 202 Accepted when the request is queued for the user.
   */
  public async requestToPay(
    input: RequestToPayInput
  ): Promise<{ referenceId: string; status: "ACCEPTED" }> {
    if (!this.enabled) {
      throw new AppError(
        ERROR_CODES.MOMO_DISABLED,
        "MTN Mobile Money payments are currently disabled."
      );
    }

    const msisdn = toMtnMsisdn(input.payerPhone);
    const masked = maskPhoneNumber(input.payerPhone);

    const payload: MomoRequestToPayPayload = {
      amount: String(input.amount),
      currency: input.currency || this.currency,
      externalId: input.externalId,
      payer: {
        partyIdType: "MSISDN",
        partyId: msisdn,
      },
      payerMessage: input.payerMessage || `Payment for ticket ${input.externalId}`,
      payeeNote: input.payeeNote || "ParkFlow Parking",
    };

    const makeRequest = async (token: string) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);

      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        "X-Reference-Id": input.referenceId,
        "X-Target-Environment": this.targetEnvironment,
        "Ocp-Apim-Subscription-Key": this.collectionSubscriptionKey,
        "Content-Type": "application/json",
      };

      if (this.callbackUrl) {
        headers["X-Callback-Url"] = this.callbackUrl;
      }

      try {
        return await fetch(`${this.baseUrl}/collection/v1_0/requesttopay`, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
    };

    try {
      let token = await this.getAccessToken();
      let response = await makeRequest(token);

      // Handle token expiration/invalid 401 retry
      if (response.status === 401) {
        console.warn("[MomoClient] Received 401 on requestToPay, refreshing token and retrying...");
        token = await this.getAccessToken(true);
        response = await makeRequest(token);
      }

      if (response.status === 202) {
        return { referenceId: input.referenceId, status: "ACCEPTED" };
      }

      const errorBody = await response.text().catch(() => "");
      console.error(
        `[MomoClient] requestToPay failed for ref=${input.referenceId}, phone=${masked}, status=${response.status}`
      );
      throw new AppError(
        ERROR_CODES.PAYMENT_PROVIDER_ERROR,
        `MTN MoMo payment initiation failed with status ${response.status}: ${errorBody}`
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new AppError(
          ERROR_CODES.PAYMENT_PROVIDER_UNAVAILABLE,
          "MTN MoMo payment initiation request timed out."
        );
      }
      if (err instanceof AppError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      throw new AppError(
        ERROR_CODES.PAYMENT_PROVIDER_UNAVAILABLE,
        `MTN MoMo payment service unreachable: ${message}`
      );
    }
  }

  /**
   * Retrieves the current transaction status from the MTN Collections API.
   */
  public async getTransactionStatus(
    referenceId: string
  ): Promise<MomoTransactionStatusResponse> {
    if (!this.enabled) {
      throw new AppError(
        ERROR_CODES.MOMO_DISABLED,
        "MTN Mobile Money payments are currently disabled."
      );
    }

    const makeRequest = async (token: string) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);

      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        "X-Target-Environment": this.targetEnvironment,
        "Ocp-Apim-Subscription-Key": this.collectionSubscriptionKey,
      };

      try {
        return await fetch(
          `${this.baseUrl}/collection/v1_0/requesttopay/${encodeURIComponent(referenceId)}`,
          {
            method: "GET",
            headers,
            signal: controller.signal,
          }
        );
      } finally {
        clearTimeout(timeout);
      }
    };

    try {
      let token = await this.getAccessToken();
      let response = await makeRequest(token);

      if (response.status === 401) {
        console.warn("[MomoClient] Received 401 on status query, refreshing token and retrying...");
        token = await this.getAccessToken(true);
        response = await makeRequest(token);
      }

      if (response.status === 404) {
        throw new AppError(
          ERROR_CODES.PAYMENT_NOT_FOUND,
          `Transaction ${referenceId} not found on MTN MoMo.`
        );
      }

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "");
        console.error(
          `[MomoClient] getTransactionStatus failed for ref=${referenceId}, status=${response.status}`
        );
        throw new AppError(
          ERROR_CODES.PAYMENT_PROVIDER_ERROR,
          `MTN MoMo status check failed with status ${response.status}: ${errorBody}`
        );
      }

      return (await response.json()) as MomoTransactionStatusResponse;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new AppError(
          ERROR_CODES.PAYMENT_PROVIDER_UNAVAILABLE,
          "MTN MoMo status query timed out."
        );
      }
      if (err instanceof AppError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      throw new AppError(
        ERROR_CODES.PAYMENT_PROVIDER_UNAVAILABLE,
        `MTN MoMo service unreachable: ${message}`
      );
    }
  }
}

export const momoClient = new MomoClient();
