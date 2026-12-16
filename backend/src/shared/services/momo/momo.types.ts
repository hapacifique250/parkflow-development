export type MomoPartyIdType = "MSISDN" | "EMAIL" | "PARTY_CODE";

export interface MomoParty {
  partyIdType: MomoPartyIdType;
  partyId: string;
}

export interface MomoRequestToPayPayload {
  amount: string;
  currency: string;
  externalId: string;
  payer: MomoParty;
  payerMessage: string;
  payeeNote: string;
}

export interface MomoTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export type MomoTransactionStatus = "PENDING" | "SUCCESSFUL" | "FAILED";

export interface MomoTransactionStatusResponse {
  amount: string;
  currency: string;
  financialTransactionId?: string;
  externalId: string;
  payer: MomoParty;
  status: MomoTransactionStatus;
  reason?: {
    code?: string;
    message?: string;
  };
}

export interface RequestToPayInput {
  referenceId: string;
  amount: number;
  currency: string;
  externalId: string;
  payerPhone: string;
  payerMessage?: string;
  payeeNote?: string;
}
