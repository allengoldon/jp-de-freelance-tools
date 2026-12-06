(function (root) {
  "use strict";

  var IBAN_COUNTRY_LENGTHS = {
    AT: 20,
    BE: 16,
    CH: 21,
    DE: 22,
    DK: 18,
    ES: 24,
    FR: 27,
    GB: 22,
    IT: 27,
    LU: 20,
    NL: 18,
    PL: 28,
    PT: 25,
    SE: 24
  };

  function roundHalfUp(numerator, denominator) {
    if (denominator <= 0) {
      throw new Error("Denominator must be positive");
    }
    if (numerator <= 0) {
      return 0;
    }
    return Math.floor((numerator + Math.floor(denominator / 2)) / denominator);
  }

  function centsToEuros(cents) {
    return Math.round(cents) / 100;
  }

  function mod97Alphanumeric(input) {
    var upper = String(input || "").toUpperCase();
    var remainder = 0;
    for (var i = 0; i < upper.length; i += 1) {
      var code = upper.charCodeAt(i);
      if (code >= 48 && code <= 57) {
        remainder = (remainder * 10 + (code - 48)) % 97;
      } else if (code >= 65 && code <= 90) {
        var num = code - 55; // A=10 .. Z=35
        remainder = (remainder * 10 + Math.floor(num / 10)) % 97;
        remainder = (remainder * 10 + (num % 10)) % 97;
      } else {
        return -1;
      }
    }
    return remainder;
  }

  function validateGermanUstId(rawInput) {
    var cleaned = String(rawInput === undefined || rawInput === null ? "" : rawInput)
      .replace(/[\s.-]+/g, "")
      .toUpperCase();

    if (!cleaned) {
      return {
        valid: false,
        normalized: "",
        expectedCheckDigit: null,
        status: "empty",
        message: "Bitte geben Sie eine deutsche USt-IdNr. ein (z. B. DE136627286)."
      };
    }

    if (!/^DE\d{9}$/.test(cleaned)) {
      return {
        valid: false,
        normalized: cleaned,
        expectedCheckDigit: null,
        status: "error",
        message: "Ungültiges Format: Deutsche USt-IdNr. besteht aus „DE“ gefolgt von genau 9 Ziffern."
      };
    }

    var digits = cleaned.slice(2);
    if (digits.charAt(0) === "0") {
      return {
        valid: false,
        normalized: cleaned,
        expectedCheckDigit: null,
        status: "error",
        message: "Die erste Ziffer nach „DE“ darf nicht 0 sein."
      };
    }

    // ISO/IEC 7064, MOD 11, 10 (BZSt-Prüfzifferverfahren)
    var product = 10;
    for (var i = 0; i < 8; i += 1) {
      var sum = (Number(digits.charAt(i)) + product) % 10;
      if (sum === 0) {
        sum = 10;
      }
      product = (2 * sum) % 11;
    }
    var expected = 11 - product;
    if (expected === 10) {
      expected = 0;
    }
    var actual = Number(digits.charAt(8));
    var valid = actual === expected;

    return {
      valid: valid,
      normalized: cleaned,
      expectedCheckDigit: expected,
      status: valid ? "ok" : "error",
      message: valid
        ? "Format (DE + 9 Ziffern) und Prüfziffer (ISO 7064 Mod 11,10) gültig."
        : "Prüfziffer ungültig: Erwartet „" + expected + "“, eingegeben „" + actual + "“."
    };
  }

  function computeLeitwegCheckDigit(prefixWithoutCheck) {
    var stripped = String(prefixWithoutCheck || "")
      .replace(/-/g, "")
      .toUpperCase();
    if (!/^[A-Z0-9]+$/.test(stripped)) {
      return null;
    }
    var rem = mod97Alphanumeric(stripped + "00");
    if (rem < 0) {
      return null;
    }
    var check = 98 - rem;
    return check < 10 ? "0" + String(check) : String(check);
  }

  function validateLeitwegId(rawInput) {
    var cleaned = String(rawInput === undefined || rawInput === null ? "" : rawInput)
      .trim()
      .toUpperCase();

    if (!cleaned) {
      return {
        valid: false,
        normalized: "",
        expectedCheckDigit: null,
        status: "empty",
        message: "Optional für B2B, Pflicht für B2G-Auftraggeber (Feld BT-10 in XRechnung)."
      };
    }

    if (cleaned.length > 46) {
      return {
        valid: false,
        normalized: cleaned,
        expectedCheckDigit: null,
        status: "error",
        message: "Leitweg-ID überschreitet die maximale Länge von 46 Zeichen."
      };
    }

    var match = cleaned.match(/^(\d{2,12})(?:-([A-Z0-9]{1,30}))?-(\d{2})$/);
    if (!match) {
      return {
        valid: false,
        normalized: cleaned,
        expectedCheckDigit: null,
        status: "error",
        message:
          "Ungültige Struktur. Erwartet: Grobadresse(2–12 Ziffern)-[Feinadresse]-Prüfziffer(2 Ziffern)."
      };
    }

    var prefix = match[1] + (match[2] ? match[2] : "");
    var expectedCheck = computeLeitwegCheckDigit(prefix);
    var actualCheck = match[3];
    var modCheck = mod97Alphanumeric(prefix + actualCheck);
    var valid = modCheck === 1 && expectedCheck === actualCheck;

    return {
      valid: valid,
      normalized: cleaned,
      expectedCheckDigit: expectedCheck,
      status: valid ? "ok" : "error",
      message: valid
        ? "Leitweg-ID-Struktur und MOD-97-10-Prüfziffer (ISO 7064) gültig."
        : "Prüfziffer ungültig: Erwartete Endziffern „" +
          expectedCheck +
          "“, erhalten „" +
          actualCheck +
          "“."
    };
  }

  function formatIbanGroups(iban) {
    return iban.replace(/(.{4})(?=.)/g, "$1 ");
  }

  function validateIban(rawInput) {
    var cleaned = String(rawInput === undefined || rawInput === null ? "" : rawInput)
      .replace(/[\s-]+/g, "")
      .toUpperCase();

    if (!cleaned) {
      return {
        valid: false,
        normalized: "",
        formatted: "",
        countryCode: "",
        status: "empty",
        message: "Bitte eine IBAN eingeben (z. B. DE89 3704 0044 0532 0130 00)."
      };
    }

    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(cleaned)) {
      return {
        valid: false,
        normalized: cleaned,
        formatted: formatIbanGroups(cleaned),
        countryCode: cleaned.slice(0, 2),
        status: "error",
        message: "Ungültiges Grundformat (erwartet: 2-stelliger Ländercode + 2 Prüfziffern + BBAN)."
      };
    }

    var country = cleaned.slice(0, 2);
    var expectedLen = IBAN_COUNTRY_LENGTHS[country];
    if (expectedLen && cleaned.length !== expectedLen) {
      return {
        valid: false,
        normalized: cleaned,
        formatted: formatIbanGroups(cleaned),
        countryCode: country,
        status: "error",
        message:
          "Ungültige Länge für " +
          country +
          ": " +
          cleaned.length +
          " Zeichen (erwartet: " +
          expectedLen +
          " Zeichen)."
      };
    }

    if (country === "DE" && !/^\d{18}$/.test(cleaned.slice(4))) {
      return {
        valid: false,
        normalized: cleaned,
        formatted: formatIbanGroups(cleaned),
        countryCode: country,
        status: "error",
        message: "Eine deutsche IBAN muss nach „DE“ ausschließlich 20 Ziffern enthalten."
      };
    }

    var rearranged = cleaned.slice(4) + cleaned.slice(0, 4);
    var rem = mod97Alphanumeric(rearranged);
    var valid = rem === 1;

    return {
      valid: valid,
      normalized: cleaned,
      formatted: formatIbanGroups(cleaned),
      countryCode: country,
      status: valid ? "ok" : "error",
      message: valid
        ? "IBAN-Prüfziffer (ISO 7064 Mod 97-10) und Länderlänge (" + country + ") gültig."
        : "IBAN-Prüfziffer ungültig (Modulo-97-Rest = " + rem + ", erwartet 1)."
    };
  }

  function evaluateKleinunternehmerLimits(prevYearNetto, currentYearNetto) {
    var prev = Math.max(0, Number(prevYearNetto) || 0);
    var curr = Math.max(0, Number(currentYearNetto) || 0);
    var prevOk = prev <= 25000;
    var currOk = curr <= 100000;
    return {
      eligible: prevOk && currOk,
      prevYearOk: prevOk,
      currentYearOk: currOk,
      prevLimit: 25000,
      currentLimit: 100000,
      message:
        prevOk && currOk
          ? "Grenzen gem. § 19 UStG (ab 01.01.2025: Vorjahr ≤ 25.000 € und laufendes Jahr ≤ 100.000 € netto) eingehalten."
          : !prevOk
          ? "Vorjahresumsatz überschreitet 25.000 € netto – Regelbesteuerung erforderlich."
          : "Laufender Jahresumsatz überschreitet 100.000 € netto – sofortiger Übergang zur Regelbesteuerung."
    };
  }

  function calculateGermanInvoice(input) {
    var cfg = input || {};
    var items = Array.isArray(cfg.items) ? cfg.items : [];
    var isKleinunternehmer = Boolean(cfg.isKleinunternehmer);
    var priceMode = cfg.priceMode === "brutto" ? "brutto" : "netto";

    var buckets = {
      19: { rawCents: 0, netCents: 0, taxCents: 0, grossCents: 0 },
      7: { rawCents: 0, netCents: 0, taxCents: 0, grossCents: 0 },
      0: { rawCents: 0, netCents: 0, taxCents: 0, grossCents: 0 }
    };

    var processedItems = items.map(function (item) {
      var qty = Math.max(0, Number(item.qty) || 0);
      var unitPrice = Math.max(0, Number(item.unitPrice) || 0);
      var requestedRate = item.taxRate === 7 || item.taxRate === 0 ? item.taxRate : 19;
      var effectiveRate = isKleinunternehmer ? 0 : requestedRate;
      var lineCents = Math.round(qty * unitPrice * 100);

      buckets[effectiveRate].rawCents += lineCents;

      return {
        description: String(item.description || "").trim(),
        qty: qty,
        unitPrice: unitPrice,
        requestedRate: requestedRate,
        effectiveRate: effectiveRate,
        lineCents: lineCents,
        lineAmount: centsToEuros(lineCents)
      };
    });

    [19, 7, 0].forEach(function (rate) {
      var b = buckets[rate];
      if (b.rawCents === 0) {
        return;
      }
      if (rate === 0) {
        b.netCents = b.rawCents;
        b.taxCents = 0;
        b.grossCents = b.rawCents;
        return;
      }
      if (priceMode === "netto") {
        b.netCents = b.rawCents;
        b.taxCents = roundHalfUp(b.netCents * rate, 100);
        b.grossCents = b.netCents + b.taxCents;
      } else {
        b.grossCents = b.rawCents;
        b.taxCents = roundHalfUp(b.grossCents * rate, 100 + rate);
        b.netCents = b.grossCents - b.taxCents;
      }
    });

    var netCentsTotal = buckets[19].netCents + buckets[7].netCents + buckets[0].netCents;
    var taxCentsTotal = buckets[19].taxCents + buckets[7].taxCents + buckets[0].taxCents;
    var grossCentsTotal = buckets[19].grossCents + buckets[7].grossCents + buckets[0].grossCents;

    return {
      isKleinunternehmer: isKleinunternehmer,
      priceMode: priceMode,
      legalNotice: isKleinunternehmer
        ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet."
        : "",
      items: processedItems,
      breakdown: {
        rate19: {
          net: centsToEuros(buckets[19].netCents),
          tax: centsToEuros(buckets[19].taxCents),
          gross: centsToEuros(buckets[19].grossCents),
          netCents: buckets[19].netCents,
          taxCents: buckets[19].taxCents,
          grossCents: buckets[19].grossCents
        },
        rate7: {
          net: centsToEuros(buckets[7].netCents),
          tax: centsToEuros(buckets[7].taxCents),
          gross: centsToEuros(buckets[7].grossCents),
          netCents: buckets[7].netCents,
          taxCents: buckets[7].taxCents,
          grossCents: buckets[7].grossCents
        },
        rate0: {
          net: centsToEuros(buckets[0].netCents),
          tax: 0,
          gross: centsToEuros(buckets[0].grossCents),
          netCents: buckets[0].netCents,
          taxCents: 0,
          grossCents: buckets[0].grossCents
        }
      },
      netTotal: centsToEuros(netCentsTotal),
      taxTotal: centsToEuros(taxCentsTotal),
      grossTotal: centsToEuros(grossCentsTotal),
      netCentsTotal: netCentsTotal,
      taxCentsTotal: taxCentsTotal,
      grossCentsTotal: grossCentsTotal
    };
  }

  function checkXRechnungFields(meta, calcResult) {
    var m = meta || {};
    var ustCheck = validateGermanUstId(m.ustId || "");
    var steuernrPresent = String(m.steuernummer || "").trim().length >= 8;
    var ibanCheck = validateIban(m.iban || "");
    var leitwegRaw = String(m.leitwegId || "").trim();
    var leitwegCheck = validateLeitwegId(leitwegRaw);
    var isB2G = Boolean(m.isB2G);

    var sellerOk = Boolean(String(m.sellerName || "").trim()) && Boolean(String(m.sellerAddress || "").trim());
    var buyerOk = Boolean(String(m.buyerName || "").trim()) && Boolean(String(m.buyerAddress || "").trim());
    var taxIdOk = ustCheck.valid || (!String(m.ustId || "").trim() && steuernrPresent);
    var datesOk =
      /^\d{4}-\d{2}-\d{2}$/.test(String(m.issueDate || "").trim()) &&
      /^\d{4}-\d{2}-\d{2}$/.test(String(m.deliveryDate || "").trim());
    var itemsOk =
      Boolean(calcResult) &&
      Array.isArray(calcResult.items) &&
      calcResult.items.length > 0 &&
      calcResult.items.every(function (it) {
        return it.description.length > 0 && it.lineCents >= 0;
      });
    var buyerRefOk = isB2G ? leitwegCheck.valid : !leitwegRaw || leitwegCheck.valid;

    return [
      {
        id: "bt1_invoice_no",
        label: "BT-1 · Fortlaufende Rechnungsnummer (§ 14 Abs. 4 Nr. 4 UStG)",
        ok: Boolean(String(m.invoiceNumber || "").trim()),
        detail: String(m.invoiceNumber || "").trim()
          ? "Rechnungsnummer gesetzt."
          : "Eindeutige fortlaufende Rechnungsnummer angeben."
      },
      {
        id: "bt2_bt72_dates",
        label: "BT-2 / BT-72 · Ausstellungs- und Leistungsdatum",
        ok: datesOk,
        detail: datesOk
          ? "Rechnungs- und Leistungsdatum vollständig (YYYY-MM-DD)."
          : "Rechnungsdatum und Leistungs-/Lieferdatum ausfüllen."
      },
      {
        id: "seller_buyer",
        label: "BG-4 / BG-7 · Vollständiger Name und Anschrift (Leistender & Empfänger)",
        ok: sellerOk && buyerOk,
        detail: sellerOk && buyerOk
          ? "Anschriften beider Parteien vorhanden."
          : "Name und vollständige Postanschrift für Leistenden und Empfänger erforderlich."
      },
      {
        id: "bt31_32_tax_id",
        label: "BT-31 / BT-32 · USt-IdNr. oder Steuernummer",
        ok: taxIdOk,
        detail: ustCheck.valid
          ? ustCheck.message
          : String(m.ustId || "").trim()
          ? ustCheck.message
          : steuernrPresent
          ? "Steuernummer eingetragen (gültig für inländische Rechnungen)."
          : "Gültige USt-IdNr. (DE + 9 Ziffern) oder Steuernummer angeben."
      },
      {
        id: "bt10_leitweg",
        label: isB2G
          ? "BT-10 · Käuferreferenz / Leitweg-ID (Pflicht bei B2G-XRechnung)"
          : "BT-10 · Käuferreferenz / Leitweg-ID (optional bei B2B)",
        ok: buyerRefOk,
        detail: leitwegRaw
          ? leitwegCheck.message
          : isB2G
          ? "Für öffentliche Auftraggeber (B2G) ist eine gültige Leitweg-ID Pflicht."
          : "Nicht angegeben (bei reinem B2B optional)."
      },
      {
        id: "bt84_iban",
        label: "BT-84 · Zahlungskonto IBAN (ISO 7064 Mod 97-10)",
        ok: ibanCheck.valid,
        detail: ibanCheck.message
      },
      {
        id: "items_and_tax_note",
        label: "BG-25 / BT-116..118 · Leistungspositionen & Steueraufschlüsselung / §19-Hinweis",
        ok: itemsOk,
        detail: calcResult && calcResult.isKleinunternehmer
          ? "§ 19 UStG aktiv: Steuerbefreiungshinweis wird automatisch in Rechnung/PDF integriert."
          : itemsOk
          ? "Positionen und Steuersätze (19 % / 7 % / 0 %) nach EN 16931 aufgeschlüsselt."
          : "Mindestens eine vollständige Leistungsposition erforderlich."
      }
    ];
  }

  function csvEscapeDe(value) {
    var str = String(value === undefined || value === null ? "" : value);
    if (/^[=+\-@]/.test(str)) {
      str = "'" + str;
    }
    if (/[";\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function formatEuroCsv(amount) {
    return Number(amount || 0).toFixed(2).replace(".", ",");
  }

  function buildGermanInvoiceCsv(meta, calcResult, withBom) {
    var m = meta || {};
    var rows = [
      ["Kategorie", "Feld", "Wert", "Betrag (EUR)", "Hinweis"],
      ["Metadaten", "Rechnungsnummer (BT-1)", m.invoiceNumber || "", "", ""],
      ["Metadaten", "Rechnungsdatum (BT-2)", m.issueDate || "", "", ""],
      ["Metadaten", "Leistungsdatum (BT-72)", m.deliveryDate || "", "", ""],
      ["Verkäufer", "Name / Firma", m.sellerName || "", "", ""],
      ["Verkäufer", "USt-IdNr. (BT-31)", m.ustId || "", "", "Steuernummer: " + (m.steuernummer || "")],
      ["Verkäufer", "IBAN (BT-84)", m.iban || "", "", ""],
      ["Käufer", "Name / Firma", m.buyerName || "", "", ""],
      ["Käufer", "Leitweg-ID (BT-10)", m.leitwegId || "", "", ""],
      ["Steuerstatus", "Regelung", calcResult.isKleinunternehmer ? "Kleinunternehmer § 19 UStG" : "Regelbesteuerung", "", calcResult.legalNotice],
      ["Summen", "Netto 19 %", "", formatEuroCsv(calcResult.breakdown.rate19.net), "USt: " + formatEuroCsv(calcResult.breakdown.rate19.tax)],
      ["Summen", "Netto 7 %", "", formatEuroCsv(calcResult.breakdown.rate7.net), "USt: " + formatEuroCsv(calcResult.breakdown.rate7.tax)],
      ["Summen", "Steuerfrei / § 19 (0 %)", "", formatEuroCsv(calcResult.breakdown.rate0.net), ""],
      ["Summen", "Gesamt Netto", "", formatEuroCsv(calcResult.netTotal), ""],
      ["Summen", "Umsatzsteuer Gesamt", "", formatEuroCsv(calcResult.taxTotal), ""],
      ["Summen", "Gesamt Brutto (EUR)", "", formatEuroCsv(calcResult.grossTotal), ""],
      ["Position", "Beschreibung", "Steuersatz", "Positionsbetrag (EUR)", "Menge x Einzelpreis"]
    ];

    (calcResult.items || []).forEach(function (it) {
      rows.push([
        "Position",
        it.description,
        String(it.effectiveRate) + " %",
        formatEuroCsv(it.lineAmount),
        String(it.qty) + " x " + formatEuroCsv(it.unitPrice)
      ]);
    });

    var csv = rows
      .map(function (r) {
        return r.map(csvEscapeDe).join(";");
      })
      .join("\r\n");

    return withBom === false ? csv : "\uFEFF" + csv;
  }

  root.DeComplianceCore = {
    roundHalfUp: roundHalfUp,
    mod97Alphanumeric: mod97Alphanumeric,
    validateGermanUstId: validateGermanUstId,
    computeLeitwegCheckDigit: computeLeitwegCheckDigit,
    validateLeitwegId: validateLeitwegId,
    validateIban: validateIban,
    evaluateKleinunternehmerLimits: evaluateKleinunternehmerLimits,
    calculateGermanInvoice: calculateGermanInvoice,
    checkXRechnungFields: checkXRechnungFields,
    buildGermanInvoiceCsv: buildGermanInvoiceCsv
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
