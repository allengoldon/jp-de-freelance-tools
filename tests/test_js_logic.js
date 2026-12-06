"use strict";

load("assets/js/jp-core.js");
load("assets/js/de-core.js");

var failures = 0;

function assert(cond, msg) {
  if (!cond) {
    print("FAIL: " + msg);
    failures += 1;
  }
}

function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    print("FAIL: " + msg + " | expected=" + JSON.stringify(expected) + " actual=" + JSON.stringify(actual));
    failures += 1;
  }
}

// --- 1. Japan T-Number Validation ---
(function () {
  var jp = globalThis.JpComplianceCore;

  var validCorp = jp.validateJapanTNumber("T7123456789012");
  assertEqual(validCorp.validFormat, true, "T7123456789012 validFormat");
  assertEqual(validCorp.corporateCheckDigitValid, true, "T7123456789012 corp check digit");
  assertEqual(validCorp.status, "ok", "T7123456789012 status");

  var fullWidth = jp.validateJapanTNumber("ｔ７１２３－４５６７－８９０１２");
  assertEqual(fullWidth.validFormat, true, "Full-width normalized T-number validFormat");
  assertEqual(fullWidth.normalized, "T7123456789012", "Full-width normalized value");
  assertEqual(fullWidth.corporateCheckDigitValid, true, "Full-width corp check digit");

  var soleProp = jp.validateJapanTNumber("T8123456789012");
  assertEqual(soleProp.validFormat, true, "Sole-prop format still valid");
  assertEqual(soleProp.corporateCheckDigitValid, false, "Non-corp check digit flagged");
  assertEqual(soleProp.checkDigitExpected, 7, "Expected corp digit is 7");
  assertEqual(soleProp.status, "warn", "Warn status for non-corp check digit");

  var badPrefix = jp.validateJapanTNumber("A7123456789012");
  assertEqual(badPrefix.validFormat, false, "Missing T rejected");

  var badLen = jp.validateJapanTNumber("T123456789012");
  assertEqual(badLen.validFormat, false, "12 digits rejected");

  var badChars = jp.validateJapanTNumber("T712345678901X");
  assertEqual(badChars.validFormat, false, "Non-digit rejected");
})();

// --- 2. Japan 10% / 8% Invoice & Per-Rate Single Rounding + Withholding Tax ---
(function () {
  var jp = globalThis.JpComplianceCore;

  // Test single rounding per tax rate (2 items of 20 yen @ 8%: per-item floor=1+1=2, per-rate floor(40*0.08)=3)
  var roundingTest = jp.calculateJapanInvoice({
    taxMode: "exclusive",
    roundingMode: "floor",
    withholdingMode: "none",
    items: [
      { description: "軽減商品A", qty: 1, unitPrice: 20, taxRate: 8 },
      { description: "軽減商品B", qty: 1, unitPrice: 20, taxRate: 8 }
    ]
  });
  assertEqual(roundingTest.breakdown.rate8.net, 40, "8% net sum");
  assertEqual(roundingTest.breakdown.rate8.tax, 3, "8% single per-rate floor rounding = 3");
  assertEqual(roundingTest.grossTotal, 43, "8% gross total");

  // Mixed 10% + 8% + withholding tax (<= 1M at 10.21%)
  var mixed = jp.calculateJapanInvoice({
    taxMode: "exclusive",
    roundingMode: "floor",
    withholdingMode: "auto",
    withholdingBase: "exclusive",
    items: [
      { description: "システム開発", qty: 1, unitPrice: 300000, taxRate: 10, withholdingEligible: true },
      { description: "書籍（軽減）", qty: 2, unitPrice: 2500, taxRate: 8, withholdingEligible: false }
    ]
  });
  assertEqual(mixed.breakdown.rate10.net, 300000, "10% net");
  assertEqual(mixed.breakdown.rate10.tax, 30000, "10% tax");
  assertEqual(mixed.breakdown.rate8.net, 5000, "8% net");
  assertEqual(mixed.breakdown.rate8.tax, 400, "8% tax");
  assertEqual(mixed.grossTotal, 335400, "Gross total");
  assertEqual(mixed.withholdingBaseAmount, 300000, "Withholding excludes ineligible 8% item");
  assertEqual(mixed.withholdingTax, 30630, "10.21% of 300,000 = 30,630");
  assertEqual(mixed.netPayout, 304770, "Net payout = 335400 - 30630");

  // Progressive withholding > 1,000,000 (1,500,000 -> 102,100 + 500,000 * 20.42% = 204,200)
  assertEqual(jp.calculateWithholdingTax(1000000, "auto"), 102100, "1M exact withholding");
  assertEqual(jp.calculateWithholdingTax(1500000, "auto"), 204200, "1.5M progressive withholding");
  assertEqual(jp.calculateWithholdingTax(100000, "flat2042"), 20420, "Non-resident flat 20.42%");

  // Tax-inclusive reverse calculation
  var incl = jp.calculateJapanInvoice({
    taxMode: "inclusive",
    roundingMode: "floor",
    withholdingMode: "auto",
    withholdingBase: "exclusive",
    items: [
      { description: "コンサルティング", qty: 1, unitPrice: 110000, taxRate: 10, withholdingEligible: true }
    ]
  });
  assertEqual(incl.breakdown.rate10.net, 100000, "Inclusive 110k -> 100k net");
  assertEqual(incl.breakdown.rate10.tax, 10000, "Inclusive 110k -> 10k tax");
  assertEqual(incl.withholdingBaseAmount, 100000, "Withholding base from inclusive converted to exclusive");
  assertEqual(incl.withholdingTax, 10210, "Withholding on 100k exclusive = 10210");
})();

// --- 3. Japan Denshi Chobo Filename & CSV ---
(function () {
  var jp = globalThis.JpComplianceCore;
  var fname = jp.buildDenshiChoboFilename({
    date: "2026-12-06",
    partnerName: "株式会社 / テスト:*?商事",
    amount: 335400,
    docType: "請求書",
    invoiceNumber: "INV-01",
    separator: "_"
  });
  assertEqual(fname, "20261206_株式会社-テスト商事_335400_請求書_INV-01.pdf", "Sanitized Denshi Chobo filename");

  var calc = jp.calculateJapanInvoice({
    items: [{ description: "=SUM(A1)", qty: 1, unitPrice: 1000, taxRate: 10 }]
  });
  var csv = jp.buildJapanInvoiceCsv(
    { invoiceNumber: "INV-1", issueDate: "2026-12-06", issuerName: "山田", tNumber: "T7123456789012", clientName: "テスト" },
    calc,
    true
  );
  assert(csv.charCodeAt(0) === 0xFEFF, "JP CSV starts with UTF-8 BOM");
  assert(csv.indexOf("'=SUM(A1)") !== -1, "JP CSV neutralizes formula injection");
})();

// --- 4. Germany Validators (USt-IdNr., Leitweg-ID, IBAN) ---
(function () {
  var de = globalThis.DeComplianceCore;

  var ustOk = de.validateGermanUstId("DE136627286");
  assertEqual(ustOk.valid, true, "DE136627286 valid");

  var ustSpaced = de.validateGermanUstId("de 136 627 286");
  assertEqual(ustSpaced.valid, true, "Lowercase/spaced DE USt-IdNr valid");
  assertEqual(ustSpaced.normalized, "DE136627286", "Normalized DE USt-IdNr");

  var ustBadCheck = de.validateGermanUstId("DE136627287");
  assertEqual(ustBadCheck.valid, false, "Wrong check digit rejected");

  var ustZeroLead = de.validateGermanUstId("DE036627286");
  assertEqual(ustZeroLead.valid, false, "Leading zero rejected");

  // Leitweg-ID
  var lwOk = de.validateLeitwegId("04011000-1234512345-06");
  assertEqual(lwOk.valid, true, "04011000-1234512345-06 valid");

  var dynCheck = de.computeLeitwegCheckDigit("05711-001AB");
  assert(dynCheck !== null && dynCheck.length === 2, "Computed dynamic Leitweg check digit");
  var lwAlphaOk = de.validateLeitwegId("05711-001AB-" + dynCheck);
  assertEqual(lwAlphaOk.valid, true, "Alphanumeric Leitweg-ID valid");

  var lwBad = de.validateLeitwegId("04011000-1234512345-99");
  assertEqual(lwBad.valid, false, "Bad Leitweg-ID check digit rejected");

  // IBAN
  var ibanDe = de.validateIban("DE89 3704 0044 0532 0130 00");
  assertEqual(ibanDe.valid, true, "Official DE test IBAN valid");
  assertEqual(ibanDe.countryCode, "DE", "IBAN country DE");

  var ibanAt = de.validateIban("AT61 1904 3002 3457 3201");
  assertEqual(ibanAt.valid, true, "Official AT test IBAN valid");

  var ibanBadCheck = de.validateIban("DE89 3704 0044 0532 0130 01");
  assertEqual(ibanBadCheck.valid, false, "Corrupted DE IBAN rejected");

  var ibanShort = de.validateIban("DE8937040044053201300");
  assertEqual(ibanShort.valid, false, "21-char DE IBAN rejected");
})();

// --- 5. Germany § 19 UStG & 19% / 7% MwSt. Calculations + XRechnung Checks ---
(function () {
  var de = globalThis.DeComplianceCore;

  // Kleinunternehmer § 19 UStG
  var ku = de.calculateGermanInvoice({
    isKleinunternehmer: true,
    priceMode: "netto",
    items: [
      { description: "Webdesign", qty: 1, unitPrice: 1500, taxRate: 19 }
    ]
  });
  assertEqual(ku.taxTotal, 0, "Kleinunternehmer MwSt must be 0");
  assertEqual(ku.netTotal, 1500, "Kleinunternehmer net=1500");
  assertEqual(ku.grossTotal, 1500, "Kleinunternehmer gross=1500");
  assert(ku.legalNotice.indexOf("§ 19 UStG") !== -1, "Mandatory § 19 UStG notice included");

  // Regelbesteuerung Netto -> Brutto (19% + 7%)
  var reg = de.calculateGermanInvoice({
    isKleinunternehmer: false,
    priceMode: "netto",
    items: [
      { description: "Beratung", qty: 1, unitPrice: 1000, taxRate: 19 },
      { description: "Fachbuch", qty: 1, unitPrice: 100, taxRate: 7 }
    ]
  });
  assertEqual(reg.breakdown.rate19.tax, 190, "19% tax = 190");
  assertEqual(reg.breakdown.rate7.tax, 7, "7% tax = 7");
  assertEqual(reg.grossTotal, 1297, "Gross total = 1297");

  // Brutto -> Netto
  var br = de.calculateGermanInvoice({
    isKleinunternehmer: false,
    priceMode: "brutto",
    items: [
      { description: "Paket 19%", qty: 1, unitPrice: 119, taxRate: 19 },
      { description: "Paket 7%", qty: 1, unitPrice: 107, taxRate: 7 }
    ]
  });
  assertEqual(br.breakdown.rate19.net, 100, "Brutto 119 -> Netto 100");
  assertEqual(br.breakdown.rate19.tax, 19, "Brutto 119 -> USt 19");
  assertEqual(br.breakdown.rate7.net, 100, "Brutto 107 -> Netto 100");
  assertEqual(br.breakdown.rate7.tax, 7, "Brutto 107 -> USt 7");

  // § 19 UStG revenue limits (2025: <= 25k / <= 100k)
  assertEqual(de.evaluateKleinunternehmerLimits(25000, 100000).eligible, true, "Exact limits eligible");
  assertEqual(de.evaluateKleinunternehmerLimits(25001, 50000).eligible, false, "Prev year > 25k ineligible");
  assertEqual(de.evaluateKleinunternehmerLimits(20000, 100001).eligible, false, "Current year > 100k ineligible");

  // XRechnung B2G check requires Leitweg-ID
  var checksB2GMissing = de.checkXRechnungFields(
    {
      invoiceNumber: "RE-1",
      issueDate: "2026-12-06",
      deliveryDate: "2026-12-06",
      sellerName: "Max",
      sellerAddress: "Berlin",
      buyerName: "Amt",
      buyerAddress: "Bonn",
      ustId: "DE136627286",
      iban: "DE89370400440532013000",
      leitwegId: "",
      isB2G: true
    },
    reg
  );
  var lwItem = checksB2GMissing.filter(function (c) {
    return c.id === "bt10_leitweg";
  })[0];
  assertEqual(lwItem.ok, false, "B2G without Leitweg-ID flagged");

  var deCsv = de.buildGermanInvoiceCsv(
    { invoiceNumber: "RE-1", issueDate: "2026-12-06", deliveryDate: "2026-12-06", sellerName: "+EVIL" },
    reg,
    true
  );
  assert(deCsv.charCodeAt(0) === 0xFEFF, "DE CSV starts with UTF-8 BOM");
  assert(deCsv.indexOf("'+EVIL") !== -1, "DE CSV neutralizes formula injection");
  assert(deCsv.indexOf("1297,00") !== -1, "DE CSV formats comma decimals");
})();

if (failures > 0) {
  print("TOTAL FAILURES: " + failures);
  throw new Error("JS unit tests failed");
} else {
  print("ALL JS UNIT TESTS PASSED");
}
