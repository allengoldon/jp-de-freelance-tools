# JP & DE Freelance Tax & Invoice Compliance Tools

**100% Client-Side Privacy-First Compliance Suite for Freelancers in Japan & Germany (`インボイス制度` / `§ 19 UStG`)**

Live Portal: `https://allengoldon.github.io/jp-de-freelance-tools/`

## Modules

- **`index.html`** — Bilingual Japanese / German portal linking both regional compliance workspaces.
- **`ja/index.html`** — **日本フリーランス専区（日本語ネイティブ）**
  - Qualified Invoice (`適格請求書 / インボイス制度`) `T` + 13-digit registration number format & corporate check-digit (Modulus 9) validator
  - `10%` standard & `8%` reduced tax rate (`軽減税率`) breakdown with per-rate single rounding (`切り捨て / 四捨五入 / 切り上げ`, tax-exclusive & tax-inclusive)
  - Income Tax Withholding (`源泉徴収税 10.21% / 20.42%` per Art. 204, excl./incl. base toggle)
  - Electronic Bookkeeping Act (`電子帳簿保存法`) compliant filename generator (`YYYYMMDD_取引先_金額_区分.pdf`)
  - 6-requirement Qualified Invoice checklist, UTF-8 BOM CSV export & A4 Print-to-PDF sheet
- **`de/index.html`** — **Deutschland Freelancer (§ 19 UStG & XRechnung)**
  - `§ 19 UStG` Kleinunternehmer mode (auto-inserts `"Gemäß § 19 UStG wird keine Umsatzsteuer berechnet."` & checks 25.000 € / 100.000 € revenue thresholds)
  - `19%` / `7%` / `0%` MwSt. cent-exact Brutto ↔ Netto calculator
  - Mathematical check-digit validators:
    - German `USt-IdNr.` (`DE` + 9 digits, ISO 7064 Mod 11,10)
    - `Leitweg-ID` (`BT-10` KoSIT structure + ISO 7064 Mod 97-10)
    - `IBAN` (`BT-84` country length + ISO 7064 Mod 97-10)
  - `§ 14 Abs. 4 UStG` / `EN 16931` (`XRechnung`) mandatory field checklist, semicolon Excel CSV export & A4 Print-to-PDF sheet

## Security & Privacy Guarantees

- **Strict CSP (`connect-src 'none'`, `default-src 'none'`):** All logic executes strictly in-browser; zero server uploads, zero external CDNs, zero trackers.
- **Relative Path Portability:** Runs cleanly at both domain roots and GitHub Pages subpaths.

## Verification

```bash
python3 -B -m unittest discover -s tests -v
```

## Companion Batch & Chrome Extensions (Zero-Upload)

- **Live White-Label E-Invoice Audit PDF Preview:** [eu-xrechnung-jp-einvoice-audit.html](https://allengoldon.github.io/previews/eu-xrechnung-jp-einvoice-audit.html)
- **EU XRechnung EN 16931 & Japan Qualified Invoice Batch Kit (`$39` Solo / `$79` Team):** [Gumroad](https://havsoul.gumroad.com/l/eu-xrechnung-japan-einvoice-compliance-pack) · [Free XML Validator Studio](https://allengoldon.github.io/eu-de-jp-einvoice-validator-studio/) · [Implementation Guide](https://allengoldon.github.io/guides/germany-xrechnung-en16931-japan-qualified-invoice-guide.html)
- **Local CSV & Invoice Instant Auditor (`267+` installs, `connect-src 'none'`):** [Chrome Web Store](https://chromewebstore.google.com/detail/oihceabclgljfcekfmjddbachfbaefff) · [Pro License (`$29` / `$79`)](https://havsoul.gumroad.com/l/local-csv-invoice-auditor-pro) · [Browser CSV Sandbox](https://allengoldon.github.io/demos/local-csv-invoice-auditor-sandbox.html)
- **DevPulse All-Access Bundle (`$99` Solo / `$149` Agency Unlimited):** [Gumroad](https://havsoul.gumroad.com/l/devpulse-all-access-bundle)
