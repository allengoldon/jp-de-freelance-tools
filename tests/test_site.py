import re
import subprocess
import unittest
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from typing import List, Tuple

PROJECT_ROOT = Path(__file__).resolve().parent.parent
JSC_BIN = Path("/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc")
CANONICAL_BASE = "https://allengoldon.github.io/jp-de-freelance-tools/"

REQUIRED_FILES = [
    ".gitignore",
    ".nojekyll",
    "README.md",
    "robots.txt",
    "sitemap.xml",
    "index.html",
    "ja/index.html",
    "de/index.html",
    "assets/css/styles.css",
    "assets/js/theme.js",
    "assets/js/jp-core.js",
    "assets/js/jp-app.js",
    "assets/js/de-core.js",
    "assets/js/de-app.js",
    "tests/test_js_logic.js",
    "tests/test_site.py",
]

HTML_FILES = [
    "index.html",
    "ja/index.html",
    "de/index.html",
]

REQUIRED_CROSS_LINKS = [
    "https://apify.com/devpulse_labs",
    "https://allengoldon.github.io/devpulse-tools/",
    "https://allengoldon.github.io/previews/eu-xrechnung-jp-einvoice-audit.html",
    "https://allengoldon.github.io/eu-de-jp-einvoice-validator-studio/",
    "https://allengoldon.github.io/demos/local-csv-invoice-auditor-sandbox.html",
    "https://allengoldon.github.io/guides/germany-xrechnung-en16931-japan-qualified-invoice-guide.html",
    "https://havsoul.gumroad.com/l/eu-xrechnung-japan-einvoice-compliance-pack",
    "https://havsoul.gumroad.com/l/local-csv-invoice-auditor-pro",
    "https://havsoul.gumroad.com/l/devpulse-all-access-bundle",
    "https://chromewebstore.google.com/detail/oihceabclgljfcekfmjddbachfbaefff",
]

FORBIDDEN_CDN_OR_TRACKER_PATTERNS = [
    r"googletagmanager\.com",
    r"google-analytics\.com",
    r"\bgtag\s*\(",
    r"cdn\.jsdelivr\.net",
    r"unpkg\.com",
    r"cdnjs\.cloudflare\.com",
    r"fonts\.googleapis\.com",
    r"fonts\.gstatic\.com",
    r"mixpanel",
    r"hotjar",
    r"connect\.facebook\.net",
    r"YOUR_REF_CODE",
]

# Dynamic patterns so the test file itself never embeds forbidden literal strings
FORBIDDEN_LEAK_PATTERNS = [
    re.compile(r"/" + r"Volumes/"),
    re.compile(r"/" + r"Users/[A-Za-z0-9_.-]+/"),
    re.compile(r"Backtest" + r"-2TB"),
    re.compile(r"sk-[A-Za-z0-9]{20,}"),
    re.compile(r"ghp_[A-Za-z0-9]{20,}"),
]


class HtmlInspector(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.links: List[Tuple[str, str, str]] = []
        self.csp_values: List[str] = []
        self.inline_scripts = 0
        self.inline_styles = 0
        self.external_resources: List[Tuple[str, str]] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, str]]) -> None:
        attr_map = dict(attrs)
        if "style" in attr_map:
            self.inline_styles += 1

        if tag == "meta":
            http_equiv = (attr_map.get("http-equiv") or "").strip().lower()
            if http_equiv == "content-security-policy":
                self.csp_values.append(attr_map.get("content") or "")

        if tag == "script":
            src = attr_map.get("src")
            if src is None:
                self.inline_scripts += 1
            else:
                src = src.strip()
                self.links.append((tag, "src", src))
                if src.startswith(("http://", "https://", "//")):
                    self.external_resources.append((tag, src))

        if "href" in attr_map and attr_map["href"] is not None:
            href = attr_map["href"].strip()
            rel = (attr_map.get("rel") or "").strip().lower()
            if tag == "link" and rel == "canonical":
                self.links.append((tag, "canonical", href))
            else:
                self.links.append((tag, "href", href))
                if tag == "link" and href.startswith(("http://", "https://", "//")):
                    self.external_resources.append((tag, href))


class JpDeComplianceSiteTests(unittest.TestCase):
    def test_required_files_exist(self) -> None:
        for rel in REQUIRED_FILES:
            path = PROJECT_ROOT / rel
            self.assertTrue(path.exists(), f"Missing required file: {rel}")

    def test_html_csp_links_and_zero_external_assets(self) -> None:
        for rel in HTML_FILES:
            html_path = PROJECT_ROOT / rel
            content = html_path.read_text(encoding="utf-8")
            inspector = HtmlInspector()
            inspector.feed(content)

            # Strict CSP check
            self.assertTrue(inspector.csp_values, f"{rel} missing CSP meta tag")
            csp = inspector.csp_values[0]
            self.assertIn("connect-src 'none'", csp, f"{rel} CSP must include connect-src 'none'")
            self.assertIn("default-src 'none'", csp, f"{rel} CSP must include default-src 'none'")

            # Zero inline scripts or inline style attributes
            self.assertEqual(inspector.inline_scripts, 0, f"{rel} must have 0 inline scripts")
            self.assertEqual(inspector.inline_styles, 0, f"{rel} must have 0 inline style attributes")

            # Zero external scripts or stylesheets
            self.assertEqual(
                inspector.external_resources,
                [],
                f"{rel} loads external resources: {inspector.external_resources}",
            )

            # Footer cross-promotion links present without placeholders
            for url in REQUIRED_CROSS_LINKS:
                self.assertIn(url, content, f"{rel} missing cross-promo link {url}")

            # Relative path resolution (zero 404s, zero root-absolute / links)
            for tag, attr, target in inspector.links:
                if attr == "canonical":
                    self.assertTrue(target.startswith(CANONICAL_BASE), f"Bad canonical in {rel}: {target}")
                    continue
                if target.startswith("#") or target == "":
                    continue
                if target.startswith(("http://", "https://")):
                    self.assertIn(
                        target,
                        REQUIRED_CROSS_LINKS,
                        f"Unexpected external URL in {rel}: {target}",
                    )
                    continue
                self.assertFalse(target.startswith("/"), f"Root-absolute path forbidden in {rel}: {target}")
                clean_target = target.split("#", 1)[0].split("?", 1)[0]
                resolved = (html_path.parent / clean_target).resolve()
                self.assertTrue(
                    resolved.exists(),
                    f"Broken relative link in {rel} ({tag} {attr}={target} -> {resolved})",
                )

    def test_zero_cdn_trackers_and_leaks(self) -> None:
        self_file = Path(__file__).resolve()
        for path in PROJECT_ROOT.rglob("*"):
            if not path.is_file() or ".git" in path.parts or "__pycache__" in path.parts:
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            if path.resolve() != self_file:
                for pat in FORBIDDEN_CDN_OR_TRACKER_PATTERNS:
                    self.assertIsNone(
                        re.search(pat, text, re.IGNORECASE),
                        f"Forbidden CDN/tracker/placeholder pattern {pat} found in {path.relative_to(PROJECT_ROOT)}",
                    )
            for pat in FORBIDDEN_LEAK_PATTERNS:
                self.assertIsNone(
                    pat.search(text),
                    f"Forbidden internal leak pattern found in {path.relative_to(PROJECT_ROOT)}",
                )

    def test_robots_and_sitemap(self) -> None:
        robots = (PROJECT_ROOT / "robots.txt").read_text(encoding="utf-8")
        self.assertIn(f"Sitemap: {CANONICAL_BASE}sitemap.xml", robots)

        sitemap_text = (PROJECT_ROOT / "sitemap.xml").read_text(encoding="utf-8")
        root = ET.fromstring(sitemap_text)
        ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        locs = [el.text.strip() for el in root.findall("sm:url/sm:loc", ns) if el.text]
        self.assertIn(CANONICAL_BASE, locs)
        self.assertIn(f"{CANONICAL_BASE}ja/", locs)
        self.assertIn(f"{CANONICAL_BASE}de/", locs)

    def test_javascript_core_via_jsc(self) -> None:
        self.assertTrue(JSC_BIN.exists(), "JavaScriptCore jsc binary not found")
        res = subprocess.run(
            [str(JSC_BIN), "tests/test_js_logic.js"],
            cwd=str(PROJECT_ROOT),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(
            res.returncode,
            0,
            f"jsc failed with code {res.returncode}\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}",
        )
        self.assertIn("ALL JS UNIT TESTS PASSED", res.stdout)

    def test_trilingual_conversion_modules_present_and_print_hidden(self) -> None:
        root_html = (PROJECT_ROOT / "index.html").read_text(encoding="utf-8")
        ja_html = (PROJECT_ROOT / "ja" / "index.html").read_text(encoding="utf-8")
        de_html = (PROJECT_ROOT / "de" / "index.html").read_text(encoding="utf-8")

        for rel, content in (("index.html", root_html), ("ja/index.html", ja_html), ("de/index.html", de_html)):
            self.assertIn('class="dp-wl-section no-print"', content, f"{rel} banner must be print-hidden")
            self.assertIn("267+", content, f"{rel} missing 267+ install proof point")

        self.assertIn("白標監査PDFサンプルを見る", ja_html)
        self.assertIn("Chrome拡張を無料インストール", ja_html)
        self.assertIn("White-Label-PDF-Vorschau öffnen", de_html)
        self.assertIn("Chrome-Erweiterung kostenlos installieren", de_html)


if __name__ == "__main__":
    unittest.main()
