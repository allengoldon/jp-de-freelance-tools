(function (root) {
  "use strict";

  function normalizeFullWidth(input) {
    if (input === null || input === undefined) {
      return "";
    }
    return String(input)
      .replace(/[\uFF01-\uFF5E]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
      })
      .replace(/[\u3000]/g, " ")
      .replace(/[‐‑‒–—―−ー]/g, "-");
  }

  function integerDivideRound(numerator, denominator, mode) {
    if (denominator <= 0) {
      throw new Error("Denominator must be positive");
    }
    if (numerator <= 0) {
      return 0;
    }
    if (mode === "ceil") {
      return Math.floor((numerator + denominator - 1) / denominator);
    }
    if (mode === "round") {
      return Math.floor((numerator + Math.floor(denominator / 2)) / denominator);
    }
    return Math.floor(numerator / denominator);
  }

  function computeCorporateCheckDigit(twelveDigits) {
    if (!/^\d{12}$/.test(twelveDigits)) {
      return null;
    }
    var sum = 0;
    for (var i = 1; i <= 12; i += 1) {
      var p = Number(twelveDigits.charAt(12 - i));
      var q = i % 2 === 1 ? 1 : 2;
      sum += p * q;
    }
    return 9 - (sum % 9);
  }

  function validateJapanTNumber(rawInput) {
    var raw = String(rawInput === undefined || rawInput === null ? "" : rawInput).trim();
    var normalizedWidth = normalizeFullWidth(raw);
    var cleaned = normalizedWidth.replace(/[\s-]+/g, "").toUpperCase();

    if (!cleaned) {
      return {
        validFormat: false,
        corporateCheckDigitValid: false,
        normalized: "",
        checkDigitExpected: null,
        status: "empty",
        message: "登録番号（T＋13桁）を入力してください。"
      };
    }

    if (!cleaned.startsWith("T")) {
      return {
        validFormat: false,
        corporateCheckDigitValid: false,
        normalized: cleaned,
        checkDigitExpected: null,
        status: "error",
        message: "先頭が「T」ではありません（例：T1234567890123）。"
      };
    }

    var body = cleaned.slice(1);
    if (!/^\d+$/.test(body)) {
      return {
        validFormat: false,
        corporateCheckDigitValid: false,
        normalized: cleaned,
        checkDigitExpected: null,
        status: "error",
        message: "「T」の後ろに数字以外の文字が含まれています。"
      };
    }

    if (body.length !== 13) {
      return {
        validFormat: false,
        corporateCheckDigitValid: false,
        normalized: cleaned,
        checkDigitExpected: null,
        status: "error",
        message: "桁数が不正です（現在 " + body.length + " 桁／規定は T＋13桁）。"
      };
    }

    var leadingDigit = Number(body.charAt(0));
    var expectedDigit = computeCorporateCheckDigit(body.slice(1));
    var corpValid = leadingDigit === expectedDigit;
    var hadCleanups = raw !== cleaned;

    return {
      validFormat: true,
      corporateCheckDigitValid: corpValid,
      normalized: cleaned,
      checkDigitExpected: expectedDigit,
      hadFormattingCleanup: hadCleanups,
      status: corpValid ? "ok" : "warn",
      message: corpValid
        ? "形式チェック合格（T＋13桁）・法人番号チェックディジット（モジュラス9）一致。"
        : "形式は「T＋13桁」で適合しています。法人番号算式上の先頭検査数字は「" +
          expectedDigit +
          "」です（個人事業主の登録番号は法人番号算式と異なる場合があります。実在確認は国税庁公表サイトでご確認ください）。"
    };
  }

  function calculateWithholdingTax(baseAmount, mode) {
    var base = Math.max(0, Math.round(Number(baseAmount) || 0));
    if (mode === "none" || base === 0) {
      return 0;
    }
    if (mode === "flat2042") {
      return Math.floor((base * 2042) / 10000);
    }
    // 所得税法第204条（復興特別所得税含む）：100万円以下 10.21%、100万円超部分 20.42%
    if (base <= 1000000) {
      return Math.floor((base * 1021) / 10000);
    }
    return 102100 + Math.floor(((base - 1000000) * 2042) / 10000);
  }

  function calculateJapanInvoice(input) {
    var cfg = input || {};
    var items = Array.isArray(cfg.items) ? cfg.items : [];
    var taxMode = cfg.taxMode === "inclusive" ? "inclusive" : "exclusive";
    var roundingMode =
      cfg.roundingMode === "round" || cfg.roundingMode === "ceil" ? cfg.roundingMode : "floor";
    var withholdingMode =
      cfg.withholdingMode === "none" || cfg.withholdingMode === "flat2042"
        ? cfg.withholdingMode
        : "auto";
    var withholdingBaseMode = cfg.withholdingBase === "inclusive" ? "inclusive" : "exclusive";

    var buckets = {
      10: { rawSum: 0, net: 0, tax: 0, gross: 0, eligibleRaw: 0 },
      8: { rawSum: 0, net: 0, tax: 0, gross: 0, eligibleRaw: 0 },
      0: { rawSum: 0, net: 0, tax: 0, gross: 0, eligibleRaw: 0 }
    };

    var processedItems = items.map(function (item) {
      var qty = Math.max(0, Number(item.qty) || 0);
      var unitPrice = Math.max(0, Number(item.unitPrice) || 0);
      var rate = item.taxRate === 8 || item.taxRate === 0 ? item.taxRate : 10;
      var lineAmount = Math.round(qty * unitPrice);
      var eligible = item.withholdingEligible !== false;

      buckets[rate].rawSum += lineAmount;
      if (eligible) {
        buckets[rate].eligibleRaw += lineAmount;
      }

      return {
        description: String(item.description || "").trim(),
        qty: qty,
        unitPrice: unitPrice,
        taxRate: rate,
        lineAmount: lineAmount,
        withholdingEligible: eligible
      };
    });

    [10, 8, 0].forEach(function (rate) {
      var b = buckets[rate];
      if (b.rawSum === 0) {
        return;
      }
      if (rate === 0) {
        b.net = b.rawSum;
        b.tax = 0;
        b.gross = b.rawSum;
        return;
      }
      if (taxMode === "exclusive") {
        b.net = b.rawSum;
        b.tax = integerDivideRound(b.net * rate, 100, roundingMode);
        b.gross = b.net + b.tax;
      } else {
        b.gross = b.rawSum;
        b.tax = integerDivideRound(b.gross * rate, 100 + rate, roundingMode);
        b.net = b.gross - b.tax;
      }
    });

    var netTotal = buckets[10].net + buckets[8].net + buckets[0].net;
    var taxTotal = buckets[10].tax + buckets[8].tax + buckets[0].tax;
    var grossTotal = buckets[10].gross + buckets[8].gross + buckets[0].gross;

    // 源泉徴収対象額の算出（原則：税抜金額。税込入力時は消費税分を除いた税抜額を算出）
    var withholdingBaseAmount = 0;
    [10, 8, 0].forEach(function (rate) {
      var b = buckets[rate];
      if (b.eligibleRaw <= 0) {
        return;
      }
      if (withholdingBaseMode === "inclusive") {
        if (taxMode === "inclusive" || rate === 0) {
          withholdingBaseAmount += b.eligibleRaw;
        } else {
          var estTax = integerDivideRound(b.eligibleRaw * rate, 100, roundingMode);
          withholdingBaseAmount += b.eligibleRaw + estTax;
        }
      } else {
        if (taxMode === "exclusive" || rate === 0) {
          withholdingBaseAmount += b.eligibleRaw;
        } else {
          var inclTax = integerDivideRound(b.eligibleRaw * rate, 100 + rate, roundingMode);
          withholdingBaseAmount += b.eligibleRaw - inclTax;
        }
      }
    });

    var withholdingTax = calculateWithholdingTax(withholdingBaseAmount, withholdingMode);
    var netPayout = grossTotal - withholdingTax;

    return {
      taxMode: taxMode,
      roundingMode: roundingMode,
      withholdingMode: withholdingMode,
      withholdingBaseMode: withholdingBaseMode,
      items: processedItems,
      breakdown: {
        rate10: { net: buckets[10].net, tax: buckets[10].tax, gross: buckets[10].gross },
        rate8: { net: buckets[8].net, tax: buckets[8].tax, gross: buckets[8].gross },
        rate0: { net: buckets[0].net, tax: buckets[0].tax, gross: buckets[0].gross }
      },
      netTotal: netTotal,
      taxTotal: taxTotal,
      grossTotal: grossTotal,
      withholdingBaseAmount: withholdingBaseAmount,
      withholdingTax: withholdingTax,
      netPayout: netPayout
    };
  }

  function sanitizeFilenameSegment(text) {
    var normalized = normalizeFullWidth(text || "").trim();
    return normalized
      .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function buildDenshiChoboFilename(params) {
    var p = params || {};
    var sep = p.separator === "-" ? "-" : "_";
    var rawDate = normalizeFullWidth(p.date || "").replace(/[^\d]/g, "");
    var datePart = rawDate.length >= 8 ? rawDate.slice(0, 8) : "YYYYMMDD";
    var partnerPart = sanitizeFilenameSegment(p.partnerName) || "取引先未設定";
    var amountNum = Math.max(0, Math.round(Number(p.amount) || 0));
    var amountPart = p.includeYenSuffix ? String(amountNum) + "円" : String(amountNum);
    var docType = sanitizeFilenameSegment(p.docType || "請求書") || "請求書";

    var parts = [datePart, partnerPart, amountPart, docType];
    var docNo = sanitizeFilenameSegment(p.invoiceNumber || "");
    if (docNo) {
      parts.push(docNo);
    }
    var ext = sanitizeFilenameSegment(p.extension || "pdf").toLowerCase() || "pdf";
    return parts.join(sep) + "." + ext;
  }

  function checkJapanInvoiceCompliance(meta, calcResult) {
    var m = meta || {};
    var tCheck = validateJapanTNumber(m.tNumber || "");
    var has8Percent = calcResult && calcResult.breakdown && calcResult.breakdown.rate8.gross > 0;
    var itemsValid =
      calcResult &&
      Array.isArray(calcResult.items) &&
      calcResult.items.length > 0 &&
      calcResult.items.every(function (it) {
        return it.description.length > 0 && it.lineAmount >= 0;
      });

    return [
      {
        id: "issuer_and_t_number",
        label: "① 発行者の氏名・名称および登録番号（T＋13桁）",
        ok: Boolean(String(m.issuerName || "").trim()) && tCheck.validFormat,
        detail: !String(m.issuerName || "").trim()
          ? "発行者名を入力してください。"
          : tCheck.message
      },
      {
        id: "issue_date",
        label: "② 取引年月日",
        ok: /^\d{4}-\d{2}-\d{2}$/.test(String(m.issueDate || "").trim()),
        detail: /^\d{4}-\d{2}-\d{2}$/.test(String(m.issueDate || "").trim())
          ? "取引年月日が設定されています。"
          : "YYYY-MM-DD 形式で取引年月日を指定してください。"
      },
      {
        id: "items_and_reduced_mark",
        label: "③ 取引内容（軽減税率対象品目がある旨の明記）",
        ok: Boolean(itemsValid),
        detail: itemsValid
          ? has8Percent
            ? "明細入力済み（8%軽減税率対象品目に※印を自動付与します）。"
            : "明細入力済み。"
          : "品目名が空欄の明細行があります。"
      },
      {
        id: "rate_grouped_totals",
        label: "④ 税率ごとに区分して合計した対価の額及び適用税率",
        ok: Boolean(calcResult && calcResult.grossTotal > 0),
        detail: "10%・8%・対象外ごとに税抜／税込対価を自動区分済み。"
      },
      {
        id: "rate_grouped_tax",
        label: "⑤ 税率ごとに区分した消費税額等（端数処理は税率ごとに1回）",
        ok: Boolean(calcResult),
        detail: "インボイス制度規定どおり、税率ごとの合計に対して1回だけ端数処理を行っています。"
      },
      {
        id: "recipient_name",
        label: "⑥ 書類の交付を受ける事業者の氏名・名称",
        ok: Boolean(String(m.clientName || "").trim()),
        detail: String(m.clientName || "").trim()
          ? "取引先名（宛名）が設定されています。"
          : "請求先の事業者名または氏名を入力してください。"
      }
    ];
  }

  function csvEscape(value) {
    var str = String(value === undefined || value === null ? "" : value);
    if (/^[=+\-@]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function buildJapanInvoiceCsv(meta, calcResult, withBom) {
    var m = meta || {};
    var tCheck = validateJapanTNumber(m.tNumber || "");
    var rows = [
      ["種別", "項目", "内容", "金額・数値", "備考"],
      ["基本情報", "請求書番号", m.invoiceNumber || "", "", ""],
      ["基本情報", "取引年月日", m.issueDate || "", "", ""],
      ["基本情報", "支払期限", m.dueDate || "", "", ""],
      ["発行者", "氏名・名称", m.issuerName || "", "", ""],
      ["発行者", "登録番号", tCheck.normalized || m.tNumber || "", "", tCheck.validFormat ? "形式適合" : "要確認"],
      ["請求先", "取引先名", m.clientName || "", "", ""],
      ["集計", "10%標準税率対象（税抜）", "", calcResult.breakdown.rate10.net, ""],
      ["集計", "10%消費税額", "", calcResult.breakdown.rate10.tax, ""],
      ["集計", "8%軽減税率対象（税抜）", "", calcResult.breakdown.rate8.net, ""],
      ["集計", "8%消費税額", "", calcResult.breakdown.rate8.tax, ""],
      ["集計", "対象外・非課税", "", calcResult.breakdown.rate0.net, ""],
      ["集計", "合計（税込）", "", calcResult.grossTotal, ""],
      ["源泉徴収", "源泉徴収対象額", "", calcResult.withholdingBaseAmount, calcResult.withholdingBaseMode],
      ["源泉徴収", "源泉徴収税額", "", calcResult.withholdingTax, calcResult.withholdingMode],
      ["支払額", "差引お振込金額", "", calcResult.netPayout, ""],
      ["明細", "品目名", "税率区分", "単価×数量（計上額）", "源泉対象"]
    ];

    (calcResult.items || []).forEach(function (item) {
      var label = item.taxRate === 8 ? "8%（軽減税率※）" : item.taxRate === 10 ? "10%（標準税率）" : "0%（対象外）";
      rows.push([
        "明細行",
        item.description + (item.taxRate === 8 ? " ※" : ""),
        label,
        item.lineAmount,
        "数量:" + item.qty + " / 単価:" + item.unitPrice + " / 源泉:" + (item.withholdingEligible ? "対象" : "対象外")
      ]);
    });

    var csv = rows
      .map(function (r) {
        return r.map(csvEscape).join(",");
      })
      .join("\r\n");

    return withBom === false ? csv : "\uFEFF" + csv;
  }

  root.JpComplianceCore = {
    normalizeFullWidth: normalizeFullWidth,
    integerDivideRound: integerDivideRound,
    computeCorporateCheckDigit: computeCorporateCheckDigit,
    validateJapanTNumber: validateJapanTNumber,
    calculateWithholdingTax: calculateWithholdingTax,
    calculateJapanInvoice: calculateJapanInvoice,
    sanitizeFilenameSegment: sanitizeFilenameSegment,
    buildDenshiChoboFilename: buildDenshiChoboFilename,
    checkJapanInvoiceCompliance: checkJapanInvoiceCompliance,
    buildJapanInvoiceCsv: buildJapanInvoiceCsv
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
