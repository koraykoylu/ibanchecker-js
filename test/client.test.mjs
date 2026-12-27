import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import {
  IbanChecker,
  BadRequestError,
  AuthenticationError,
  NotFoundError,
  RateLimitError,
  APIError,
  FetchTransport,
} from "../dist/index.js";

/** A Transport that returns pre-programmed responses instead of hitting the
 * network, and records every call it received. */
class MockTransport {
  constructor(status, body) {
    this.status = status;
    this.body = body;
    this.calls = [];
  }

  async send(method, url, headers, body) {
    this.calls.push({ method, url, headers, body });
    return { status: this.status, body: JSON.stringify(this.body) };
  }
}

test("validate() returns a valid result and does not throw", async () => {
  const transport = new MockTransport(200, {
    valid: true,
    iban: "DE89370400440532013000",
    formatted: "DE89 3704 0044 0532 0130 00",
    country: "DE",
    country_name: "Germany",
    bank_name: "Commerzbank AG Cologne",
    bic: "COBADEFFXXX",
    national_check_valid: true,
  });
  const client = new IbanChecker(undefined, { transport });

  const result = await client.validate("DE89 3704 0044 0532 0130 00");

  assert.equal(result.valid, true);
  assert.equal(result.countryName, "Germany");
  assert.equal(result.bankName, "Commerzbank AG Cologne");
  assert.equal(result.bic, "COBADEFFXXX");
  assert.equal(result.nationalCheckValid, true);
  assert.equal(result.raw.country_name, "Germany");

  assert.equal(transport.calls.length, 1);
  assert.equal(transport.calls[0].method, "POST");
  assert.match(transport.calls[0].url, /\/validate$/);
  assert.deepEqual(JSON.parse(transport.calls[0].body), { iban: "DE89 3704 0044 0532 0130 00" });
});

test("validate() returns valid:false for a malformed IBAN without throwing", async () => {
  const transport = new MockTransport(200, {
    valid: false,
    iban: "INVALIDIBAN123",
    country: "IN",
    country_name: "Unknown",
    error: '"IN" is not a recognized IBAN country code.',
    error_code: "INVALID_COUNTRY",
  });
  const client = new IbanChecker(undefined, { transport });

  const result = await client.validate("INVALIDIBAN123");

  assert.equal(result.valid, false);
  assert.equal(result.errorCode, "INVALID_COUNTRY");
});

test("validateBulk() maps count fields and the results array in order", async () => {
  const transport = new MockTransport(200, {
    count: 2,
    valid_count: 1,
    invalid_count: 1,
    results: [
      { valid: true, iban: "DE89370400440532013000" },
      { valid: false, iban: "XX00", error_code: "INVALID_COUNTRY" },
    ],
  });
  const client = new IbanChecker("iban_test_key", { transport });

  const batch = await client.validateBulk(["DE89370400440532013000", "XX00"]);

  assert.equal(batch.count, 2);
  assert.equal(batch.validCount, 1);
  assert.equal(batch.invalidCount, 1);
  assert.equal(batch.results.length, 2);
  assert.equal(batch.results[0].iban, "DE89370400440532013000");
  assert.equal(batch.results[1].errorCode, "INVALID_COUNTRY");

  assert.equal(transport.calls[0].headers.Authorization, "Bearer iban_test_key");
});

test("extract() shares the same BatchResult shape as validateBulk()", async () => {
  const transport = new MockTransport(200, {
    count: 1,
    valid_count: 1,
    invalid_count: 0,
    results: [{ valid: true, iban: "DE89370400440532013000", bank_name: "Commerzbank AG Cologne" }],
  });
  const client = new IbanChecker(undefined, { transport });

  const batch = await client.extract("Please pay DE89370400440532013000 by Friday");

  assert.equal(batch.count, 1);
  assert.equal(batch.results[0].bankName, "Commerzbank AG Cologne");
  assert.deepEqual(JSON.parse(transport.calls[0].body), {
    text: "Please pay DE89370400440532013000 by Friday",
  });
});

test("getFormat() maps bban_fields and lowercases the country code in the URL", async () => {
  const transport = new MockTransport(200, {
    country_code: "DE",
    country_name: "Germany",
    length: 22,
    example: "DE89370400440532013000",
    bban_fields: [{ label: "BLZ", length: 8, type: "numeric", description: "Bank routing code" }],
  });
  const client = new IbanChecker(undefined, { transport });

  const format = await client.getFormat("DE");

  assert.equal(format.length, 22);
  assert.equal(format.bbanFields.length, 1);
  assert.equal(format.bbanFields[0].label, "BLZ");
  assert.match(transport.calls[0].url, /\/formats\/de$/);
});

test("lookupBic() uppercases the BIC in the URL", async () => {
  const transport = new MockTransport(200, {
    bic: "COBADEFF",
    bic8: "COBADEFF",
    bank_name: "Commerzbank AG",
    city: "Frankfurt/Main",
  });
  const client = new IbanChecker(undefined, { transport });

  const bank = await client.lookupBic("cobadeff");

  assert.equal(bank.bankName, "Commerzbank AG");
  assert.match(transport.calls[0].url, /\/swift\/COBADEFF$/);
});

const statusCases = [
  [400, BadRequestError, "MISSING_IBAN"],
  [401, AuthenticationError, "UNAUTHORIZED"],
  [404, NotFoundError, "BIC_NOT_FOUND"],
  [429, RateLimitError, "QUOTA_EXCEEDED"],
  [500, APIError, undefined],
];

for (const [status, ErrorClass, errorCode] of statusCases) {
  test(`a ${status} response raises ${ErrorClass.name}`, async () => {
    const transport = new MockTransport(status, { error: "boom", error_code: errorCode });
    const client = new IbanChecker(undefined, { transport });

    await assert.rejects(() => client.lookupBic("ZZZZZZZZ"), (err) => {
      assert.ok(err instanceof ErrorClass);
      assert.equal(err.status, status);
      assert.equal(err.errorCode, errorCode);
      assert.equal(err.message, "boom");
      return true;
    });
  });
}

test("a transport-level failure raises the base IbanCheckerError", async () => {
  const client = new IbanChecker(undefined, {
    transport: {
      async send() {
        throw new Error("network down");
      },
    },
  });

  await assert.rejects(() => client.validate("DE89370400440532013000"), /network down/);
});

test("validate() and lookupBic() map bank_logo, and a missing logo is null", async () => {
  const logo = {
    on_light: "https://logos.ibanchecker.cash/logos/CFTEMTM1-site.svg",
    on_dark: "https://logos.ibanchecker.cash/logos/CFTEMTM1-site-w.svg",
    dark_needs_light_backing: false,
    format: "svg",
  };
  let client = new IbanChecker(undefined, { transport: new MockTransport(200, { valid: true, iban: "X", bank_logo: logo }) });
  const result = await client.validate("X");
  assert.equal(result.bankLogo.onLight, logo.on_light);
  assert.equal(result.bankLogo.onDark, logo.on_dark);
  assert.equal(result.bankLogo.darkNeedsLightBacking, false);
  assert.equal(result.bankLogo.format, "svg");

  client = new IbanChecker(undefined, { transport: new MockTransport(200, { bic: "CFTEMTM1", bank_logo: logo }) });
  const bank = await client.lookupBic("CFTEMTM1");
  assert.equal(bank.bankLogo.onDark, logo.on_dark);

  client = new IbanChecker(undefined, { transport: new MockTransport(200, { valid: true, iban: "X", bank_logo: null }) });
  assert.equal((await client.validate("X")).bankLogo, null);
  client = new IbanChecker(undefined, { transport: new MockTransport(200, { valid: true, iban: "X" }) });
  assert.equal((await client.validate("X")).bankLogo, null);
});

const MERGED = {
  valid: true,
  iban: "ES0200750418150200051332",
  payment_check: {
    bank_status: "merged",
    bank_code_withdrawn: false,
    warnings: [
      {
        code: "BANK_MERGED",
        message: "Banco Popular was absorbed by Banco Santander.",
        successor: "Banco Santander",
        source: "https://www.santander.com/",
      },
    ],
  },
  schemes: { sct: null, sct_inst: null, sdd_core: null, sdd_b2b: null, vop: null },
};

test("paymentCheck and schemes are mapped, and unknown stays apart from false", async () => {
  let client = new IbanChecker(undefined, { transport: new MockTransport(200, MERGED) });
  const result = await client.validate("ES02");
  assert.equal(result.paymentCheck.bankStatus, "merged");
  assert.equal(result.paymentCheck.bankCodeWithdrawn, false);
  assert.equal(result.paymentCheck.warnings.length, 1);
  assert.equal(result.paymentCheck.warnings[0].code, "BANK_MERGED");
  assert.equal(result.paymentCheck.warnings[0].successor, "Banco Santander");
  assert.equal(result.schemes.sct, null);

  const schemes = { sct: true, sct_inst: false };
  client = new IbanChecker(undefined, { transport: new MockTransport(200, { valid: true, iban: "X", schemes }) });
  const other = await client.validate("X");
  assert.deepEqual([other.schemes.sct, other.schemes.sctInst, other.schemes.vop], [true, false, null]);
});

test("paymentCheck and schemes are null below their plan", async () => {
  for (const body of [{}, { payment_check: null, schemes: null }]) {
    const client = new IbanChecker(undefined, { transport: new MockTransport(200, { valid: true, iban: "X", ...body }) });
    const result = await client.validate("X");
    assert.equal(result.paymentCheck, null);
    assert.equal(result.schemes, null);
  }
});

test("validateBulk() sends an idempotency key only when given", async () => {
  const transport = new MockTransport(200, { count: 1, valid_count: 1, invalid_count: 0, results: [MERGED] });
  const client = new IbanChecker(undefined, { transport });
  const batch = await client.validateBulk(["ES02"], { idempotencyKey: "0f8fad5b-d9cb-469f-a165-70867728950e" });
  assert.equal(transport.calls[0].headers["Idempotency-Key"], "0f8fad5b-d9cb-469f-a165-70867728950e");
  assert.equal(batch.results[0].paymentCheck.warnings[0].code, "BANK_MERGED");
  await client.validateBulk(["ES02"]);
  assert.equal("Idempotency-Key" in transport.calls[1].headers, false);
});

test("lookupBic() maps the register fields", async () => {
  const transport = new MockTransport(200, {
    bic: "HYVEDEMM",
    address: "Arabellastraße 12",
    postal_code: "81925",
    schemes: { sct: true, sct_inst: true, sdd_core: true, sdd_b2b: true, vop: true },
    lei: "2ZCNRR8UK83OBTEK2170",
    lei_lapsed_since: null,
    registered_office: {
      address: "Arabellastr. 12, 81925 München",
      postal_code: "81925",
      city: "München",
      country_code: "DE",
      source: "gleif",
    },
    parent_company: {
      name: "UniCredit S.p.A.",
      legal_name: null,
      country_code: "IT",
      country_name: "Italy",
      lei: "549300TRUWO2CD2G5692",
    },
  });
  const bank = await new IbanChecker(undefined, { transport }).lookupBic("HYVEDEMM");
  assert.equal(bank.schemes.vop, true);
  assert.equal(bank.postalCode, "81925");
  assert.equal(bank.registeredOffice.city, "München");
  assert.equal(bank.parentCompany.name, "UniCredit S.p.A.");
  assert.equal(bank.leiLapsedSince, null);
});

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0xfe, 0x80]);

test("paymentQr() returns a PNG byte for byte through the default transport", async (t) => {
  const seen = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body: JSON.parse(body) });
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(PNG);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const client = new IbanChecker("iban_test", {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    transport: new FetchTransport(5_000),
  });
  const image = await client.paymentQr({
    iban: "DE89370400440532013000",
    name: "Example GmbH",
    amount: "49.90",
    structuredReference: "RF18539007547034",
    format: "png",
    size: 512,
  });
  assert.deepEqual(image, PNG);
  assert.equal(seen[0].method, "POST");
  assert.equal(seen[0].url, "/qr");
  assert.equal(seen[0].headers.authorization, "Bearer iban_test");
  assert.deepEqual(seen[0].body, {
    iban: "DE89370400440532013000",
    name: "Example GmbH",
    amount: "49.90",
    format: "png",
    size: 512,
    structured_reference: "RF18539007547034",
  });
});

test("paymentQr() reads an SVG from a transport without bytes, and refuses a PNG", async () => {
  const transport = { send: async () => ({ status: 200, body: "<svg/>" }) };
  const client = new IbanChecker(undefined, { transport });
  const image = await client.paymentQr({ iban: "DE89370400440532013000", name: "Example GmbH" });
  assert.equal(new TextDecoder().decode(image), "<svg/>");
  await assert.rejects(
    () => client.paymentQr({ iban: "DE89370400440532013000", name: "Example GmbH", format: "png" }),
    /bytes/,
  );
});

test("a refused QR field is named", async () => {
  const transport = new MockTransport(400, { error: "Too large.", error_code: "INVALID_QR_FIELD", field: "amount" });
  const client = new IbanChecker(undefined, { transport });
  await assert.rejects(
    () => client.paymentQr({ iban: "DE89370400440532013000", name: "Example GmbH", amount: 1e12 }),
    (err) => err instanceof BadRequestError && err.errorCode === "INVALID_QR_FIELD" && err.response.field === "amount",
  );
});
