(function () {
  "use strict";

  var Core = window.DeComplianceCore;
  if (!Core) {
    return;
  }

  var state = {
    items: [
      { description: "IT-Beratung & Softwarearchitektur", qty: 10, unitPrice: 120.0, taxRate: 19 },
      { description: "Fachbuch / Technische Dokumentation", qty: 1, unitPrice: 49.0, taxRate: 7 }
    ]
  };

  function el(id) {
    return document.getElementById(id);
  }

  function formatEur(amount) {
    return (
      Number(amount || 0).toLocaleString("de-DE", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }) + " €"
    );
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
      invoiceNumber: (el("de-invoice-no") && el("de-invoice-no").value) || "",
      issueDate: (el("de-issue-date") && el("de-issue-date").value) || "",
      deliveryDate: (el("de-delivery-date") && el("de-delivery-date").value) || "",
      sellerName: (el("de-seller-name") && el("de-seller-name").value) || "",
      sellerAddress: (el("de-seller-address") && el("de-seller-address").value) || "",
      ustId: (el("de-ust-id") && el("de-ust-id").value) || "",
      steuernummer: (el("de-steuernummer") && el("de-steuernummer").value) || "",
      iban: (el("de-iban") && el("de-iban").value) || "",
      buyerName: (el("de-buyer-name") && el("de-buyer-name").value) || "",
      buyerAddress: (el("de-buyer-address") && el("de-buyer-address").value) || "",
      leitwegId: (el("de-leitweg-id") && el("de-leitweg-id").value) || "",
      isB2G: Boolean(el("de-is-b2g") && el("de-is-b2g").checked)
    };
  }

  function readOptions() {
    return {
      isKleinunternehmer: Boolean(el("de-kleinunternehmer") && el("de-kleinunternehmer").checked),
      priceMode: (el("de-price-mode") && el("de-price-mode").value) || "netto",
      prevRevenue: Number((el("de-prev-rev") && el("de-prev-rev").value) || 0),
      currRevenue: Number((el("de-curr-rev") && el("de-curr-rev").value) || 0)
    };
  }

  function renderItemsTable() {
    var tbody = el("de-items-body");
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
      inpDesc.setAttribute("aria-label", "Position " + (idx + 1));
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
      inpQty.step = "0.5";
      inpQty.className = "line-input line-input-num";
      inpQty.value = String(item.qty);
      inpQty.setAttribute("aria-label", "Menge " + (idx + 1));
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
      inpPrice.step = "0.01";
      inpPrice.className = "line-input line-input-num";
      inpPrice.value = String(item.unitPrice);
      inpPrice.setAttribute("aria-label", "Einzelpreis " + (idx + 1));
      inpPrice.addEventListener("input", function () {
        state.items[idx].unitPrice = Math.max(0, Number(inpPrice.value) || 0);
        recalculateAndRender();
      });
      tdPrice.appendChild(inpPrice);
      tr.appendChild(tdPrice);

      var tdRate = document.createElement("td");
      var selRate = document.createElement("select");
      selRate.className = "line-input";
      selRate.setAttribute("aria-label", "USt-Satz " + (idx + 1));
      [
        { val: "19", label: "19 % Regel" },
        { val: "7", label: "7 % Ermäßigt" },
        { val: "0", label: "0 % Steuerfrei" }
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

      var tdDel = document.createElement("td");
      var btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "btn btn-sm btn-danger";
      btnDel.textContent = "Entfernen";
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

    var ustRes = Core.validateGermanUstId(meta.ustId);
    var ustBox = el("de-ust-status");
    if (ustBox) {
      ustBox.className = "status-box " + (ustRes.status === "ok" ? "ok" : ustRes.status === "error" ? "err" : "");
      ustBox.textContent = ustRes.message;
    }

    var leitwegRes = Core.validateLeitwegId(meta.leitwegId);
    var lwBox = el("de-leitweg-status");
    if (lwBox) {
      lwBox.className = "status-box " + (leitwegRes.status === "ok" ? "ok" : leitwegRes.status === "error" ? "err" : "");
      lwBox.textContent = leitwegRes.message;
    }

    var ibanRes = Core.validateIban(meta.iban);
    var ibanBox = el("de-iban-status");
    if (ibanBox) {
      ibanBox.className = "status-box " + (ibanRes.status === "ok" ? "ok" : ibanRes.status === "error" ? "err" : "");
      ibanBox.textContent = ibanRes.message + (ibanRes.formatted ? " (" + ibanRes.formatted + ")" : "");
    }

    var limitRes = Core.evaluateKleinunternehmerLimits(opts.prevRevenue, opts.currRevenue);
    var limitBox = el("de-limit-status");
    if (limitBox) {
      limitBox.className = "status-box " + (limitRes.eligible ? "ok" : "warn");
      limitBox.textContent = limitRes.message;
    }

    var calc = Core.calculateGermanInvoice({
      items: state.items,
      isKleinunternehmer: opts.isKleinunternehmer,
      priceMode: opts.priceMode
    });

    el("de-19-net").textContent = formatEur(calc.breakdown.rate19.net);
    el("de-19-tax").textContent = formatEur(calc.breakdown.rate19.tax);
    el("de-7-net").textContent = formatEur(calc.breakdown.rate7.net);
    el("de-7-tax").textContent = formatEur(calc.breakdown.rate7.tax);
    el("de-0-net").textContent = formatEur(calc.breakdown.rate0.net);
    el("de-net-total").textContent = formatEur(calc.netTotal);
    el("de-tax-total").textContent = formatEur(calc.taxTotal);
    el("de-gross-total").textContent = formatEur(calc.grossTotal);

    var noticeBox = el("de-legal-notice");
    if (noticeBox) {
      noticeBox.textContent = calc.isKleinunternehmer
        ? calc.legalNotice
        : "Regelbesteuerung aktiv: Umsatzsteuer wird nach Steuersätzen (19 % / 7 %) gesondert ausgewiesen.";
    }

    var checks = Core.checkXRechnungFields(meta, calc);
    var listEl = el("de-xrechnung-list");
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
        badge.textContent = chk.ok ? "OK" : "Prüfen";

        li.appendChild(left);
        li.appendChild(badge);
        listEl.appendChild(li);
      });
    }

    // Druckvorschau aktualisieren
    el("pv-de-invoice-no").textContent = meta.invoiceNumber || "—";
    el("pv-de-issue-date").textContent = meta.issueDate || "—";
    el("pv-de-delivery-date").textContent = meta.deliveryDate || "—";
    el("pv-de-seller").textContent = meta.sellerName + (meta.sellerAddress ? " · " + meta.sellerAddress : "");
    el("pv-de-tax-ids").textContent =
      "USt-IdNr.: " + (ustRes.normalized || "—") + " | Steuernr.: " + (meta.steuernummer || "—");
    el("pv-de-buyer").textContent = meta.buyerName + (meta.buyerAddress ? " · " + meta.buyerAddress : "");
    el("pv-de-leitweg").textContent = leitwegRes.normalized ? "Leitweg-ID (BT-10): " + leitwegRes.normalized : "";
    el("pv-de-iban").textContent = "IBAN: " + (ibanRes.formatted || meta.iban || "—");
    el("pv-de-gross").textContent = formatEur(calc.grossTotal);
    el("pv-de-19-line").textContent =
      formatEur(calc.breakdown.rate19.net) + " (USt " + formatEur(calc.breakdown.rate19.tax) + ")";
    el("pv-de-7-line").textContent =
      formatEur(calc.breakdown.rate7.net) + " (USt " + formatEur(calc.breakdown.rate7.tax) + ")";
    el("pv-de-legal").textContent = calc.isKleinunternehmer
      ? calc.legalNotice
      : "Ausweis der Umsatzsteuer gemäß § 14 Abs. 4 UStG.";

    var pvBody = el("pv-de-items-body");
    pvBody.textContent = "";
    calc.items.forEach(function (it) {
      var tr = document.createElement("tr");
      var td1 = document.createElement("td");
      td1.textContent = it.description || "—";
      var td2 = document.createElement("td");
      td2.className = "num";
      td2.textContent = String(it.qty);
      var td3 = document.createElement("td");
      td3.className = "num";
      td3.textContent = formatEur(it.unitPrice);
      var td4 = document.createElement("td");
      td4.textContent = String(it.effectiveRate) + " %";
      var td5 = document.createElement("td");
      td5.className = "num";
      td5.textContent = formatEur(it.lineAmount);
      tr.appendChild(td1);
      tr.appendChild(td2);
      tr.appendChild(td3);
      tr.appendChild(td4);
      tr.appendChild(td5);
      pvBody.appendChild(tr);
    });
  }

  function bindEvents() {
    var inputIds = [
      "de-invoice-no",
      "de-issue-date",
      "de-delivery-date",
      "de-seller-name",
      "de-seller-address",
      "de-ust-id",
      "de-steuernummer",
      "de-iban",
      "de-buyer-name",
      "de-buyer-address",
      "de-leitweg-id",
      "de-is-b2g",
      "de-kleinunternehmer",
      "de-price-mode",
      "de-prev-rev",
      "de-curr-rev"
    ];

    inputIds.forEach(function (id) {
      var node = el(id);
      if (node) {
        node.addEventListener("input", recalculateAndRender);
        node.addEventListener("change", recalculateAndRender);
      }
    });

    var addBtn = el("de-add-item");
    if (addBtn) {
      addBtn.addEventListener("click", function () {
        state.items.push({
          description: "Neue Leistungsposition",
          qty: 1,
          unitPrice: 250.0,
          taxRate: 19
        });
        renderItemsTable();
        recalculateAndRender();
      });
    }

    var csvBtn = el("de-export-csv");
    if (csvBtn) {
      csvBtn.addEventListener("click", function () {
        var meta = readMeta();
        var opts = readOptions();
        var calc = Core.calculateGermanInvoice({
          items: state.items,
          isKleinunternehmer: opts.isKleinunternehmer,
          priceMode: opts.priceMode
        });
        var csv = Core.buildGermanInvoiceCsv(meta, calc, true);
        var cleanNo = (meta.invoiceNumber || "RE").replace(/[^A-Za-z0-9_-]/g, "_");
        downloadTextFile("Rechnung_" + cleanNo + ".csv", csv, "text/csv;charset=utf-8;");
      });
    }

    var printBtn = el("de-print-pdf");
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
