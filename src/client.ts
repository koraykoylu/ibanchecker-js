import { VERSION } from "./version.js";
import { FetchTransport, type Transport, type TransportResponse } from "./transport.js";
import {
  APIError,
  AuthenticationError,
  BadRequestError,
  IbanCheckerError,
  NotFoundError,
  RateLimitError,
} from "./errors.js";
import {
  bankRecordFromApi,
  batchResultFromApi,
  formatSpecFromApi,
  validationResultFromApi,
  type BankRecord,
  type BatchResult,
  type FormatSpec,
  type ValidationResult,
} from "./models.js";

export const DEFAULT_BASE_URL = "https://ibanchecker.cash/api/v1";

const STATUS_ERRORS: Record<number, new (message: string, options?: any) => IbanCheckerError> = {
  400: BadRequestError,
  401: AuthenticationError,
  404: NotFoundError,
  429: RateLimitError,
};

export interface IbanCheckerOptions {
  /** Defaults to {@link DEFAULT_BASE_URL}. */
  baseUrl?: string;
  /** Request timeout in milliseconds. Defaults to 10000. */
  timeoutMs?: number;
  /** Inject a custom {@link Transport} instead of the default fetch-based one. */
  transport?: Transport;
}

export interface BulkOptions {
  /** Makes a retry safe: the same key with the same list is answered again
   * within 24 hours without using more requests. 16 to 128 visible ASCII
   * characters, such as `crypto.randomUUID()`. */
  idempotencyKey?: string;
}

/** What a payment QR code carries. */
export interface PaymentQrInput {
  /** A SEPA account. */
  iban: string;
  /** The beneficiary, up to 70 characters. */
  name: string;
  /** Euros, 0.01 to 999999999.99, as a number or a string such as `"49.90"`. */
  amount?: number | string;
  /** Free text, up to 140 characters. */
  reference?: string;
  /** An ISO 11649 reference (`RF...`), instead of `reference`. */
  structuredReference?: string;
  /** Needed for an account outside the EEA whose bank the API does not hold. */
  bic?: string;
  /** A purpose code of up to four characters. */
  purpose?: string;
  /** A note to the payer, up to 70 characters. */
  info?: string;
  /** Defaults to `"svg"`. */
  format?: "svg" | "png";
  /** Width in pixels, 128 to 2048. Defaults to 512. */
  size?: number;
}

/**
 * Client for the ibanchecker.cash IBAN validation API.
 *
 * Validate IBANs across 92 countries, one at a time or up to 10,000 in one
 * request, extract IBANs from free text, look up country format
 * specifications, resolve SWIFT/BIC codes, and draw payment QR codes.
 *
 * Every method except `getFormat` needs an API key; without one the API
 * answers 401 and the call rejects with an {@link AuthenticationError}. What a
 * key can call follows its plan: a free key (100 requests a month) covers
 * `validate` only, `validateBulk`, `lookupBic` and `paymentQr` need the Basic
 * plan or above, and `extract` needs the Growth plan or above. A call outside the key's plan
 * rejects with an {@link APIError} whose `errorCode` is `"PLAN_REQUIRED"`
 * (HTTP 403). A key whose email address has a verified account at
 * https://ibanchecker.cash/dashboard can try the methods its plan lacks: bulk
 * validation up to 10 IBANs per call, BIC lookup, payment QR codes, and
 * extraction up to 5,000 characters per call. Get a free key at https://ibanchecker.cash/api-docs.
 * `getFormat` needs no key; it is limited to 100 requests an hour per IP, with
 * or without one. The monthly quota is shared by all keys of the same email
 * address.
 *
 * @example
 * ```ts
 * import { IbanChecker } from "@ibanchecker/client";
 *
 * const client = new IbanChecker(process.env.IBANCHECKER_API_KEY);
 * const result = await client.validate("DE89 3704 0044 0532 0130 00");
 * if (result.valid) {
 *   console.log(result.bankName, result.bic);
 * }
 * ```
 */
export class IbanChecker {
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly transport: Transport;

  constructor(apiKey?: string, options: IbanCheckerOptions = {}) {
    this.apiKey = apiKey;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.transport = options.transport ?? new FetchTransport(options.timeoutMs ?? 10_000);
  }

  /** Validate a single IBAN. Needs an API key on any plan, including a free
   * key; counts one request. Returns a result with `valid: false` for a
   * malformed IBAN (this is not an error); it rejects on a bad request
   * such as an empty string (HTTP 400), and on auth, quota, server or transport
   * problems. */
  async validate(iban: string): Promise<ValidationResult> {
    const data = await this.request("POST", "/validate", { iban });
    return validationResultFromApi(data);
  }

  /** Validate a list of IBANs in one request: 500 on the Basic plan, 2,500 on
   * Starter, 10,000 on Growth and Enterprise. A key with a verified account can
   * try it with up to 10 IBANs per call. Counts one request per IBAN. Results
   * come back in the same order as the input. */
  async validateBulk(ibans: readonly string[], options: BulkOptions = {}): Promise<BatchResult> {
    const data = await this.request(
      "POST",
      "/validate/bulk",
      { ibans },
      options.idempotencyKey ? { "Idempotency-Key": options.idempotencyKey } : {},
    );
    return batchResultFromApi(data);
  }

  /** Draw the EPC payment QR code (GiroCode) for a SEPA account and return the
   * bytes of the image. Needs an API key on the Basic plan or above, or a key
   * with a verified account to try it. Counts one request; a refused field
   * rejects with a {@link BadRequestError} and counts none. Nothing is stored. */
  async paymentQr(input: PaymentQrInput): Promise<Uint8Array> {
    const { structuredReference, ...rest } = input;
    const response = await this.send(
      "POST",
      "/qr",
      { ...rest, structured_reference: structuredReference },
      { Accept: "image/svg+xml, image/png, application/json" },
    );
    if (response.bytes) return response.bytes;
    if (input.format === "png") {
      throw new IbanCheckerError(
        "The transport returned no `bytes`, and a PNG cannot be read from text.",
      );
    }
    return new TextEncoder().encode(response.body);
  }

  /** Scan free text (emails, invoices) for IBAN-shaped strings and validate
   * each candidate. Up to 50,000 characters per request. Needs an API key on
   * the Growth plan or above; a key with a verified account can try it with up
   * to 5,000 characters per call. Counts one request per IBAN found, at least
   * one per call. */
  async extract(text: string): Promise<BatchResult> {
    const data = await this.request("POST", "/extract", { text });
    return batchResultFromApi(data);
  }

  /** Return the IBAN format specification for an ISO 3166-1 alpha-2 country
   * code (e.g. `"DE"`). The only method that needs no API key; it is limited to
   * 100 requests an hour per IP, with or without one. */
  async getFormat(country: string): Promise<FormatSpec> {
    const data = await this.request("GET", `/formats/${country.toLowerCase()}`);
    return formatSpecFromApi(data);
  }

  /** Resolve an 8 or 11 character ISO 9362 BIC to a bank record. Needs an API
   * key on the Basic plan or above, or a key with a verified account to try
   * it; counts one request. Without a key the API answers 401, raised as
   * {@link AuthenticationError}. */
  async lookupBic(bic: string): Promise<BankRecord> {
    const data = await this.request("GET", `/swift/${bic.toUpperCase()}`);
    return bankRecordFromApi(data);
  }

  private async request(
    method: string,
    path: string,
    jsonBody?: Record<string, unknown>,
    extraHeaders?: Record<string, string>,
  ): Promise<any> {
    return parseJson((await this.send(method, path, jsonBody, extraHeaders)).body);
  }

  private async send(
    method: string,
    path: string,
    jsonBody?: Record<string, unknown>,
    extraHeaders: Record<string, string> = {},
  ): Promise<TransportResponse> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      "User-Agent": `ibanchecker-js/${VERSION}`,
      Accept: "application/json",
      ...extraHeaders,
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }
    let body: string | null = null;
    if (jsonBody !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(jsonBody);
    }

    let response: TransportResponse;
    try {
      response = await this.transport.send(method, url, headers, body);
    } catch (err) {
      throw new IbanCheckerError(`Request to ${url} failed: ${(err as Error).message}`);
    }

    if (response.status >= 400) {
      const parsed = parseJson(response.body);
      const message =
        (typeof parsed === "object" && parsed?.error) || `HTTP ${response.status}`;
      const errorCode = typeof parsed === "object" ? parsed?.error_code : undefined;
      const ErrorClass = STATUS_ERRORS[response.status] ?? APIError;
      throw new ErrorClass(message, {
        status: response.status,
        errorCode,
        response: parsed,
      });
    }

    return response;
  }
}

function parseJson(body: string): any {
  try {
    return body ? JSON.parse(body) : {};
  } catch {
    return {};
  }
}
