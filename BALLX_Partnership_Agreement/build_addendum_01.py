"""
Generate Addendum No. 1 — Assistente BALLX Internal Deployment & Zero-Markup
AI Cost Pass-Through (Final Execution Version) between Sell Tech IND.
Productions (India) and BALLX (64.230.868 THIAGO HENRIQUE TAVARES DA SILVEIRA,
Brazil).

Outputs:
  - BALLX_Partnership_Agreement/SellTech_x_BALLX_Addendum_01_Zero_Markup_AI_Cost_FINAL.docx
  - BALLX_Partnership_Agreement/SellTech_x_BALLX_Addendum_01_Zero_Markup_AI_Cost_FINAL.pdf

Usage:
    python BALLX_Partnership_Agreement/build_addendum_01.py
"""

import base64
import html as html_lib
import re
from pathlib import Path
from docx import Document
from docx.shared import Inches, Mm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_COLOR_INDEX
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_DIR = Path(__file__).resolve().parent
LOGO_PATH = ROOT_DIR / "BALLX_Partnership_Deck" / "assets" / "selltech-logo.png"
OUT_DOCX = OUT_DIR / "SellTech_x_BALLX_Addendum_01_Zero_Markup_AI_Cost_FINAL.docx"
OUT_PDF = OUT_DIR / "SellTech_x_BALLX_Addendum_01_Zero_Markup_AI_Cost_FINAL.pdf"

FONT_UI = "Segoe UI"
FONT_MONO = "Consolas"

C_DARK = RGBColor(0x15, 0x12, 0x25)
C_INK = RGBColor(0x22, 0x20, 0x30)
C_MUTED = RGBColor(0x64, 0x62, 0x75)
C_INDIGO = RGBColor(0x68, 0x45, 0xE3)
C_GOLD = RGBColor(0xF5, 0xB7, 0x00)

PLACEHOLDER_RE = re.compile(r"(\[[^\]]+\])")


# ---------------------------------------------------------------------------
# Shared Structured Content (Single Source for DOCX + PDF)
# ---------------------------------------------------------------------------
SUMMARY_ROWS = [
    ["Principal Agreement", "Strategic Technology & Commercial Partnership Agreement executed on December 17, 2026"],
    ["Covered Workspace", "internal_ballx — Assistente BALLX on teste.ballx.store (staging) and ballx.store (production)"],
    ["Staging Validation Tests", "Test accounts/subscriptions on teste.ballx.store are non-commercial (no 35%/65% split; 0% markup on actual AI/Meta usage — Sec. 1.5)"],
    ["Platform Subscription Fee", "BRL 0.00 / month (waived for BALLX's internal testing & store assistant workspace)"],
    ["AI Cost Model", "100% actual upstream AI API token cost — 0% markup, 0% surcharge, 0% profit margin"],
    ["Reference Cost Benchmark", "~BRL 0.002 to BRL 0.006 per reply (published Gemini API rates; billed on actual tokens)"],
    ["AI API Key Management", "Centrally managed by Sell Tech; BALLX reimburses exact actual metered Gemini API utilization"],
    ["Reconciliation & Rollover", "Monthly per Article 5 (statement by 5th, payout by 10th); auto-rollover if under USD 5.00"],
    ["Commercial Merchants", "Unchanged — 35% Sell Tech / 65% BALLX on all merchant plans & AI packs (Article 4 & Schedule A)"],
]

PARTIES_ROWS = [
    [
        "PARTY A\n(Technology Partner /\nLicensor)",
        "Sell Tech IND. Productions\n"
        "Principal Place of Business: Mansarovar, Jaipur, Rajasthan 302020, India\n"
        "Registration / UDYAM No.: UDYAM-RJ-17-0408200\n"
        "Represented by: Pratham Soni, Founder & CEO\n"
        "Email: info@selltechindproductions.in  |  Phone / WhatsApp: +91 8107734889\n"
        "Website: https://selltechindproductions.in/",
    ],
    [
        "PARTY B\n(Distribution & Market\nPartner — Brazil)",
        "64.230.868 THIAGO HENRIQUE TAVARES DA SILVEIRA, operating commercially under the brand BALLX (https://ballx.store/)\n"
        "CNPJ: 64.230.868/0001-60\n"
        "Registered Address: Rua Padre Vieira, 121, Fundos 2, Bosque, Campinas/SP, CEP 13026-026, Brazil\n"
        "Represented by: Thiago Henrique Tavares da Silveira, Founder (CPF 332.698.258-54; RG 26.160.647-5)\n"
        "Email: fundador@ballx.store  |  Phone / WhatsApp: +55 81 8968-9027",
    ],
]

RECITALS = [
    (
        "WHEREAS,",
        'the Parties executed the Strategic Technology & Commercial Partnership Agreement dated December 17, 2026 (the "Principal Agreement") governing the commercialization of WatBot ("Pro BALLX" / "WhatsApp Pro") in Brazil;',
    ),
    (
        "WHEREAS,",
        'Section 2.4(a) of the Principal Agreement provides for Phase 1 — BALLX Store Internal Test, under which WatBot powers BALLX\'s own internal store assistant ("Assistente BALLX") on teste.ballx.store (staging) and ballx.store (production) prior to and alongside commercial merchant rollout;',
    ),
    (
        "WHEREAS,",
        "the Parties expressly agree that for Assistente BALLX, BALLX is acting as a strategic validation, field-testing, and launch partner rather than a retail SaaS customer, and therefore Sell Tech shall pass through solely the exact actual upstream AI API cost with zero markup or margin; and",
    ),
    (
        "NOW, THEREFORE,",
        "pursuant to Article 15 of the Principal Agreement (written amendments), the Parties mutually agree to execute this Addendum No. 1 as follows:",
    ),
]

SECTIONS = [
    {
        "num": "SECTION 1",
        "title": "SCOPE & COVERED INTERNAL WORKSPACE (internal_ballx)",
        "intro": None,
        "clauses": [
            (
                "1.1",
                "Covered Deployment:",
                'This Addendum applies solely to BALLX\'s own internal WatBot workspace (identified internally as "internal_ballx") powering Assistente BALLX on BALLX\'s staging environment (https://teste.ballx.store/) and live marketplace storefront (https://ballx.store/).',
            ),
            (
                "1.2",
                "Included Capabilities:",
                "The covered internal deployment includes: (a) the floating Assistente BALLX web chat widget; (b) the WordPress Admin FAQ and knowledge-base training panel; (c) phone-verified, read-only BALLX Store lookup endpoints (orders, raffles, partners, and store contact details); (d) BALLX's own internal WhatsApp Business number if connected for store support or lead capture; and (e) associated lead capture into WatBot.",
            ),
            (
                "1.3",
                "Waived Platform Subscription Fee:",
                "Sell Tech waives the monthly WatBot SaaS subscription fee (BRL 0.00 / month) for the internal_ballx workspace for so long as the Principal Agreement remains in force. For clarity, the internal_ballx workspace does not qualify as a paid Active Merchant under Section 1.1 or toward the annual exclusivity threshold under Section 2.3(b) of the Principal Agreement.",
            ),
            (
                "1.4",
                "No Commercial Resale of Internal Workspace:",
                "The zero-markup internal_ballx workspace is restricted strictly to BALLX's own store operations, customer support, partner discovery, and product validation. It shall not be used as a free substitute workspace for independent third-party merchants or commercial clients.",
            ),
            (
                "1.5",
                "Staging Subscription & Flow Validation Tests (teste.ballx.store):",
                "Any test user account or test subscription created on teste.ballx.store solely to validate the end-to-end checkout, payment, and WhatsApp activation flow is strictly non-commercial. Such staging transactions do not qualify as Active Merchants under Section 1.1 of the Principal Agreement, do not constitute Gross Collected Revenue under Section 1.2, and generate no 35% / 65% revenue share or pass-through payout — regardless of whether a test payment is processed to validate the flow. Any third-party AI token or Meta WhatsApp messaging costs actually consumed during such staging tests remain covered strictly at 0% markup cost pass-through under Section 2, while Sell Tech bears its own baseline/internal service costs.",
            ),
        ],
    },
    {
        "num": "SECTION 2",
        "title": "ZERO-MARKUP ACTUAL AI COST PASS-THROUGH (0% MARGIN)",
        "intro": None,
        "clauses": [
            (
                "2.1",
                "Actual Upstream Cost Only (Zero Markup):",
                "For all AI-generated replies processed inside the internal_ballx workspace, BALLX shall reimburse Sell Tech strictly one hundred percent (100%) of the actual upstream AI API token cost incurred by Sell Tech — with zero percent (0%) markup, surcharge, handling fee, or profit margin added by Sell Tech.",
            ),
            (
                "2.2",
                "Reference Cost Benchmark & Calculation Formula:",
                "As a technical reference, based on published Google Gemini API pricing for Gemini 2.5 Flash-Lite (approximately USD 0.20 per 1,000,000 blended input/output tokens as of the Effective Date), average cost per reply typically falls between BRL 0.002 and BRL 0.006 depending on conversation history length, FAQ context retrieved, and reply length. Actual reimbursement shall never be charged as a flat fee above cost; it shall always be calculated strictly as:  (Actual Metered Input & Output Tokens × Published Upstream Provider Rate per Token).",
            ),
            (
                "2.3",
                "Provider Pricing & Model Changes:",
                "If an upstream AI provider changes its published token pricing, or if both Parties mutually agree in writing to switch internal_ballx to a different AI model or provider (for example, a higher-tier Gemini model), the updated published rate shall pass through at exact actual cost (0% markup) following written notice by email or WhatsApp.",
            ),
            (
                "2.4",
                "Meta WhatsApp Messaging Fees:",
                "Consistent with Section 4.5 of the Principal Agreement, any direct Meta WhatsApp Business Cloud API messaging fees incurred by BALLX's own internal WhatsApp number (such as paid Marketing or Utility templates outside Meta's free 24-hour customer-service window) shall be paid directly by BALLX to Meta, or reimbursed at exact 0% pass-through if ever billed through Sell Tech.",
            ),
        ],
    },
    {
        "num": "SECTION 3",
        "title": "REAL-TIME METERING, TRANSPARENCY & SPEND CONTROLS",
        "intro": None,
        "clauses": [
            (
                "3.1",
                "Monthly Usage Breakdown:",
                "Every monthly statement covering internal_ballx shall include an itemized usage report displaying: (a) the billing period; (b) total AI replies generated; (c) total metered input and output tokens; (d) AI model(s) used; (e) applicable published upstream rate per million tokens; and (f) exact total pass-through cost in USD. Upon reasonable written request, Sell Tech shall provide supporting upstream billing dashboard excerpts or CSV exports for verification.",
            ),
            (
                "3.2",
                "Optional Monthly Spend Alert & Soft Cap:",
                "BALLX may designate a monthly AI spend alert or soft cap for internal_ballx via written notice (by email or WhatsApp). Automated notifications shall trigger at 80% and 100% of the designated threshold so BALLX can approve additional usage or temporarily pause non-essential AI replies. Standard anti-spam rate limiting shall remain active on the public web chat widget to prevent bot abuse from inflating token usage.",
            ),
            (
                "3.3",
                "Central API Provisioning & Metered Reimbursement:",
                "Sell Tech shall centrally provision, secure, and manage the Google Gemini API integration powering the internal_ballx workspace. BALLX shall reimburse Sell Tech strictly for the actual metered Gemini API consumption generated by internal_ballx in accordance with Sections 2 and 4.",
            ),
        ],
    },
    {
        "num": "SECTION 4",
        "title": "RECONCILIATION, ROLLOVER THRESHOLD & SETTLEMENT",
        "intro": None,
        "clauses": [
            (
                "4.1",
                "Aligned Monthly Settlement Cycle:",
                "Reconciliation and reimbursement of internal_ballx AI costs shall follow the exact same schedule and payment rails established in Article 5 of the Principal Agreement: statement finalized by the fifth (5th) calendar day of the following month, and settlement completed on or before the tenth (10th) calendar day via USDT (Polygon, TRC-20, or ERC-20, as designated in Schedule C) or Wise Business / SWIFT bank transfer. Where any currency conversion between USD and BRL is required, the Parties shall use the Central Bank of Brazil PTAX closing sell rate on the last business day of the applicable billing month (or the agreed Wise mid-market rate).",
            ),
            (
                "4.2",
                "Small-Balance Auto-Rollover (< USD 5.00):",
                "To avoid unnecessary blockchain network or bank transfer fees during low-volume testing, whenever the cumulative verified internal_ballx AI cost owed is less than USD 5.00, the balance shall automatically roll over to the next billing month without penalty until it reaches at least USD 5.00 (or until the end of each calendar quarter, or termination of the Principal Agreement, whichever occurs first).",
            ),
            (
                "4.3",
                "Separate Invoice Line Item:",
                "Once commercial merchant payouts commence under the Principal Agreement, Sell Tech shall list the verified internal_ballx actual AI cost pass-through as a separate, clearly labeled line item on its monthly USD export invoice (distinct from the 35% commercial revenue share).",
            ),
        ],
    },
    {
        "num": "SECTION 5",
        "title": "BOUNDARY WITH COMMERCIAL MERCHANTS (UNCHANGED 35% / 65% TERMS)",
        "intro": None,
        "clauses": [
            (
                "5.1",
                "Internal Workspace Only:",
                "The Parties expressly confirm that this zero-markup cost pass-through arrangement applies exclusively to BALLX's own internal_ballx workspace operating Assistente BALLX on ballx.store and teste.ballx.store, and to strictly non-commercial staging validation tests on teste.ballx.store as defined in Section 1.5.",
            ),
            (
                "5.2",
                "Commercial Subscriptions & AI Add-On Packs Unchanged:",
                "All third-party merchants, Dokan vendors, physical-store partners, affiliates, and external clients onboarded through BALLX remain strictly governed by Article 4 and Schedule A of the Principal Agreement — including subscription pricing tiers (Founder's Plan, Post-Traction Standard, and Token Discount Floor), metered AI Add-On Packs, the BALLX Holder Welcome Pack (BRL 24.15 fixed commission), and the 35% Sell Tech / 65% BALLX gross revenue share.",
            ),
        ],
    },
    {
        "num": "SECTION 6",
        "title": "BRAND ATTRIBUTION ON ASSISTENTE BALLX",
        "intro": None,
        "clauses": [
            (
                "6.1",
                "Technology Credit & Showcase:",
                'Reinforcing Section 2.6 (Reciprocal Brand Visibility) of the Principal Agreement, the Parties agree that the Assistente BALLX chat widget header may display a clean, non-intrusive "Powered by Sell Tech" credit and/or Sell Tech logo (linking to https://selltechindproductions.in/) styled harmoniously with BALLX\'s visual identity. BALLX may also display matching technology partner credit in its website footer.',
            ),
        ],
    },
    {
        "num": "SECTION 7",
        "title": "RATIFICATION, GOVERNING LAW & ELECTRONIC EXECUTION",
        "intro": None,
        "clauses": [
            (
                "7.1",
                "Entire Other Agreement Remains in Full Force:",
                "This Addendum No. 1 forms an integral part of the Principal Agreement dated December 17, 2026. All other articles and schedules of the Principal Agreement — including Exclusivity (Section 2.3), Confidentiality & Reference Code Protection (Article 8), Intellectual Property & Data Ownership (Article 6), LGPD Compliance & Security (Article 7), Continuity, Exit & Escrow Protections (Articles 9–11), and Limitation of Liability (Article 13) — remain unchanged and in full force and effect.",
            ),
            (
                "7.2",
                "Order of Precedence:",
                "Solely with respect to the pricing, metering, and cost reimbursement of the internal_ballx Assistente BALLX workspace, this Addendum No. 1 supersedes any inconsistent prior message or pricing discussion.",
            ),
            (
                "7.3",
                "Governing Law, Language & Electronic Signature:",
                "Consistent with Articles 14 and 15 of the Principal Agreement, this Addendum is governed by the laws of Brazil, executed in English (which controls in case of conflict with any convenience translation), and signed electronically via ZapSign (or another mutually agreed platform), valid under India's Information Technology Act, 2000 and Brazil's Law No. 14.063/2020.",
            ),
        ],
    },
]

COST_TABLE_ROWS = [
    ["Short FAQ / greeting reply", "~400 – 800 tokens", "~USD 0.0001 – 0.0002", "~BRL 0.0005 – 0.001"],
    ["Standard store / order lookup", "~1,500 – 3,000 tokens", "~USD 0.0003 – 0.0006", "~BRL 0.002 – 0.004"],
    ["Complex multi-turn / RAG reply", "~4,000 – 5,000 tokens", "~USD 0.0008 – 0.0010", "~BRL 0.005 – 0.006"],
    ["1,000 average replies (illustrative)", "~2.0M tokens total", "~USD 0.40", "~BRL 2.30 – 2.50"],
    ["10,000 average replies (illustrative)", "~20.0M tokens total", "~USD 4.00", "~BRL 23.00 – 25.00"],
]


# ---------------------------------------------------------------------------
# DOCX XML & Formatting Helpers (Mirrored from build_contract.py)
# ---------------------------------------------------------------------------
def set_cell_shading(cell, hex_color: str):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=90, bottom=90, left=120, right=120):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for m, val in [("top", top), ("bottom", bottom), ("left", left), ("right", right)]:
        node = OxmlElement(f"w:{m}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def set_table_borders(table, border_hex="D8D6E6"):
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="6" w:space="0" w:color="{border_hex}"/>'
        f'<w:bottom w:val="single" w:sz="6" w:space="0" w:color="{border_hex}"/>'
        f'<w:left w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'<w:right w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'<w:insideH w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'<w:insideV w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f"</w:tblBorders>"
    )
    tblPr.append(borders)


def set_row_cant_split(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:cantSplit"))


def set_row_header(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:tblHeader"))


def add_bottom_border(paragraph, color_hex="6845E3", size="8"):
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'<w:bottom w:val="single" w:sz="{size}" w:space="3" w:color="{color_hex}"/>'
        f"</w:pBdr>"
    )
    pPr.append(pBdr)


def add_top_border(paragraph, color_hex="D8D6E6", size="4"):
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="{size}" w:space="3" w:color="{color_hex}"/>'
        f"</w:pBdr>"
    )
    pPr.append(pBdr)


def append_field(paragraph, field_name: str, font_size: float = 8.0, color: RGBColor = C_MUTED):
    run = paragraph.add_run()
    run.font.name = FONT_UI
    run.font.size = Pt(font_size)
    run.font.color.rgb = color
    fldChar1 = parse_xml(r'<w:fldChar %s w:fldCharType="begin"/>' % nsdecls("w"))
    instrText = parse_xml(r'<w:instrText %s xml:space="preserve"> %s </w:instrText>' % (nsdecls("w"), field_name))
    fldChar2 = parse_xml(r'<w:fldChar %s w:fldCharType="separate"/>' % nsdecls("w"))
    fldChar3 = parse_xml(r'<w:fldChar %s w:fldCharType="end"/>' % nsdecls("w"))
    run._r.append(fldChar1)
    run._r.append(instrText)
    run._r.append(fldChar2)
    run._r.append(fldChar3)


def emit_text_with_placeholders(
    p,
    text: str,
    font_size: float = 9.5,
    bold: bool = False,
    color: RGBColor = C_INK,
    font_name: str = FONT_UI,
):
    parts = PLACEHOLDER_RE.split(text)
    for part in parts:
        if not part:
            continue
        r = p.add_run(part)
        r.font.name = font_name
        r.font.size = Pt(font_size)
        if part.startswith("[") and part.endswith("]"):
            r.bold = True
            r.font.color.rgb = C_DARK
            r.font.highlight_color = WD_COLOR_INDEX.YELLOW
        else:
            r.bold = bold
            r.font.color.rgb = color


def add_body_p(doc: Document, text: str, space_after: float = 4.0, font_size: float = 9.5, keep_with_next: bool = False):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.16
    p.paragraph_format.keep_with_next = keep_with_next
    emit_text_with_placeholders(p, text, font_size=font_size, bold=False, color=C_INK)
    return p


def add_recital_p(doc: Document, lead: str, text: str):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.22)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(3.5)
    p.paragraph_format.line_spacing = 1.15
    mr = p.add_run(f"{lead} ")
    mr.font.name = FONT_UI
    mr.font.size = Pt(9.4)
    mr.bold = True
    mr.font.color.rgb = C_INDIGO
    emit_text_with_placeholders(p, text, font_size=9.4, bold=False, color=C_INK)
    return p


def add_clause_bullet(doc: Document, marker: str, lead: str, text: str):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.32)
    p.paragraph_format.first_line_indent = Inches(-0.32)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(3.8)
    p.paragraph_format.line_spacing = 1.15
    mr = p.add_run(f"{marker}\t")
    mr.font.name = FONT_UI
    mr.font.size = Pt(9.4)
    mr.bold = True
    mr.font.color.rgb = C_INDIGO
    if lead:
        emit_text_with_placeholders(p, lead + " ", font_size=9.4, bold=True, color=C_DARK)
    emit_text_with_placeholders(p, text, font_size=9.4, bold=False, color=C_INK)
    return p


def add_article_heading(doc: Document, num: str, title: str, keep_with_next: bool = True, space_before: float = 11.0):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(space_before)
    p.paragraph_format.space_after = Pt(4.5)
    p.paragraph_format.keep_with_next = keep_with_next
    r_num = p.add_run(f"{num}  ")
    r_num.font.name = FONT_MONO
    r_num.font.size = Pt(10.2)
    r_num.bold = True
    r_num.font.color.rgb = C_INDIGO
    r_t = p.add_run(title)
    r_t.font.name = FONT_UI
    r_t.font.size = Pt(11.0)
    r_t.bold = True
    r_t.font.color.rgb = C_DARK
    add_bottom_border(p, color_hex="6845E3", size="8")
    return p


def add_sub_heading(doc: Document, title: str):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(6.5)
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(title)
    r.font.name = FONT_UI
    r.font.size = Pt(9.6)
    r.bold = True
    r.font.color.rgb = C_DARK
    return p


def add_callout_box(doc: Document, title: str, body: str, fill_hex="F0EDFE", border_hex="C8C0F5"):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(tbl, border_hex=border_hex)
    cell = tbl.cell(0, 0)
    cell.width = Inches(6.57)
    set_cell_shading(cell, fill_hex)
    set_cell_margins(cell, top=95, bottom=95, left=140, right=140)
    set_row_cant_split(tbl.rows[0])
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(1.5)
    p.paragraph_format.line_spacing = 1.15
    rt = p.add_run(title + "\n")
    rt.font.name = FONT_MONO
    rt.font.size = Pt(8.6)
    rt.bold = True
    rt.font.color.rgb = C_INDIGO
    emit_text_with_placeholders(p, body, font_size=8.9, bold=False, color=C_DARK)
    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(0)
    sp.paragraph_format.space_after = Pt(3)


def add_styled_table(
    doc: Document,
    headers: list[str],
    rows: list[list[str]],
    col_widths_in: list[float],
    font_size: float = 8.9,
):
    tbl = doc.add_table(rows=len(rows) + 1, cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(tbl, border_hex="D8D6E6")

    hdr_row = tbl.rows[0]
    set_row_header(hdr_row)
    set_row_cant_split(hdr_row)
    for ci, h in enumerate(headers):
        cell = hdr_row.cells[ci]
        cell.width = Inches(col_widths_in[ci])
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(cell, "151225")
        set_cell_margins(cell, top=75, bottom=75, left=105, right=105)
        p = cell.paragraphs[0]
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(h)
        r.font.name = FONT_UI
        r.font.size = Pt(font_size)
        r.bold = True
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    for ri, row_vals in enumerate(rows):
        row = tbl.rows[ri + 1]
        set_row_cant_split(row)
        bg = "FFFFFF" if ri % 2 == 0 else "F4F6F6"
        for ci, val in enumerate(row_vals):
            cell = row.cells[ci]
            cell.width = Inches(col_widths_in[ci])
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            set_cell_shading(cell, bg)
            set_cell_margins(cell, top=65, bottom=65, left=105, right=105)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.13
            emit_text_with_placeholders(
                p,
                val,
                font_size=font_size,
                bold=(ci == 0),
                color=C_DARK if ci == 0 else C_INK,
            )

    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(0)
    sp.paragraph_format.space_after = Pt(3)
    return tbl


# ---------------------------------------------------------------------------
# DOCX Builder
# ---------------------------------------------------------------------------
def build_docx():
    doc = Document()

    sec = doc.sections[0]
    sec.page_width = Mm(210)
    sec.page_height = Mm(297)
    sec.top_margin = Inches(0.68)
    sec.bottom_margin = Inches(0.65)
    sec.left_margin = Inches(0.75)
    sec.right_margin = Inches(0.75)
    sec.different_first_page_header_footer = True

    hdr = sec.header
    hp = hdr.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hr = hp.add_run("ADDENDUM NO. 1   |   SELL TECH IND. PRODUCTIONS  ×  BALLX (ASSISTENTE BALLX)")
    hr.font.name = FONT_MONO
    hr.font.size = Pt(7.5)
    hr.font.color.rgb = C_MUTED
    add_bottom_border(hp, color_hex="D8D6E6", size="4")

    for ftr in (sec.first_page_footer, sec.footer):
        fp = ftr.paragraphs[0]
        fp.alignment = WD_ALIGN_PARAGRAPH.LEFT
        add_top_border(fp, color_hex="D8D6E6", size="4")
        r1 = fp.add_run("CONFIDENTIAL — FINAL EXECUTION ADDENDUM (DECEMBER 21, 2026)          Page ")
        r1.font.name = FONT_UI
        r1.font.size = Pt(8.0)
        r1.font.color.rgb = C_MUTED
        append_field(fp, "PAGE", 8.0, C_MUTED)
        r2 = fp.add_run(" of ")
        r2.font.name = FONT_UI
        r2.font.size = Pt(8.0)
        r2.font.color.rgb = C_MUTED
        append_field(fp, "NUMPAGES", 8.0, C_MUTED)

    # Banner
    banner = doc.add_table(rows=1, cols=2)
    banner.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(banner, border_hex="151225")
    set_row_cant_split(banner.rows[0])
    c_left, c_right = banner.rows[0].cells[0], banner.rows[0].cells[1]
    c_left.width = Inches(5.55)
    c_right.width = Inches(1.22)
    set_cell_shading(c_left, "151225")
    set_cell_shading(c_right, "FFFFFF")
    set_cell_margins(c_left, top=130, bottom=130, left=160, right=120)
    set_cell_margins(c_right, top=85, bottom=85, left=85, right=85)
    c_left.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    c_right.vertical_alignment = WD_ALIGN_VERTICAL.CENTER

    bp1 = c_left.paragraphs[0]
    bp1.paragraph_format.space_before = Pt(0)
    bp1.paragraph_format.space_after = Pt(3)
    rk = bp1.add_run("FINAL EXECUTION ADDENDUM  •  DECEMBER 21, 2026")
    rk.font.name = FONT_MONO
    rk.font.size = Pt(8.0)
    rk.bold = True
    rk.font.color.rgb = C_GOLD

    bp2 = c_left.add_paragraph()
    bp2.paragraph_format.space_before = Pt(0)
    bp2.paragraph_format.space_after = Pt(3)
    rt = bp2.add_run("ADDENDUM NO. 1 — ASSISTENTE BALLX & ZERO-MARKUP AI COST PASS-THROUGH")
    rt.font.name = FONT_UI
    rt.font.size = Pt(13.0)
    rt.bold = True
    rt.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    bp3 = c_left.add_paragraph()
    bp3.paragraph_format.space_before = Pt(0)
    bp3.paragraph_format.space_after = Pt(0)
    rs = bp3.add_run("Internal Deployment & Actual AI Cost Reimbursement — Sell Tech IND. Productions × BALLX")
    rs.font.name = FONT_UI
    rs.font.size = Pt(9.2)
    rs.font.color.rgb = RGBColor(0xC8, 0xC0, 0xF5)

    rp = c_right.paragraphs[0]
    rp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    rp.paragraph_format.space_after = Pt(0)
    if LOGO_PATH.exists():
        rp.add_run().add_picture(str(LOGO_PATH), width=Inches(0.86))

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(3)

    add_body_p(
        doc,
        'This Addendum No. 1 ("Addendum") is entered into and made effective as of December 21, 2026 ("Addendum Effective Date"), '
        'as an integral written amendment to the Strategic Technology & Commercial Partnership Agreement dated December 17, 2026 '
        '("Principal Agreement"), by and between:',
        space_after=4.0,
        font_size=9.3,
    )

    add_sub_heading(doc, "AT-A-GLANCE COMMERCIAL SUMMARY")
    add_styled_table(
        doc,
        ["Term", "Agreed Provision"],
        SUMMARY_ROWS,
        [2.05, 4.72],
        font_size=8.6,
    )

    add_styled_table(
        doc,
        ["Party Role", "Contracting Entity & Identification Details"],
        PARTIES_ROWS,
        [1.70, 5.07],
        font_size=8.6,
    )

    add_sub_heading(doc, "RECITALS (BACKGROUND)")
    for lead, body in RECITALS:
        add_recital_p(doc, lead, body)

    # Numbered Sections
    for s in SECTIONS:
        add_article_heading(doc, s["num"], s["title"])
        for marker, lead, text in s["clauses"]:
            add_clause_bullet(doc, marker, lead, text)
        if s["num"] == "SECTION 2":
            add_sub_heading(doc, "Illustrative Reference Cost Table (Gemini 2.5 Flash-Lite — Published Rates, 0% Markup)")
            add_styled_table(
                doc,
                ["Interaction Type", "Est. Total Tokens", "Est. Actual Cost (USD)", "Est. Actual Cost (BRL)*"],
                COST_TABLE_ROWS,
                [2.25, 1.45, 1.50, 1.57],
                font_size=8.4,
            )
            add_body_p(
                doc,
                "*Illustrative BRL equivalents shown at ~BRL 5.80–6.20/USD for reference only. Actual monthly billing uses real metered "
                "token counts × published upstream Gemini API rates, reconciled per Section 4.",
                space_after=3.5,
                font_size=8.0,
            )

    # Execution Block (kept together)
    add_article_heading(doc, "EXECUTION", "IN WITNESS WHEREOF", keep_with_next=True, space_before=12.0)
    add_body_p(
        doc,
        "The Parties have caused this Addendum No. 1 to be duly executed by their respective authorized representatives "
        "on the dates indicated below (via ZapSign electronic signature).",
        space_after=5.0,
        font_size=9.2,
        keep_with_next=True,
    )

    sig = doc.add_table(rows=2, cols=2)
    sig.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(sig, border_hex="D8D6E6")
    set_row_header(sig.rows[0])
    set_row_cant_split(sig.rows[0])
    set_row_cant_split(sig.rows[1])

    sig_headers = [
        "FOR SELL TECH IND. PRODUCTIONS (PARTY A)",
        "FOR BALLX (PARTY B)",
    ]
    for ci, sh in enumerate(sig_headers):
        cell = sig.rows[0].cells[ci]
        cell.width = Inches(3.385)
        set_cell_shading(cell, "151225")
        set_cell_margins(cell, top=80, bottom=80, left=120, right=120)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(sh)
        r.font.name = FONT_UI
        r.font.size = Pt(8.8)
        r.bold = True
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    sig_bodies = [
        "Signature: _________________________________\n\n"
        "Name: Pratham Soni\n"
        "Title: Founder & CEO, Sell Tech IND. Productions\n"
        "Registration: UDYAM-RJ-17-0408200\n"
        "Location: Jaipur, Rajasthan, India\n"
        "Date: December 21, 2026",
        "Signature: _________________________________\n\n"
        "Name: Thiago Henrique Tavares da Silveira\n"
        "Title: Founder, BALLX (64.230.868 THIAGO HENRIQUE TAVARES DA SILVEIRA)\n"
        "CNPJ: 64.230.868/0001-60  |  CPF: 332.698.258-54\n"
        "Location: Campinas/SP, Brazil\n"
        "Date: December 21, 2026",
    ]
    for ci, sb in enumerate(sig_bodies):
        cell = sig.rows[1].cells[ci]
        cell.width = Inches(3.385)
        set_cell_shading(cell, "FFFFFF")
        set_cell_margins(cell, top=115, bottom=115, left=120, right=120)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.24
        emit_text_with_placeholders(p, sb, font_size=8.9, bold=False, color=C_DARK)

    doc.save(str(OUT_DOCX))
    print(f"Saved DOCX -> {OUT_DOCX}")


# ---------------------------------------------------------------------------
# PDF Generator (Clean Print-Ready A4 via Playwright Chromium)
# ---------------------------------------------------------------------------
def fmt_html(text: str) -> str:
    esc = html_lib.escape(text).replace("\n", "<br/>")
    return PLACEHOLDER_RE.sub(r'<span class="ph">\1</span>', esc)


def render_table_html(headers: list[str], rows: list[list[str]], widths_pct: list[int] | None = None, compact: bool = False) -> str:
    ths = []
    for i, h in enumerate(headers):
        w = f' style="width:{widths_pct[i]}%"' if widths_pct else ""
        ths.append(f"<th{w}>{html_lib.escape(h)}</th>")
    trs = []
    for ri, row in enumerate(rows):
        cls = "alt" if ri % 2 == 1 else ""
        tds = []
        for ci, val in enumerate(row):
            td_cls = ' class="col0"' if ci == 0 else ""
            tds.append(f"<td{td_cls}>{fmt_html(val)}</td>")
        trs.append(f'<tr class="{cls}">{"".join(tds)}</tr>')
    tcls = ' class="compact"' if compact else ""
    return f'<table{tcls}><thead><tr>{"".join(ths)}</tr></thead><tbody>{"".join(trs)}</tbody></table>'


def build_pdf_html() -> str:
    logo_uri = ""
    if LOGO_PATH.exists():
        b64 = base64.b64encode(LOGO_PATH.read_bytes()).decode("ascii")
        logo_uri = f"data:image/png;base64,{b64}"

    recitals_html = "".join(
        f'<p class="recital"><span class="lead-indigo">{html_lib.escape(lead)}</span> {fmt_html(body)}</p>'
        for lead, body in RECITALS
    )

    def cl(num: str, lead: str, text: str) -> str:
        return (
            f'<div class="clause"><span class="cnum">{html_lib.escape(num)}</span>'
            f'<div class="cbody"><span class="lead-dark">{html_lib.escape(lead)}</span> {fmt_html(text)}</div></div>'
        )

    sections_html_parts = []
    for s in SECTIONS:
        part = [f'<h2 class="article"><span>{html_lib.escape(s["num"])}</span>{html_lib.escape(s["title"])}</h2>']
        for m, l, t in s["clauses"]:
            part.append(cl(m, l, t))
        if s["num"] == "SECTION 2":
            part.append('<h3 class="sub">Illustrative Reference Cost Table (Gemini 2.5 Flash-Lite &mdash; Published Rates, 0% Markup)</h3>')
            part.append(
                render_table_html(
                    ["Interaction Type", "Est. Total Tokens", "Est. Actual Cost (USD)", "Est. Actual Cost (BRL)*"],
                    COST_TABLE_ROWS,
                    [34, 21, 22, 23],
                    compact=True,
                )
            )
            part.append(
                '<p class="footnote">*Illustrative BRL equivalents shown at ~BRL 5.80&ndash;6.20/USD for reference only. '
                'Actual monthly billing uses real metered token counts &times; published upstream Gemini API rates, reconciled per Section 4.</p>'
            )
        sections_html_parts.append("".join(part))

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<style>
  @page {{
    size: A4;
    margin: 18mm 16mm 18mm 16mm;
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    font-family: 'Segoe UI', -apple-system, sans-serif;
    font-size: 9.2pt;
    line-height: 1.43;
    color: #222030;
    -webkit-font-smoothing: antialiased;
  }}
  .banner {{
    display: flex;
    align-items: stretch;
    border: 1.5px solid #151225;
    border-radius: 6px;
    overflow: hidden;
    margin-bottom: 10px;
  }}
  .banner-left {{
    flex: 1;
    background: #151225;
    color: #fff;
    padding: 13px 16px;
  }}
  .banner-kicker {{
    font-family: 'Consolas', monospace;
    font-size: 7.7pt;
    font-weight: 700;
    color: #F5B700;
    letter-spacing: 0.05em;
    margin-bottom: 4px;
  }}
  .banner-title {{
    font-size: 12.6pt;
    font-weight: 800;
    line-height: 1.18;
    margin-bottom: 4px;
  }}
  .banner-sub {{
    font-size: 8.9pt;
    color: #C8C0F5;
  }}
  .banner-right {{
    width: 96px;
    background: #FFFFFF;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 9px;
  }}
  .banner-right img {{
    width: 72px;
    height: 72px;
    object-fit: contain;
  }}
  .callout {{
    background: #F0EDFE;
    border: 1px solid #C8C0F5;
    border-radius: 5px;
    padding: 8px 12px;
    margin-bottom: 9px;
    font-size: 8.5pt;
    line-height: 1.38;
    color: #151225;
  }}
  .callout-title {{
    font-family: 'Consolas', monospace;
    font-size: 8.1pt;
    font-weight: 700;
    color: #6845E3;
    margin-bottom: 2px;
  }}
  .ph {{
    background: #FEF08A;
    color: #151225;
    font-weight: 700;
    padding: 0 3px;
    border-radius: 2px;
  }}
  .p {{
    margin-bottom: 5px;
  }}
  .footnote {{
    font-size: 7.7pt;
    color: #646275;
    margin: -4px 0 6px;
    line-height: 1.35;
  }}
  .recital {{
    margin: 0 0 4.5px 14px;
    font-size: 9pt;
  }}
  .lead-indigo {{
    color: #6845E3;
    font-weight: 700;
  }}
  .lead-dark {{
    color: #151225;
    font-weight: 700;
  }}
  h2.article {{
    font-size: 10.6pt;
    font-weight: 800;
    color: #151225;
    border-bottom: 1.5px solid #6845E3;
    padding-bottom: 2.5px;
    margin: 12px 0 5.5px;
    break-after: avoid;
    page-break-after: avoid;
  }}
  h2.article span {{
    font-family: 'Consolas', monospace;
    font-size: 9.7pt;
    color: #6845E3;
    margin-right: 7px;
  }}
  h3.sub {{
    font-size: 9.2pt;
    font-weight: 700;
    color: #151225;
    margin: 7px 0 3.5px;
    break-after: avoid;
    page-break-after: avoid;
  }}
  .clause {{
    display: flex;
    gap: 8px;
    margin: 0 0 4.8px 2px;
    break-inside: avoid;
    page-break-inside: avoid;
  }}
  .cnum {{
    font-weight: 700;
    color: #6845E3;
    min-width: 28px;
    flex-shrink: 0;
  }}
  .cbody {{
    flex: 1;
  }}
  table {{
    width: 100%;
    border-collapse: collapse;
    margin: 4px 0 8px;
    font-size: 8.4pt;
  }}
  table.compact td, table.compact th {{
    padding: 4.5px 8px;
    font-size: 8.1pt;
  }}
  th {{
    background: #151225;
    color: #FFFFFF;
    text-align: left;
    font-weight: 700;
    padding: 5.5px 8px;
    border: 1px solid #151225;
  }}
  td {{
    padding: 5px 8px;
    border: 1px solid #D8D6E6;
    vertical-align: top;
    line-height: 1.35;
  }}
  tr {{ break-inside: avoid; page-break-inside: avoid; }}
  tr.alt td {{ background: #F4F6F6; }}
  td.col0 {{ font-weight: 700; color: #151225; }}
  .exec-block {{
    break-inside: avoid;
    page-break-inside: avoid;
    margin-top: 10px;
  }}
  .sig-box {{
    padding: 10px 11px !important;
    line-height: 1.48 !important;
    font-size: 8.6pt !important;
  }}
</style>
</head>
<body>
  <div class="banner">
    <div class="banner-left">
      <div class="banner-kicker">FINAL EXECUTION ADDENDUM &bull; DECEMBER 21, 2026</div>
      <div class="banner-title">ADDENDUM NO. 1 &mdash; ASSISTENTE BALLX &amp; ZERO-MARKUP AI COST PASS-THROUGH</div>
      <div class="banner-sub">Internal Deployment &amp; Actual AI Cost Reimbursement &mdash; Sell Tech IND. Productions &times; BALLX</div>
    </div>
    <div class="banner-right">{f'<img src="{logo_uri}"/>' if logo_uri else ''}</div>
  </div>

  <p class="p">This Addendum No. 1 (&ldquo;Addendum&rdquo;) is entered into and made effective as of December 21, 2026 (&ldquo;Addendum Effective Date&rdquo;), as an integral written amendment to the Strategic Technology &amp; Commercial Partnership Agreement dated December 17, 2026 (&ldquo;Principal Agreement&rdquo;), by and between:</p>

  <h3 class="sub">AT-A-GLANCE COMMERCIAL SUMMARY</h3>
  {render_table_html(["Term", "Agreed Provision"], SUMMARY_ROWS, [30, 70], compact=True)}

  {render_table_html(["Party Role", "Contracting Entity & Identification Details"], PARTIES_ROWS, [25, 75], compact=True)}

  <h3 class="sub">RECITALS (BACKGROUND)</h3>
  {recitals_html}

  {"".join(sections_html_parts)}

  <div class="exec-block">
    <h2 class="article"><span>EXECUTION</span>IN WITNESS WHEREOF</h2>
    <p class="p">The Parties have caused this Addendum No. 1 to be duly executed by their respective authorized representatives on the dates indicated below (via ZapSign electronic signature).</p>
    <table>
      <thead>
        <tr>
          <th style="width:50%">FOR SELL TECH IND. PRODUCTIONS (PARTY A)</th>
          <th style="width:50%">FOR BALLX (PARTY B)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="sig-box">
            Signature: _________________________________<br/><br/>
            <strong>Name:</strong> Pratham Soni<br/>
            <strong>Title:</strong> Founder &amp; CEO, Sell Tech IND. Productions<br/>
            <strong>Registration:</strong> UDYAM-RJ-17-0408200<br/>
            <strong>Location:</strong> Jaipur, Rajasthan, India<br/>
            <strong>Date:</strong> December 21, 2026
          </td>
          <td class="sig-box">
            Signature: _________________________________<br/><br/>
            <strong>Name:</strong> Thiago Henrique Tavares da Silveira<br/>
            <strong>Title:</strong> Founder, BALLX (64.230.868 THIAGO HENRIQUE TAVARES DA SILVEIRA)<br/>
            <strong>CNPJ:</strong> 64.230.868/0001-60 &nbsp;|&nbsp; <strong>CPF:</strong> 332.698.258-54<br/>
            <strong>Location:</strong> Campinas/SP, Brazil<br/>
            <strong>Date:</strong> December 21, 2026
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</body>
</html>
"""


def find_browser_executable() -> str | None:
    candidates = [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    ]
    for c in candidates:
        if Path(c).exists():
            return c
    return None


def build_pdf():
    html_str = build_pdf_html()
    exe = find_browser_executable()
    launch_opts = {"headless": True}
    if exe:
        launch_opts["executable_path"] = exe

    header_tpl = (
        '<div style="width:100%;font-family:Consolas,monospace;font-size:7pt;color:#646275;'
        'padding:0 16mm;display:flex;justify-content:flex-end;border-bottom:1px solid #D8D6E6;padding-bottom:3px;">'
        'ADDENDUM NO. 1 &nbsp;|&nbsp; SELL TECH IND. PRODUCTIONS &times; BALLX (ASSISTENTE BALLX)'
        '</div>'
    )
    footer_tpl = (
        '<div style="width:100%;font-family:Segoe UI,sans-serif;font-size:7.5pt;color:#646275;'
        'padding:3px 16mm 0;display:flex;justify-content:space-between;border-top:1px solid #D8D6E6;">'
        '<span>CONFIDENTIAL &mdash; FINAL EXECUTION ADDENDUM (DECEMBER 21, 2026)</span>'
        '<span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>'
        '</div>'
    )

    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_opts)
        try:
            page = browser.new_page()
            page.set_content(html_str, wait_until="load")
            page.pdf(
                path=str(OUT_PDF),
                format="A4",
                print_background=True,
                display_header_footer=True,
                header_template=header_tpl,
                footer_template=footer_tpl,
                margin={"top": "18mm", "bottom": "18mm", "left": "16mm", "right": "16mm"},
            )
            page.close()
        finally:
            browser.close()
    print(f"Saved PDF  -> {OUT_PDF}")


if __name__ == "__main__":
    build_docx()
    build_pdf()
