/* eslint-disable @typescript-eslint/no-explicit-any */

export interface BbanField {
  label?: string;
  length?: number;
  type?: string;
  description?: string;
  /** The untouched field object from the API response. */
  raw: Record<string, unknown>;
}

/** The bank's logo as the ibanchecker.cash result card shows it. The logos are
 * the banks' trademarks, provided to identify the bank. */
export interface BankLogo {
  /** File to draw on a light background. */
  onLight: string;
  /** File to draw on a dark background; the same URL as `onLight` when one
   * file reads on both. */
  onDark: string;
  /** `true` when `onDark` has no dark variant: on a dark surface, draw it on a
   * light chip. */
  darkNeedsLightBacking: boolean;
  format: "svg" | "png" | "webp";
  raw: Record<string, unknown>;
}

export type PaymentWarningCode =
  | "BANK_MERGED"
  | "BANK_CLOSED"
  | "BANK_CODE_WITHDRAWN"
  | "BANK_NOTICE"
  | "SORT_CODE_MISMATCH"
  | "NATIONAL_CHECK_FAILED";

/** One thing to read before paying the account. */
export interface PaymentWarning {
  code: PaymentWarningCode;
  message: string;
  /** The bank that took over, where one is held. */
  successor: string | null;
  /** The address the notice comes from, where one is held. */
  source: string | null;
  raw: Record<string, unknown>;
}

/** The bank's standing and the warnings a payer should read. None of it
 * changes `valid`, and it does not say whether the account exists or whose it
 * is. */
export interface PaymentCheck {
  /** `null` when no bank is held for the code. */
  bankStatus: "active" | "merged" | "closed" | null;
  /** `true` when the national register has withdrawn the bank code while the
   * institution goes on. */
  bankCodeWithdrawn: boolean | null;
  warnings: PaymentWarning[];
  raw: Record<string, unknown>;
}

/** The bank's place in the EPC registers on the day of the call. A flag is
 * `null` when it is not known, and all five are `null` for a bank that has
 * closed or merged. */
export interface SchemeParticipation {
  /** SEPA Credit Transfer. */
  sct: boolean | null;
  /** SEPA Instant Credit Transfer. */
  sctInst: boolean | null;
  /** SEPA Direct Debit Core. */
  sddCore: boolean | null;
  /** SEPA Direct Debit B2B. */
  sddB2b: boolean | null;
  /** Verification of Payee, as a responding bank that is ready for operations. */
  vop: boolean | null;
  raw: Record<string, unknown>;
}

/** Result of validating one IBAN.
 *
 * `valid` is the primary flag. When it is `false`, only `iban`, `formatted`,
 * `country`, `countryName`, `error` and `errorCode` are populated.
 */
export interface ValidationResult {
  valid: boolean;
  iban: string;
  formatted?: string | null;
  checkDigits?: string | null;
  bban?: string | null;
  country?: string | null;
  countryName?: string | null;
  bankName?: string | null;
  bankType?: string | null;
  bic?: string | null;
  bankCity?: string | null;
  /** `null` when no verified logo is held for the bank. */
  bankLogo?: BankLogo | null;
  bankCode?: string | null;
  branchCode?: string | null;
  accountNumber?: string | null;
  /** Informational domestic account check digit beyond the IBAN's own MOD-97
   * (e.g. Germany's per-bank Pruefziffer, the UK sort-code + account modulus
   * check). `true` means it matches, `false` means a likely transcription
   * error, `null` means no such scheme applies to this country. This never
   * affects `valid`. */
  nationalCheckValid?: boolean | null;
  currency?: string | null;
  currencyName?: string | null;
  transferType?: string | null;
  sepa?: boolean | null;
  flag?: string | null;
  /** What to read before paying the account. Basic plan and above; `null`
   * below it, on trial calls and on an invalid IBAN. */
  paymentCheck?: PaymentCheck | null;
  /** Starter plan and above; `null` below it, on trial calls, on an invalid
   * IBAN and when the bank is not in the directory. */
  schemes?: SchemeParticipation | null;
  error?: string;
  errorCode?: string;
  /** The untouched response body. */
  raw: Record<string, unknown>;
}

/** Result of a bulk validation or text extraction call: the per-IBAN
 * {@link ValidationResult} list plus the summary counts. */
export interface BatchResult {
  count: number;
  validCount: number;
  invalidCount: number;
  results: ValidationResult[];
  raw: Record<string, unknown>;
}

/** IBAN format specification for a single country. */
export interface FormatSpec {
  countryCode?: string;
  countryName?: string;
  length?: number;
  currency?: string;
  currencyName?: string;
  sepa?: boolean;
  swift?: boolean;
  formatString?: string;
  example?: string;
  bbanFields: BbanField[];
  raw: Record<string, unknown>;
}

/** The registered office as a public register gives it. For a foreign bank's
 * branch it can be the bank's office abroad. */
export interface RegisteredOffice {
  /** The whole address on one line. */
  address: string;
  postalCode: string | null;
  city: string | null;
  countryCode: string;
  /** `gleif`, or `giava` for Banca d'Italia's register. */
  source: "gleif" | "giava";
  raw: Record<string, unknown>;
}

/** The group a bank belongs to. */
export interface ParentCompany {
  name: string;
  legalName: string | null;
  countryCode: string;
  countryName: string;
  lei: string | null;
  raw: Record<string, unknown>;
}

/** Bank identification for a SWIFT/BIC code. */
export interface BankRecord {
  bic?: string;
  bic8?: string;
  bankCode?: string;
  countryCode?: string;
  locationCode?: string;
  branchCode?: string | null;
  bankName?: string;
  /** `null` when no verified logo is held for the bank. */
  bankLogo?: BankLogo | null;
  city?: string | null;
  countryName?: string;
  sepa?: boolean | null;
  type?: string | null;
  status?: string | null;
  address?: string | null;
  postalCode?: string | null;
  schemes?: SchemeParticipation | null;
  /** The Legal Entity Identifier GLEIF maps to the BIC. */
  lei?: string | null;
  /** The date a lapsed LEI registration fell due, as `YYYY-MM-DD`. */
  leiLapsedSince?: string | null;
  registeredOffice?: RegisteredOffice | null;
  /** `null` when no parent is held, which does not mean the bank is
   * independent. */
  parentCompany?: ParentCompany | null;
  raw: Record<string, unknown>;
}

function bbanFieldFromApi(data: any): BbanField {
  return {
    label: data.label,
    length: data.length,
    type: data.type,
    description: data.description,
    raw: data,
  };
}

function bankLogoFromApi(data: any): BankLogo | null {
  if (!data || typeof data !== "object") return null;
  return {
    onLight: data.on_light,
    onDark: data.on_dark,
    darkNeedsLightBacking: Boolean(data.dark_needs_light_backing),
    format: data.format,
    raw: data,
  };
}

function paymentCheckFromApi(data: any): PaymentCheck | null {
  if (!data || typeof data !== "object") return null;
  return {
    bankStatus: data.bank_status ?? null,
    bankCodeWithdrawn: data.bank_code_withdrawn ?? null,
    warnings: Array.isArray(data.warnings)
      ? data.warnings.map((w: any) => ({
          code: w.code,
          message: w.message,
          successor: w.successor ?? null,
          source: w.source ?? null,
          raw: w,
        }))
      : [],
    raw: data,
  };
}

function schemesFromApi(data: any): SchemeParticipation | null {
  if (!data || typeof data !== "object") return null;
  return {
    sct: data.sct ?? null,
    sctInst: data.sct_inst ?? null,
    sddCore: data.sdd_core ?? null,
    sddB2b: data.sdd_b2b ?? null,
    vop: data.vop ?? null,
    raw: data,
  };
}

function registeredOfficeFromApi(data: any): RegisteredOffice | null {
  if (!data || typeof data !== "object") return null;
  return {
    address: data.address,
    postalCode: data.postal_code ?? null,
    city: data.city ?? null,
    countryCode: data.country_code,
    source: data.source,
    raw: data,
  };
}

function parentCompanyFromApi(data: any): ParentCompany | null {
  if (!data || typeof data !== "object") return null;
  return {
    name: data.name,
    legalName: data.legal_name ?? null,
    countryCode: data.country_code,
    countryName: data.country_name,
    lei: data.lei ?? null,
    raw: data,
  };
}

export function validationResultFromApi(data: any): ValidationResult {
  return {
    valid: Boolean(data.valid),
    iban: data.iban ?? "",
    formatted: data.formatted ?? null,
    checkDigits: data.check_digits ?? null,
    bban: data.bban ?? null,
    country: data.country ?? null,
    countryName: data.country_name ?? null,
    bankName: data.bank_name ?? null,
    bankType: data.bank_type ?? null,
    bic: data.bic ?? null,
    bankCity: data.bank_city ?? null,
    bankLogo: bankLogoFromApi(data.bank_logo),
    bankCode: data.bank_code ?? null,
    branchCode: data.branch_code ?? null,
    accountNumber: data.account_number ?? null,
    nationalCheckValid: data.national_check_valid ?? null,
    currency: data.currency ?? null,
    currencyName: data.currency_name ?? null,
    transferType: data.transfer_type ?? null,
    sepa: data.sepa ?? null,
    flag: data.flag ?? null,
    paymentCheck: paymentCheckFromApi(data.payment_check),
    schemes: schemesFromApi(data.schemes),
    error: data.error,
    errorCode: data.error_code,
    raw: data,
  };
}

export function batchResultFromApi(data: any): BatchResult {
  const results = Array.isArray(data.results) ? data.results.map(validationResultFromApi) : [];
  return {
    count: data.count ?? 0,
    validCount: data.valid_count ?? 0,
    invalidCount: data.invalid_count ?? 0,
    results,
    raw: data,
  };
}

export function formatSpecFromApi(data: any): FormatSpec {
  return {
    countryCode: data.country_code,
    countryName: data.country_name,
    length: data.length,
    currency: data.currency,
    currencyName: data.currency_name,
    sepa: data.sepa,
    swift: data.swift,
    formatString: data.format_string,
    example: data.example,
    bbanFields: Array.isArray(data.bban_fields) ? data.bban_fields.map(bbanFieldFromApi) : [],
    raw: data,
  };
}

export function bankRecordFromApi(data: any): BankRecord {
  return {
    bic: data.bic,
    bic8: data.bic8,
    bankCode: data.bank_code,
    countryCode: data.country_code,
    locationCode: data.location_code,
    branchCode: data.branch_code ?? null,
    bankName: data.bank_name,
    bankLogo: bankLogoFromApi(data.bank_logo),
    city: data.city ?? null,
    countryName: data.country_name,
    sepa: data.sepa ?? null,
    type: data.type ?? null,
    status: data.status ?? null,
    address: data.address ?? null,
    postalCode: data.postal_code ?? null,
    schemes: schemesFromApi(data.schemes),
    lei: data.lei ?? null,
    leiLapsedSince: data.lei_lapsed_since ?? null,
    registeredOffice: registeredOfficeFromApi(data.registered_office),
    parentCompany: parentCompanyFromApi(data.parent_company),
    raw: data,
  };
}
