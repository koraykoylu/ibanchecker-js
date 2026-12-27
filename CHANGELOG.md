# Changelog

## 0.3.0

- `paymentCheck` on `ValidationResult` (Basic plan and above): the bank's status, whether its code has been withdrawn, and the warnings to read before paying the account, each with its source where one is held
- `schemes` on `ValidationResult` (Starter plan and above) and on `BankRecord`: the bank's place in the EPC registers for SCT, SCT Inst, SDD Core, SDD B2B and Verification of Payee
- `paymentQr()`: the EPC payment QR code (GiroCode) for a SEPA account, as an SVG or PNG image
- `validateBulk()` takes an `idempotencyKey`, so a call that timed out can be sent again without being charged twice
- `address`, `postalCode`, `lei`, `leiLapsedSince`, `registeredOffice` and `parentCompany` on `BankRecord`
- A `Transport` can return the body as `bytes` beside the text. Existing transports keep working; only a PNG from `paymentQr()` needs it
- One bulk call takes 500 IBANs on the Basic plan, 2,500 on Starter and 10,000 on Growth and Enterprise. The limit is the API's, so earlier versions of this client have it too

## 0.2.1

Documentation only; the client's behaviour is unchanged.

- The limit of 100 requests an hour on `getFormat` is per IP and applies with or without a key
- The monthly quota is shared by all keys of the same email address
- The error docs name HTTP 400 (an empty IBAN passed to `validate` included) and HTTP 404 beside the other refusals
- Bank logos come with the Basic plan and above; on the Free plan and on trial calls the logo field is empty

## 0.2.0

- `bankLogo` on `ValidationResult` and `BankRecord`, as a new `BankLogo` type: the bank's logo, from the API's new `bank_logo` field on validation, bulk validation, extraction and BIC lookup. It holds a file for light and for dark backgrounds, whether the dark file needs a light backing, and the format; it is empty when no verified logo is held for the bank

## 0.1.2

Documentation only, following changes in the API.

- `lookupBic` now needs an API key: the API answers `401` without one, which the client raises as `AuthenticationError`. `getFormat` is the only method that works without a key, limited to 100 requests an hour per IP
- What a key can call follows its plan: a free key covers `validate` only, `validateBulk` and `lookupBic` need the Basic plan or above, and `extract` needs the Growth plan or above
- A call outside the key's plan gets `403` with `error_code` `PLAN_REQUIRED`, which the client raises as `APIError`
- A key with a verified account can try the methods its plan lacks: bulk validation up to 10 IBANs per call, BIC lookup, and extraction up to 5,000 characters per call. Over that size the API answers `400` with `TOO_MANY_IBANS` or `TEXT_TOO_LONG`, raised as `BadRequestError`
- `validateBulk` counts one request per IBAN and `extract` one per IBAN found (at least one per call); a call that costs more than the requests left this month gets `429` `QUOTA_EXCEEDED`
- README and doc comments updated to match

The client's behaviour does not change.

## 0.1.1

Documentation only; the client's behaviour is unchanged.

- `validate`, `validateBulk` and `extract` now need an API key: the API answers `401` without one, which the client raises as `AuthenticationError`
- A free key covers 100 requests a month; over the limit the API answers `429` with `error_code` `QUOTA_EXCEEDED`, raised as `RateLimitError`
- `getFormat` and `lookupBic` still need no key, limited to 100 requests an hour per IP
- README, doc comments and test fixtures updated to match

## 0.1.0

Initial release.

- `IbanChecker` client: `validate`, `validateBulk`, `extract`, `getFormat`, `lookupBic`
- Zero runtime dependencies, native `fetch`-based transport, injectable `Transport` interface
- Dual ESM/CJS build with TypeScript type declarations
- Typed error hierarchy: `BadRequestError`, `AuthenticationError`, `NotFoundError`, `RateLimitError`, `APIError`
