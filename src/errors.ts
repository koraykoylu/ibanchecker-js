export interface IbanCheckerErrorOptions {
  status?: number;
  errorCode?: string;
  response?: unknown;
}

/** Base class for every error this client throws. */
export class IbanCheckerError extends Error {
  readonly status?: number;
  readonly errorCode?: string;
  readonly response?: unknown;

  constructor(message: string, options: IbanCheckerErrorOptions = {}) {
    super(message);
    this.name = new.target.name;
    this.status = options.status;
    this.errorCode = options.errorCode;
    this.response = options.response;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** The request was malformed (HTTP 400). `errorCode` is `"TOO_MANY_IBANS"` for
 * a bulk call over the size the plan or the trial takes, `"TEXT_TOO_LONG"` for
 * an extraction that is too long, `"INVALID_IDEMPOTENCY_KEY"` for a key of the
 * wrong shape, and `"INVALID_QR_FIELD"` for a payment QR code that cannot be
 * drawn (`response.field` names the field). */
export class BadRequestError extends IbanCheckerError {}

/** The API key is missing, invalid, or inactive (HTTP 401). Validation, bulk
 * validation, extraction and BIC lookups raise this when no key was given: the
 * client sends the request without a key and the error comes from the API's
 * 401. Only country format lookups work without a key. */
export class AuthenticationError extends IbanCheckerError {}

/** The requested country code or BIC was not found (HTTP 404). */
export class NotFoundError extends IbanCheckerError {}

/** A limit was exceeded (HTTP 429): the monthly quota, shared by all keys of
 * the same email address (`errorCode` `"QUOTA_EXCEEDED"`, also when one call
 * costs more than the requests left this month) or, for country format lookups
 * with or without a key, the hourly per-IP limit (`"RATE_LIMIT_EXCEEDED"`). */
export class RateLimitError extends IbanCheckerError {}

/** An unexpected server-side error (HTTP 5xx), or any other status without a
 * class of its own. That includes HTTP 403 when the key's plan does not cover
 * the endpoint: `errorCode` is `"PLAN_REQUIRED"`, and `response.required_plan`
 * (`"basic"` or `"growth"`) and `response.upgrade_url` say which plan it needs
 * and where to get it. */
export class APIError extends IbanCheckerError {}
