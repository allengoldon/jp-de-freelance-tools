(function () {
  "use strict";

  var Core = window.JpComplianceCore;
  if (!Core) {
    return;
  }

  var state = {
    items: [
      { description: "Webシステム開発・UI設計支援", qty: 1, unitPrice: 300000, taxRate: 10, withholdingEligible: true },
      { description: "取材用飲食料品（軽減税率対象）", qty: 2, unitPrice: 2500, taxRate: 8, withholdingEligible: false }
    ]
  };

  function el(id) {
    return document.getElementById(id);
  }

  function formatYen(amount) {
    return "¥" + Math.round(Number(amount) || 0).toLocaleString("ja-JP");
  }

  function downloadTextFile(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType || "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function readMeta() {
    return {
      invoiceNumber: (el("jp-invoice-no") && el("jp-invoice-no").value) || "",
      issueDate: (el("jp-issue-date") && el("jp-issue-date").value) || "",
      dueDate: (el("jp-due-date") && el("jp-due-date").value) || "",
      issuerName: (el("jp-issuer-name") && el("jp-issuer-name").value) || "",
      issuerAddress: (el("jp-issuer-address") && el("jp-issuer-address").value) || "",
      tNumber: (el("jp-t-number") && el("jp-t-number").value) || "",
      clientName: (el("jp-client-name") && el("jp-client-name").value) || "",
      bankInfo: (el("jp-bank-info") && el("jp-bank-info").value) || ""
    };
  }

  function readOptions() {
    return {
      taxMode: (el("jp-tax-mode") && el("jp-tax-mode").value) || "exclusive",
      roundingMode: (el("jp-rounding-mode") && el("jp-rounding-mode").value) || "floor",
      withholdingMode: (el("jp-withholding-mode") && el("jp-withholding-mode").value) || "auto",
      withholdingBase: (el("jp-withholding-base") && el("jp-withholding-base").value) || "exclusive"
    };
  }

  function renderItemsTable() {
    var tbody = el("jp-items-body");
    if (!tbody) {
      return;
    }
    tbody.textContent = "";

    state.items.forEach(function (item, idx) {
      var tr = document.createElement("tr");

      var tdDesc = document.createElement("td");
      var inpDesc = document.createElement("input");
      inpDesc.type = "text";
      inpDesc.className = "line-input";
      inpDesc.value = item.description;
      inpDesc.setAttribute("aria-label", "品目名 " + (idx + 1));
      inpDesc.addEventListener("input", function () {
        state.items[idx].description = inpDesc.value;
        recalculateAndRender();
      });
      tdDesc.appendChild(inpDesc);
      tr.appendChild(tdDesc);

      var tdQty = document.createElement("td");
      var inpQty = document.createElement("input");
      inpQty.type = "number";
      inpQty.min = "0";
      inpQty.step = "1";
      inpQty.className = "line-input line-input-num";
      inpQty.value = String(item.qty);
      inpQty.setAttribute("aria-label", "数量 " + (idx + 1));
      inpQty.addEventListener("input", function () {
        state.items[idx].qty = Math.max(0, Number(inpQty.value) || 0);
        recalculateAndRender();
      });
      tdQty.appendChild(inpQty);
      tr.appendChild(tdQty);

      var tdPrice = document.createElement("td");
      var inpPrice = document.createElement("input");
      inpPrice.type = "number";
      inpPrice.min = "0";
      inpPrice.step = "1";
      inpPrice.className = "line-input line-input-num";
      inpPrice.value = String(item.unitPrice);
      inpPrice.setAttribute("aria-label", "単価 " + (idx + 1));
      inpPrice.addEventListener("input", function () {
        state.items[idx].unitPrice = Math.max(0, Number(inpPrice.value) || 0);
        recalculateAndRender();
      });
      tdPrice.appendChild(inpPrice);
      tr.appendChild(tdPrice);

      var tdRate = document.createElement("td");
      var selRate = document.createElement("select");
      selRate.className = "line-input";
      selRate.setAttribute("aria-label", "税率 " + (idx + 1));
      [
        { val: "10", label: "10% 標準" },
        { val: "8", label: "8% 軽減※" },
        { val: "0", label: "0% 対象外" }
      ].forEach(function (optData) {
        var opt = document.createElement("option");
        opt.value = optData.val;
        opt.textContent = optData.label;
        if (String(item.taxRate) === optData.val) {
          opt.selected = true;
        }
        selRate.appendChild(opt);
      });
      selRate.addEventListener("change", function () {
        state.items[idx].taxRate = Number(selRate.value);
        recalculateAndRender();
      });
      tdRate.appendChild(selRate);
      tr.appendChild(tdRate);

      var tdWh = document.createElement("td");
      var chkWh = document.createElement("input");
      chkWh.type = "checkbox";
      chkWh.checked = item.withholdingEligible !== false;
      chkWh.setAttribute("aria-label", "源泉徴収対象 " + (idx + 1));
      chkWh.addEventListener("change", function () {
        state.items[idx].withholdingEligible = chkWh.checked;
        recalculateAndRender();
      });
      tdWh.appendChild(chkWh);
      tr.appendChild(tdWh);

      var tdDel = document.createElement("td");
      var btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "btn btn-sm btn-danger";
      btnDel.textContent = "削除";
      btnDel.disabled = state.items.length <= 1;
      btnDel.addEventListener("click", function () {
        if (state.items.length > 1) {
          state.items.splice(idx, 1);
          renderItemsTable();
          recalculateAndRender();
        }
      });
      tdDel.appendChild(btnDel);
      tr.appendChild(tdDel);

      tbody.appendChild(tr);
    });
  }

  function recalculateAndRender() {
    var meta = readMeta();
    var opts = readOptions();
    var tResult = Core.validateJapanTNumber(meta.tNumber);

    var tBox = el("jp-t-status");
    if (tBox) {
      tBox.className = "status-box " + (tResult.status === "ok" ? "ok" : tResult.status === "warn" ? "warn" : tResult.status === "error" ? "err" : "");
      tBox.textContent = tResult.message + (tResult.normalized ? "（正規化：" + tResult.normalized + "）" : "");
    }

    var calc = Core.calculateJapanInvoice({
      items: state.items,
      taxMode: opts.taxMode,
      roundingMode: opts.roundingMode,
      withholdingMode: opts.withholdingMode,
      withholdingBase: opts.withholdingBase
    });

    el("jp-10-net").textContent = formatYen(calc.breakdown.rate10.net);
    el("jp-10-tax").textContent = formatYen(calc.breakdown.rate10.tax);
    el("jp-8-net").textContent = formatYen(calc.breakdown.rate8.net);
    el("jp-8-tax").textContent = formatYen(calc.breakdown.rate8.tax);
    el("jp-0-net").textContent = formatYen(calc.breakdown.rate0.net);
    el("jp-net-total").textContent = formatYen(calc.netTotal);
    el("jp-tax-total").textContent = formatYen(calc.taxTotal);
    el("jp-gross-total").textContent = formatYen(calc.grossTotal);
    el("jp-wh-base").textContent = formatYen(calc.withholdingBaseAmount);
    el("jp-wh-tax").textContent = "-" + formatYen(calc.withholdingTax);
    el("jp-net-payout").textContent = formatYen(calc.netPayout);

    // 電子帳簿保存法ファイル名生成
    var docType = (el("jp-dencho-doctype") && el("jp-dencho-doctype").value) || "請求書";
    var sep = (el("jp-dencho-sep") && el("jp-dencho-sep").value) || "_";
    var usePayout = Boolean(el("jp-dencho-use-payout") && el("jp-dencho-use-payout").checked);
    var filename = Core.buildDenshiChoboFilename({
      date: meta.issueDate,
      partnerName: meta.clientName,
      amount: usePayout ? calc.netPayout : calc.grossTotal,
      docType: docType,
      invoiceNumber: meta.invoiceNumber,
      separator: sep,
      extension: "pdf"
    });
    el("jp-dencho-preview").textContent = filename;

    // 適格請求書6要件チェックリスト
    var checks = Core.checkJapanInvoiceCompliance(meta, calc);
    var listEl = el("jp-compliance-list");
    if (listEl) {
      listEl.textContent = "";
      checks.forEach(function (chk) {
        var li = document.createElement("li");
        var left = document.createElement("div");
        var strong = document.createElement("strong");
        strong.textContent = chk.label;
        var desc = document.createElement("div");
        desc.className = "muted";
        desc.textContent = chk.detail;
        left.appendChild(strong);
        left.appendChild(desc);

        var badge = document.createElement("span");
        badge.className = "badge " + (chk.ok ? "badge-ok" : "badge-warn");
        badge.textContent = chk.ok ? "OK" : "要確認";

        li.appendChild(left);
        li.appendChild(badge);
        listEl.appendChild(li);
      });
    }

    // 印刷PDFプレビュー更新
    el("pv-jp-invoice-no").textContent = meta.invoiceNumber || "—";
    el("pv-jp-issue-date").textContent = meta.issueDate || "—";
    el("pv-jp-due-date").textContent = meta.dueDate || "—";
    el("pv-jp-client-name").textContent = (meta.clientName || "（取引先未入力）") + " 御中";
    el("pv-jp-issuer-name").textContent = meta.issuerName || "（発行者未入力）";
    el("pv-jp-issuer-address").textContent = meta.issuerAddress || "";
    el("pv-jp-t-number").textContent = "登録番号: " + (tResult.normalized || "未設定");
    el("pv-jp-bank-info").textContent = meta.bankInfo || "";
    el("pv-jp-gross-banner").textContent = formatYen(calc.grossTotal);
    el("pv-jp-payout-banner").textContent = formatYen(calc.netPayout);

    var pvBody = el("pv-jp-items-body");
    pvBody.textContent = "";
    calc.items.forEach(function (item) {
      var tr = document.createElement("tr");
      var td1 = document.createElement("td");
      td1.textContent = (item.description || "（項目未入力）") + (item.taxRate === 8 ? " ※" : "");
      var td2 = document.createElement("td");
      td2.className = "num";
      td2.textContent = String(item.qty);
      var td3 = document.createElement("td");
      td3.className = "num";
      td3.textContent = formatYen(item.unitPrice);
      var td4 = document.createElement("td");
      td4.textContent = item.taxRate === 8 ? "8%※" : item.taxRate + "%";
      var td5 = document.createElement("td");
      td5.className = "num";
      td5.textContent = formatYen(item.lineAmount);
      tr.appendChild(td1);
      tr.appendChild(td2);
      tr.appendChild(td3);
      tr.appendChild(td4);
      tr.appendChild(td5);
      pvBody.appendChild(tr);
    });

    el("pv-jp-10-line").textContent =
      formatYen(calc.breakdown.rate10.net) + "（消費税 " + formatYen(calc.breakdown.rate10.tax) + "）";
    el("pv-jp-8-line").textContent =
      formatYen(calc.breakdown.rate8.net) + "（消費税 " + formatYen(calc.breakdown.rate8.tax) + "）";
    el("pv-jp-wh-line").textContent = "-" + formatYen(calc.withholdingTax);
  }

  function bindEvents() {
    var inputIds = [
      "jp-invoice-no",
      "jp-issue-date",
      "jp-due-date",
      "jp-issuer-name",
      "jp-issuer-address",
      "jp-t-number",
      "jp-client-name",
      "jp-bank-info",
      "jp-tax-mode",
      "jp-rounding-mode",
      "jp-withholding-mode",
      "jp-withholding-base",
      "jp-dencho-doctype",
      "jp-dencho-sep",
      "jp-dencho-use-payout"
    ];

    inputIds.forEach(function (id) {
      var node = el(id);
      if (node) {
        node.addEventListener("input", recalculateAndRender);
        node.addEventListener("change", recalculateAndRender);
      }
    });

    var addBtn = el("jp-add-item");
    if (addBtn) {
      addBtn.addEventListener("click", function () {
        state.items.push({
          description: "新規業務項目",
          qty: 1,
          unitPrice: 50000,
          taxRate: 10,
          withholdingEligible: true
        });
        renderItemsTable();
        recalculateAndRender();
      });
    }

    var copyBtn = el("jp-copy-filename");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var text = el("jp-dencho-preview").textContent;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(
            function () {
              copyBtn.textContent = "コピー済み";
              setTimeout(function () {
                copyBtn.textContent = "ファイル名をコピー";
              }, 1600);
            },
            function () {
              copyBtn.textContent = "手動コピーしてください";
            }
          );
        }
      });
    }

    var csvBtn = el("jp-export-csv");
    if (csvBtn) {
      csvBtn.addEventListener("click", function () {
        var meta = readMeta();
        var opts = readOptions();
        var calc = Core.calculateJapanInvoice({
          items: state.items,
          taxMode: opts.taxMode,
          roundingMode: opts.roundingMode,
          withholdingMode: opts.withholdingMode,
          withholdingBase: opts.withholdingBase
        });
        var csv = Core.buildJapanInvoiceCsv(meta, calc, true);
        var csvName = Core.buildDenshiChoboFilename({
          date: meta.issueDate,
          partnerName: meta.clientName,
          amount: calc.netPayout,
          docType: "請求書明細",
          invoiceNumber: meta.invoiceNumber,
          extension: "csv"
        });
        downloadTextFile(csvName, csv, "text/csv;charset=utf-8;");
      });
    }

    var printBtn = el("jp-print-pdf");
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        window.print();
      });
    }
  }

  function init() {
    renderItemsTable();
    bindEvents();
    recalculateAndRender();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
