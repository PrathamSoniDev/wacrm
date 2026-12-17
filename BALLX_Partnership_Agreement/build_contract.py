"""
Generate the Revised v2 Execution-Ready Strategic Technology & Commercial
Partnership Agreement between Sell Tech IND. Productions (India) and
BALLX (64.230.868 THIAGO HENRIQUE TAVARES DA SILVEIRA, Brazil).

Outputs:
  - BALLX_Partnership_Agreement/SellTech_x_BALLX_Partnership_Agreement_v2.docx
  - BALLX_Partnership_Agreement/SellTech_x_BALLX_Partnership_Agreement_v2.pdf

Usage:
    python BALLX_Partnership_Agreement/build_contract.py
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
OUT_DOCX = OUT_DIR / "SellTech_x_BALLX_Partnership_Agreement_FINAL.docx"
OUT_PDF = OUT_DIR / "SellTech_x_BALLX_Partnership_Agreement_FINAL.pdf"

FONT_UI = "Segoe UI"
FONT_MONO = "Consolas"

C_DARK = RGBColor(0x15, 0x12, 0x25)
C_INK = RGBColor(0x22, 0x20, 0x30)
C_MUTED = RGBColor(0x64, 0x62, 0x75)
C_INDIGO = RGBColor(0x68, 0x45, 0xE3)

PLACEHOLDER_RE = re.compile(r"(\[[^\]]+\])")


# ---------------------------------------------------------------------------
# Shared Structured Contract Content (Single Source for DOCX + PDF)
# ---------------------------------------------------------------------------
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
        'Sell Tech is the sole creator, developer, and intellectual property owner of the WatBot SaaS platform ("WatBot"), a multi-tenant WhatsApp Cloud API CRM, Shared Team Inbox, Sales Pipeline, Broadcast, Workflow Automation, and AI Customer Support platform;',
    ),
    (
        "WHEREAS,",
        "BALLX operates a digital marketplace, merchant network (including Dokan multi-vendor infrastructure on ballx.store), and Web3 utility ecosystem in the Federative Republic of Brazil;",
    ),
    (
        "WHEREAS,",
        'the Parties desire to establish a commercial partnership whereby BALLX markets, sells, bills, and provides Portuguese-language first-line customer support for WatBot (offered commercially inside BALLX as "Pro BALLX" / "WhatsApp Pro") to BALLX merchants and clients in Brazil, and Sell Tech provides, hosts, maintains, and continuously develops the WatBot platform and the WordPress integration bridge ("BALLX WatBot Connect"); and',
    ),
    (
        "NOW, THEREFORE,",
        "in consideration of the mutual covenants and promises set forth herein, the Parties agree as follows:",
    ),
]

ARTICLE_1_DEFS = [
    ("1.1  Active Merchant:", "Any commercial customer, Dokan vendor, or business onboarded through BALLX that maintains a paid, active (or within grace-period) WatBot subscription."),
    ("1.2  Gross Collected Revenue:", "Actual gross Brazilian Reais (BRL) amounts received and cleared by BALLX from Active Merchants for WatBot monthly subscriptions and AI Add-On Packs, net solely of verified payment processor refunds, cancellations, or chargebacks. For clarity, Brazilian corporate taxes, withholding taxes, marketing costs, and L1 support costs are borne exclusively by BALLX out of its 65% share and are not deducted prior to calculating Sell Tech's 35% share."),
    ("1.3  WatBot Platform:", "Sell Tech's proprietary multi-tenant SaaS application (hosted at https://watbot.selltechindproductions.in/ or designated white-label endpoints), including its backend APIs, AI engine, database architecture, dashboards, and updates."),
    ("1.4  Integration Plugin:", 'The WordPress/Dokan bridge plugin titled "BALLX WatBot Connect" developed and maintained cleanly under BALLX\'s plugin method specification to connect ballx.store with WatBot solely via authenticated REST APIs and HMAC-signed webhooks.'),
    ("1.5  AI Add-On Packs & Welcome Pack:", "Metered monthly bundles of additional AI-generated replies sold above a plan's base allowance, plus the one-time 2,000-reply Welcome Pack granted to eligible BALLX token holders."),
    ("1.6  Meta Pass-Through Fees:", "Direct per-conversation or template messaging charges billed by Meta Platforms, Inc. for WhatsApp Business Cloud API usage."),
    ("1.7  Continuity Trigger:", "Any verified event defined in Section 11.2 that entitles BALLX to use the backup package under a limited non-exclusive license."),
    ("1.8  Third-Party Outage:", "Any service interruption, API deprecation, rate limit, webhook delay, or account suspension caused by Meta/WhatsApp, Google Gemini or upstream AI providers, Supabase, Vercel, payment gateways, or BALLX's WordPress hosting infrastructure."),
]

SCHEDULE_A_ROWS = [
    ["Founder's Plan (First 30–50)", "R$ 149.00 / mo", "R$ 52.15", "R$ 96.85", "Locked-in for early merchants while active"],
    ["Post-Traction Standard Plan", "R$ 499 – R$ 599 / mo", "R$ 174.65 – 209.65", "R$ 324.35 – 389.35", "Full panel list price without token discount"],
    ["BALLX Token Discount Floor", "Min R$ 299.00 / mo", "Min R$ 104.65", "Min R$ 194.35", "Minimum permitted discounted plan price"],
    ["AI Pack — Starter (+1,000)", "R$ 39.00", "R$ 13.65", "R$ 25.35", "Max 40% token disc. -> R$ 23.40 (ST: R$ 8.19)"],
    ["AI Pack — Growth (+2,000)", "R$ 69.00", "R$ 24.15", "R$ 44.85", "Max 40% token disc. -> R$ 41.40 (ST: R$ 14.49)"],
    ["AI Pack — Scale (+3,000)", "R$ 99.00", "R$ 34.65", "R$ 64.35", "Max 40% token disc. -> R$ 59.40 (ST: R$ 20.79)"],
    ["AI Pack — Enterprise (+10,000)", "R$ 249.00", "R$ 87.15", "R$ 161.85", "Max 40% token disc. -> R$ 149.40 (ST: R$ 52.29)"],
    ["BALLX Holder Welcome Pack", "+2,000 replies (1×)", "R$ 24.15 (fixed)", "Funded by BALLX", "One-time benefit per BALLX token merchant"],
]

SCHEDULE_B_ROWS = [
    ["Plugin Name & Architecture", "BALLX WatBot Connect (v1.0.0 baseline), following BALLX's Ear & Mouth hooks, no direct DB writes, single-source settings, status retention, and X.Y.Z versioning."],
    ["BALLX → WatBot REST API", "POST /merchants, PATCH /status, PATCH /plan, POST /ai-credits, GET /usage, GET/PATCH /leads, GET/POST /conversations (Stage 2), POST /sso, POST /embedded-signup, GET /export."],
    ["WatBot → BALLX Webhooks", "HMAC-SHA256 signed events: merchant.whatsapp_connected, merchant.whatsapp_disconnected, usage.threshold_90, usage.exhausted, lead.created, service.incident."],
    ["WatBot → BALLX Read Routes", "Phone-verified read endpoints for BALLX Store bot: order-status, raffle-tickets, raffle-result, partners, store-contact."],
    ["Access Required by Sell Tech", "Restricted WordPress user (staging/production), API keys, and webhook endpoints, as requested by Sell Tech under Section 3.4. BALLX shall send the access credentials by email after this Agreement is signed."],
    ["SLA & Non-Payment Tolerance", "48h standard response / 24h critical WatBot outage mitigation; 5-day billing grace period prior to workspace suspension."],
]

SCHEDULE_C_ROWS = [
    ["Legal Entity Name", "Sell Tech IND. Productions", "64.230.868 THIAGO HENRIQUE TAVARES DA SILVEIRA (BALLX)"],
    ["Tax / Registration ID", "UDYAM-RJ-17-0408200", "CNPJ 64.230.868/0001-60"],
    ["Registered Address", "Mansarovar, Jaipur, Rajasthan 302020, India", "Rua Padre Vieira, 121, Fundos 2, Bosque, Campinas/SP, CEP 13026-026, Brazil"],
    ["Authorized Signatory", "Pratham Soni (Founder & CEO)", "Thiago Henrique Tavares da Silveira (Founder), CPF 332.698.258-54, RG 26.160.647-5"],
    ["Primary Payout Coordinate", "USDT Wallet (Polygon or TRX Tron TRC-20 — Binance): Deposit address confirmed via official email (info@selltechindproductions.in) and WhatsApp prior to each payout. Alt: Wise / SWIFT Bank Transfer.", "N/A (Payor for monthly 35%; receives 5% / 30% payouts if triggered)"],
    ["Designated Beneficiary (Article 10 — Successor / Heir)", "Name: Pratham Soni\nRelationship: Founder / CEO\nContact: info@selltechindproductions.in", "Name: Thiago Henrique Tavares da Silveira\nRelationship: Founder\nContact: Ballx.criptomoeda@gmail.com"],
]


# ---------------------------------------------------------------------------
# DOCX XML & Formatting Helpers
# ---------------------------------------------------------------------------
def set_cell_shading(cell, hex_color: str):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=100, bottom=100, left=130, right=130):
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


def add_bottom_border(paragraph, color_hex="6845E3", size="10"):
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'<w:bottom w:val="single" w:sz="{size}" w:space="4" w:color="{color_hex}"/>'
        f"</w:pBdr>"
    )
    pPr.append(pBdr)


def add_top_border(paragraph, color_hex="D8D6E6", size="6"):
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="{size}" w:space="4" w:color="{color_hex}"/>'
        f"</w:pBdr>"
    )
    pPr.append(pBdr)


def append_field(paragraph, field_name: str, font_size: float = 8.5, color: RGBColor = C_MUTED):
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
    font_size: float = 10.0,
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


def add_body_p(
    doc: Document,
    text: str,
    lead_bold: str | None = None,
    space_after: float = 4.5,
    left_indent: float = 0.0,
    font_size: float = 10.0,
    keep_with_next: bool = False,
):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.17
    p.paragraph_format.keep_with_next = keep_with_next
    if left_indent > 0:
        p.paragraph_format.left_indent = Inches(left_indent)
    if lead_bold:
        emit_text_with_placeholders(p, lead_bold + " ", font_size=font_size, bold=True, color=C_DARK)
    emit_text_with_placeholders(p, text, font_size=font_size, bold=False, color=C_INK)
    return p


def add_recital_p(doc: Document, lead: str, text: str):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.24)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(4.5)
    p.paragraph_format.line_spacing = 1.17
    mr = p.add_run(f"{lead} ")
    mr.font.name = FONT_UI
    mr.font.size = Pt(10)
    mr.bold = True
    mr.font.color.rgb = C_INDIGO
    emit_text_with_placeholders(p, text, font_size=10, bold=False, color=C_INK)
    return p


def add_clause_bullet(doc: Document, marker: str, lead: str, text: str, level: int = 1):
    p = doc.add_paragraph()
    indent = 0.28 * level
    p.paragraph_format.left_indent = Inches(indent)
    p.paragraph_format.first_line_indent = Inches(-0.22)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(4.0)
    p.paragraph_format.line_spacing = 1.16
    mr = p.add_run(f"{marker}\t")
    mr.font.name = FONT_UI
    mr.font.size = Pt(10)
    mr.bold = True
    mr.font.color.rgb = C_INDIGO
    if lead:
        emit_text_with_placeholders(p, lead + " ", font_size=10, bold=True, color=C_DARK)
    emit_text_with_placeholders(p, text, font_size=10, bold=False, color=C_INK)
    return p


def add_sub_bullet(doc: Document, marker: str, lead: str, text: str):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.54)
    p.paragraph_format.first_line_indent = Inches(-0.24)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(3.5)
    p.paragraph_format.line_spacing = 1.15
    mr = p.add_run(f"{marker}  ")
    mr.font.name = FONT_UI
    mr.font.size = Pt(9.8)
    mr.bold = True
    mr.font.color.rgb = C_INDIGO
    if lead:
        emit_text_with_placeholders(p, lead + " ", font_size=9.8, bold=True, color=C_DARK)
    emit_text_with_placeholders(p, text, font_size=9.8, bold=False, color=C_INK)
    return p


def add_article_heading(doc: Document, num: str, title: str):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(13)
    p.paragraph_format.space_after = Pt(5.5)
    p.paragraph_format.keep_with_next = True
    r_num = p.add_run(f"{num}  ")
    r_num.font.name = FONT_MONO
    r_num.font.size = Pt(11.5)
    r_num.bold = True
    r_num.font.color.rgb = C_INDIGO
    r_t = p.add_run(title)
    r_t.font.name = FONT_UI
    r_t.font.size = Pt(12.2)
    r_t.bold = True
    r_t.font.color.rgb = C_DARK
    add_bottom_border(p, color_hex="6845E3", size="8")
    return p


def add_sub_heading(doc: Document, title: str):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(8)
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(title)
    r.font.name = FONT_UI
    r.font.size = Pt(10.3)
    r.bold = True
    r.font.color.rgb = C_DARK
    return p


def add_callout_box(doc: Document, title: str, body: str, fill_hex="F0EDFE"):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(tbl, border_hex="C8C0F5")
    cell = tbl.cell(0, 0)
    cell.width = Inches(6.57)
    set_cell_shading(cell, fill_hex)
    set_cell_margins(cell, top=110, bottom=110, left=150, right=150)
    set_row_cant_split(tbl.rows[0])
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.line_spacing = 1.15
    rt = p.add_run(title + "\n")
    rt.font.name = FONT_MONO
    rt.font.size = Pt(9.2)
    rt.bold = True
    rt.font.color.rgb = C_INDIGO
    emit_text_with_placeholders(p, body, font_size=9.3, bold=False, color=C_DARK)
    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(0)
    sp.paragraph_format.space_after = Pt(3)


def add_styled_table(
    doc: Document,
    headers: list[str],
    rows: list[list[str]],
    col_widths_in: list[float],
    right_align_cols: set[int] | None = None,
):
    right_align_cols = right_align_cols or set()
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
        set_cell_margins(cell, top=95, bottom=95, left=115, right=115)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.RIGHT if ci in right_align_cols else WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(h)
        r.font.name = FONT_UI
        r.font.size = Pt(9.3)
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
            set_cell_margins(cell, top=90, bottom=90, left=115, right=115)
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.RIGHT if ci in right_align_cols else WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.14
            emit_text_with_placeholders(
                p,
                val,
                font_size=9.3,
                bold=(ci == 0),
                color=C_DARK if ci == 0 else C_INK,
            )

    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(0)
    sp.paragraph_format.space_after = Pt(4)
    return tbl


# ---------------------------------------------------------------------------
# DOCX Builder
# ---------------------------------------------------------------------------
def build_docx():
    doc = Document()

    sec = doc.sections[0]
    sec.page_width = Mm(210)
    sec.page_height = Mm(297)
    sec.top_margin = Inches(0.75)
    sec.bottom_margin = Inches(0.75)
    sec.left_margin = Inches(0.85)
    sec.right_margin = Inches(0.85)
    sec.different_first_page_header_footer = True

    hdr = sec.header
    hp = hdr.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hr = hp.add_run("STRATEGIC PARTNERSHIP AGREEMENT   |   SELL TECH IND. PRODUCTIONS  ×  BALLX (WATBOT)")
    hr.font.name = FONT_MONO
    hr.font.size = Pt(8)
    hr.font.color.rgb = C_MUTED
    add_bottom_border(hp, color_hex="D8D6E6", size="4")

    for ftr in (sec.first_page_footer, sec.footer):
        fp = ftr.paragraphs[0]
        fp.alignment = WD_ALIGN_PARAGRAPH.LEFT
        add_top_border(fp, color_hex="D8D6E6", size="4")
        r1 = fp.add_run("CONFIDENTIAL — FINAL EXECUTION AGREEMENT (DECEMBER 17, 2026)          Page ")
        r1.font.name = FONT_UI
        r1.font.size = Pt(8.5)
        r1.font.color.rgb = C_MUTED
        append_field(fp, "PAGE", 8.5, C_MUTED)
        r2 = fp.add_run(" of ")
        r2.font.name = FONT_UI
        r2.font.size = Pt(8.5)
        r2.font.color.rgb = C_MUTED
        append_field(fp, "NUMPAGES", 8.5, C_MUTED)

    # Banner
    banner = doc.add_table(rows=1, cols=2)
    banner.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(banner, border_hex="151225")
    c_left, c_right = banner.rows[0].cells[0], banner.rows[0].cells[1]
    c_left.width = Inches(5.35)
    c_right.width = Inches(1.22)
    set_cell_shading(c_left, "151225")
    set_cell_shading(c_right, "FFFFFF")
    set_cell_margins(c_left, top=150, bottom=150, left=170, right=130)
    set_cell_margins(c_right, top=95, bottom=95, left=95, right=95)
    c_left.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    c_right.vertical_alignment = WD_ALIGN_VERTICAL.CENTER

    bp1 = c_left.paragraphs[0]
    bp1.paragraph_format.space_before = Pt(0)
    bp1.paragraph_format.space_after = Pt(4)
    rk = bp1.add_run("FINAL EXECUTION AGREEMENT  •  DECEMBER 17, 2026")
    rk.font.name = FONT_MONO
    rk.font.size = Pt(8.8)
    rk.bold = True
    rk.font.color.rgb = RGBColor(0xF5, 0xB7, 0x00)

    bp2 = c_left.add_paragraph()
    bp2.paragraph_format.space_before = Pt(0)
    bp2.paragraph_format.space_after = Pt(4)
    rt = bp2.add_run("STRATEGIC TECHNOLOGY & COMMERCIAL PARTNERSHIP AGREEMENT")
    rt.font.name = FONT_UI
    rt.font.size = Pt(14.5)
    rt.bold = True
    rt.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    bp3 = c_left.add_paragraph()
    bp3.paragraph_format.space_before = Pt(0)
    bp3.paragraph_format.space_after = Pt(0)
    rs = bp3.add_run('Commercialization of "WatBot" ("Pro BALLX") in Brazil — Sell Tech IND. Productions × BALLX')
    rs.font.name = FONT_UI
    rs.font.size = Pt(9.8)
    rs.font.color.rgb = RGBColor(0xC8, 0xC0, 0xF5)

    rp = c_right.paragraphs[0]
    rp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    rp.paragraph_format.space_before = Pt(0)
    rp.paragraph_format.space_after = Pt(0)
    if LOGO_PATH.exists():
        rp.add_run().add_picture(str(LOGO_PATH), width=Inches(0.82), height=Inches(0.82))

    sp0 = doc.add_paragraph()
    sp0.paragraph_format.space_after = Pt(3)

    add_body_p(
        doc,
        'This Strategic Technology & Commercial Partnership Agreement ("Agreement") is entered into and made effective as of December 17, 2026 ("Effective Date"), by and between:',
        space_after=5,
    )

    add_styled_table(
        doc,
        ["Party Role", "Contracting Entity & Identification Details"],
        PARTIES_ROWS,
        [1.65, 4.92],
    )

    add_body_p(
        doc,
        'Sell Tech IND. Productions ("Sell Tech") and BALLX ("BALLX") are each referred to individually as a "Party" and collectively as the "Parties."',
    )

    add_sub_heading(doc, "RECITALS (BACKGROUND)")
    for lead, body in RECITALS:
        add_recital_p(doc, lead, body)

    # Article 1
    add_article_heading(doc, "ARTICLE 1", "DEFINITIONS & INTERPRETATION")
    for lead, body in ARTICLE_1_DEFS:
        add_body_p(doc, body, lead_bold=lead, space_after=3.5)

    # Article 2
    add_article_heading(doc, "ARTICLE 2", "SCOPE OF PARTNERSHIP, PRODUCT & EXCLUSIVITY IN BRAZIL")
    add_clause_bullet(
        doc,
        "2.1",
        "Full Product From Day One:",
        "Merchants onboarded under this Agreement shall receive the full WatBot feature set (Shared Team Inbox, Contacts & CRM, Kanban Sales Pipelines, WhatsApp Broadcasts, Visual Workflow Automations, AI-Assisted Replies & Knowledge Base, Portuguese UI, REST API/Webhooks, and Analytics), subject only to plan seat/AI reply allowances.",
    )
    add_clause_bullet(
        doc,
        "2.2",
        "Channel Scope & Future Enhancements:",
        "Initial commercial launch covers the official Meta WhatsApp Business Cloud API and web/API lead capture. Additional channels (such as Instagram DM or future Meta ecosystem tools) or tiered multi-seat plans may be introduced mutually based on traction.",
    )
    add_clause_bullet(
        doc,
        "2.3",
        "Exclusivity in Brazil:",
        "(a) For twenty-four (24) months from the Effective Date, BALLX is Sell Tech's exclusive partner for the marketing, sale, and distribution of WatBot in Brazil. During this period, Sell Tech shall not sell, license, or white-label WatBot to other customers or partners in Brazil, directly or through third parties. (b) Exclusivity is maintained as long as BALLX reaches at least twenty (20) Active Merchants in each 12-month period. If BALLX misses this target, exclusivity ends and this Agreement continues on a non-exclusive basis, with all other terms unchanged. (c) Outside Brazil, Sell Tech retains full, unrestricted ownership and commercial freedom to market, license, and sell WatBot worldwide. (d) If Sell Tech breaches this exclusivity, BALLX shall receive, free of charge, the white-label license described in Section 9.2, plus twelve (12) months of updates, plus a USD 5,000 penalty. (e) After the 24 months, the Parties may renew the exclusivity by written agreement.",
    )
    add_clause_bullet(
        doc,
        "2.4",
        "Phased Rollout Plan:",
        "(a) Phase 1 — BALLX Store Internal Test (3–5 days after receipt of BALLX store FAQ, lead fields, test WhatsApp number, and restricted WordPress staging/integration access): WatBot deployed for BALLX Store lead capture and automated store/raffle/order lookup via read-only REST endpoints; (b) Phase 2 — Merchant Pilot (2–4 weeks, aligned with Meta Tech Provider Embedded Signup): 2–3 pilot merchants operating inside the Dokan dashboard; (c) Phase 3 — Commercial Launch: Founder's Plan opened for early merchants.",
    )
    add_clause_bullet(
        doc,
        "2.5",
        "Launch Priority:",
        "Every new WatBot feature, product, or channel offered in Brazil shall be launched first at BALLX, at least thirty (30) days before it is offered through any other channel in Brazil.",
    )
    add_clause_bullet(
        doc,
        "2.6",
        "Reciprocal Brand Visibility:",
        "BALLX shall display the Sell Tech logo on the BALLX page that presents Pro BALLX, and Sell Tech shall display the BALLX logo on the Sell Tech website as its partner in Brazil. Each Party uses the other's logo solely for this purpose.",
    )

    # Article 3
    add_article_heading(doc, "ARTICLE 3", "DIVISION OF RESPONSIBILITIES & TECHNICAL STANDARDS")
    add_sub_heading(doc, "3.1  Sell Tech Responsibilities (Technology, AI & Meta)")
    st_items = [
        ("3.1.1", "Platform Engineering & Maintenance:", "All development, bug fixes, security patches, uptime monitoring, and feature improvements to WatBot and the BALLX WatBot Connect integration plugin."),
        ("3.1.2", "Infrastructure & AI Provisioning:", "Hosting WatBot on Vercel/Supabase, managing central Gemini AI API credentials, enforcing monthly AI reply quotas, and firing 90%/exhausted usage webhooks."),
        ("3.1.3", "Meta Tech Provider Integration:", "Implementing Meta Embedded Signup (and WhatsApp Business App Coexistence where supported by Meta) so merchants connect their WhatsApp numbers directly without manual developer setup."),
        ("3.1.4", "Support SLA:", "Sell Tech shall respond to technical escalations from BALLX within forty-eight (48) hours for standard issues, and initiate active mitigation for critical WatBot-side platform outages affecting all merchants within twenty-four (24) hours."),
        ("3.1.5", "Adherence to BALLX Plugin Method:", "Code contributed inside BALLX WatBot Connect shall follow BALLX's plugin structure (Ear & Mouth hooks, no direct cross-plugin database writes, single-source defaults, status-only retention, X.Y.Z versioning, and zero logged secrets)."),
    ]
    for m, l, b in st_items:
        add_clause_bullet(doc, m, l, b)

    add_sub_heading(doc, "3.2  BALLX Responsibilities (Distribution, Billing, Taxes & L1 Support)")
    bx_items = [
        ("3.2.1", "Sales, Checkout & Billing:", "Selling Pro BALLX subscriptions and AI Add-On Packs through ballx.store (via PIX, recurring card, or BALLX subscription engine) and managing dunning/renewals."),
        ("3.2.2", "Brazilian Taxes & Compliance:", "Assuming 100% financial and legal responsibility for all Brazilian municipal, state, and federal taxes, fiscal invoices (Notas Fiscais), and payment gateway fees applicable to BALLX's merchant billing."),
        ("3.2.3", "Portuguese Customer Support (L1):", "Handling merchant onboarding, billing inquiries, and first-line Portuguese customer support in Brazil."),
        ("3.2.4", "Web3 Isolation:", "BALLX's own Adapter 3.0.0 / BALLX Pay checks merchant token balances and emits only eligibility/discount tier signals to the Integration Plugin. Sell Tech never accesses Web3 RPC endpoints, wallets, or private keys."),
        ("3.2.5", "Real-Time Transparency Panel:", "Providing Sell Tech restricted read-only access to the BALLX Repasse Sell Tech screen displaying Active Merchants, plan pricing, AI packs, gross BRL revenue, FX calculations, and monthly transfer status."),
    ]
    for m, l, b in bx_items:
        add_clause_bullet(doc, m, l, b)

    add_sub_heading(doc, "3.3  Single-Door Security & Restricted WordPress Access")
    add_body_p(
        doc,
        "All communication between ballx.store and WatBot shall occur exclusively over HTTPS using authenticated REST APIs, per-environment API keys, Idempotency-Key deduplication, and HMAC-SHA256 signed webhooks. Neither Party shall receive direct database credentials to the other Party's production database. BALLX shall grant Sell Tech a restricted WordPress user account scoped solely to integration development and transparency viewing (never full site Administrator access). BALLX Store order/raffle lookups exposed to the WatBot bot shall remain strictly phone-verified to the active WhatsApp sender.",
    )

    add_sub_heading(doc, "3.4  Access and Changes to BALLX Plugins")
    add_body_p(
        doc,
        "(a) Sell Tech shall list in Schedule B all access it needs to build and maintain the BALLX WatBot Connect (restricted WordPress user on staging/production, API keys, and webhook endpoints). Any new access shall only be granted upon written request. (b) Any change to existing BALLX plugins (such as Parceiros, Sócio, Rifa, Adapter, and BALLX Pay) to support WatBot may only be made with BALLX's written authorization (by email or WhatsApp) or by a member of the BALLX team. (c) The BALLX WatBot Connect is delivered and maintained by Sell Tech as the connector of its product, and its source code shall be included in every backup package (Section 11.1) and in the licenses under Sections 9.2 and 10.1.",
    )

    # Article 4
    add_article_heading(doc, "ARTICLE 4", "PRICING, REVENUE SHARE & AI ADD-ON ECONOMICS")
    add_clause_bullet(
        doc,
        "4.1",
        "35% / 65% Gross Revenue Share:",
        "Across all subscription plans and AI Add-On Packs sold by BALLX, Sell Tech shall receive thirty-five percent (35%) and BALLX shall retain sixty-five percent (65%) of Gross Collected Revenue actually paid by each Active Merchant (whether at Founder's price, token-discounted price, or full panel price).",
    )
    add_clause_bullet(
        doc,
        "4.2",
        "Subscription Pricing Tiers:",
        "(a) Founder's Plan: BRL 149.00/month (R$ 52.15 Sell Tech / R$ 96.85 BALLX), capped at the first 30 to 50 early merchants and locked in for them while their subscription remains active; (b) Post-Traction Standard Pricing: Panel list price of BRL 499.00 to BRL 599.00/month, with BALLX token-holder discounts permitted down to a minimum price floor of BRL 299.00/month.",
    )
    add_clause_bullet(
        doc,
        "4.3",
        "AI Add-On Packs & 40% Maximum Discount Cap:",
        "Additional monthly AI reply bundles (+1,000 for R$ 39; +2,000 for R$ 69; +3,000 for R$ 99; +10,000 for R$ 249) carry no rollover beyond the active billing month and support optional automatic top-up upon reaching 90% usage. Token-holder discounts on AI Add-On Packs are capped at forty percent (40%) off list price.",
    )
    add_clause_bullet(
        doc,
        "4.4",
        "BALLX Token-Holder Welcome Pack:",
        "Eligible merchants holding BALLX tokens receive a one-time +2,000 AI reply Welcome Pack funded by BALLX. BALLX shall credit Sell Tech a fixed commission of BRL 24.15 (35% of the R$ 69 pack price) per activated Welcome Pack.",
    )
    add_clause_bullet(
        doc,
        "4.5",
        "Meta Messaging Fees:",
        "Direct Meta WhatsApp messaging costs (e.g., Marketing or Utility templates outside Meta's free 24-hour customer-service window) are paid directly by the merchant to Meta (or billed at exact cost pass-through) and do not enter Gross Collected Revenue or reduce Sell Tech's 35% share.",
    )
    add_clause_bullet(
        doc,
        "4.6",
        "Non-Payment Grace Period & Data Preservation:",
        "Unpaid renewals enter a five (5) calendar day grace period before BALLX suspends the workspace via API. Suspended workspaces cease active messaging/AI replies while preserving historical data and allowing merchant CSV/JSON export.",
    )

    # Article 5
    add_article_heading(doc, "ARTICLE 5", "RECONCILIATION, INVOICING & MONTHLY PAYOUTS")
    add_clause_bullet(
        doc,
        "5.1",
        "Monthly Reconciliation & Invoice (By the 5th):",
        "Within five (5) calendar days following the close of each calendar month, BALLX's Transparency Panel shall finalize the monthly statement of Gross Collected Revenue, refunds, Welcome Packs, and Sell Tech's 35% total in BRL. Sell Tech shall verify the figures and issue a commercial export invoice in USD to BALLX.",
    )
    add_clause_bullet(
        doc,
        "5.2",
        "Foreign Exchange Benchmark:",
        "Monthly BRL totals shall be converted to USD using the official Central Bank of Brazil (Banco Central do Brasil) PTAX closing sell rate on the last business day of the applicable billing month (or the agreed Wise mid-market rate if settled via bank/Wise transfer).",
    )
    add_clause_bullet(
        doc,
        "5.3",
        "Settlement Deadline & Payment Method (By the 10th):",
        "BALLX shall remit Sell Tech's full monthly share on or before the tenth (10th) calendar day of each month via USDT (Polygon, TRC-20, or ERC-20 network, to Sell Tech's designated wallet in Schedule C) or, at Sell Tech's written request, via Wise Business / SWIFT bank transfer to Sell Tech's Indian bank account.",
    )
    add_clause_bullet(
        doc,
        "5.4",
        "Late Payment Cure:",
        "If any undisputed monthly payout is delayed beyond the 10th, Sell Tech shall provide written notice with a seven (7) business day cure period before exercising suspension or contractual remedies.",
    )

    # Article 6
    add_article_heading(doc, "ARTICLE 6", "INTELLECTUAL PROPERTY & DATA OWNERSHIP")
    add_clause_bullet(
        doc,
        "6.1",
        "Sell Tech Intellectual Property:",
        "All worldwide right, title, and interest in WatBot (source code, architecture, UI, AI orchestration, branding, trademarks, and all future enhancements) remain exclusively with Sell Tech IND. Productions. No rights are transferred except as expressly stated under a verified Continuity Trigger or completed Exit Buyout.",
    )
    add_clause_bullet(
        doc,
        "6.2",
        "BALLX Intellectual Property:",
        "All worldwide right, title, and interest in ballx.store, BALLX trademarks, BALLX token/Web3 smart contracts, Adapter 3.0.0, BALLX Pay, and BALLX's existing plugins (including BALLX Parceiros, BALLX Sócio, and BALLX Rifa) remain exclusively with BALLX.",
    )
    add_clause_bullet(
        doc,
        "6.3",
        "Merchant & Lead Data Ownership:",
        "All merchant profiles, customer contacts, leads, and WhatsApp conversation records belong to the respective merchants and BALLX. WatBot shall preserve full self-service and API export capability (CSV/JSON) at all times.",
    )

    # Article 7
    add_article_heading(doc, "ARTICLE 7", "DATA PROTECTION (LGPD) & SECURITY")
    add_body_p(
        doc,
        "Both Parties shall process merchant and end-customer personal data solely as required to deliver the service and in compliance with Brazil's Lei Geral de Proteção de Dados (LGPD — Law No. 13.709/2018) and applicable Indian data protection laws. BALLX acts as primary controller toward Brazilian merchants and their end customers; Sell Tech acts as technical processor within the WatBot infrastructure. Credentials and tokens shall remain encrypted at rest (AES-256-GCM) and excluded from logs.",
    )

    # Article 8
    add_article_heading(doc, "ARTICLE 8", "CONFIDENTIALITY & REFERENCE CODE PROTECTION")
    add_body_p(
        doc,
        "Each Party shall keep strictly confidential all non-public technical and business information disclosed by the other Party, explicitly including the source code and documentation of BALLX Parceiros, BALLX Sócio, and BALLX Rifa, WatBot source code and backup packages, API secrets, pricing economics, and merchant lists. Confidential information shall be used solely to perform this Agreement and restricted to personnel with a strict need to know. Confidentiality of source code and backup packages survives termination of this Agreement with no time limit; all other confidentiality obligations survive for three (3) years after termination.",
    )

    # Article 9
    add_article_heading(doc, "ARTICLE 9", "TERM, ZERO-SALES EXIT & VOLUNTARY EXIT BUYOUT")
    add_clause_bullet(
        doc,
        "9.1",
        "Term & Zero-Sales Termination:",
        "This Agreement commences on the Effective Date and continues indefinitely until terminated. At any time while there are zero (0) active paying WatBot merchants onboarded through BALLX, either Party may terminate this Agreement upon fifteen (15) days' written notice with zero buyout fee, penalty, or ongoing liability to either side.",
    )
    add_clause_bullet(
        doc,
        "9.2",
        "Voluntary Exit by Sell Tech (With Active Paying Subscribers):",
        "If Sell Tech voluntarily elects to cease operating WatBot for BALLX while Active Merchants exist, Sell Tech guarantees service continuity by granting BALLX a perpetual, non-exclusive, non-transferable, royalty-free white-label license to deploy and operate the WatBot software (including the BALLX WatBot Connect) solely for serving active and future BALLX merchants in Brazil (without the right to resell WatBot as a competing standalone SaaS outside BALLX).",
    )
    add_clause_bullet(
        doc,
        "9.3",
        "Voluntary Exit Buyout Price & Payment Schedule:",
        "In exchange for the license under Section 9.2, BALLX shall pay Sell Tech a buyout price equal to twelve (12) times Sell Tech's average monthly 35% revenue share over the preceding twelve (12) months (or the average over all full operating months if active for fewer than 12 months), subject to a minimum of USD 5,000 to cover setup and handover engineering. The buyout total shall be paid in twelve (12) equal monthly installments. Upon completion, the Parties may sign an optional technical support retainer.",
    )

    # Article 10
    add_article_heading(doc, "ARTICLE 10", "COMPANY CLOSURE, 5% LIFETIME ROYALTY & BENEFICIARIES")
    add_clause_bullet(
        doc,
        "10.1",
        "If Sell Tech Permanently Closes:",
        "If Sell Tech permanently ceases business operations for any reason, Sell Tech shall promptly release and deliver the complete WatBot white-label license (including the BALLX WatBot Connect) and the backup package to BALLX with zero upfront buyout fee so BALLX merchants experience no disruption. In recognition of Sell Tech's creation of WatBot, BALLX (or its continuing operator) shall pay Sell Tech — or Sell Tech's designated Beneficiary/heirs listed in Schedule C — five percent (5%) of gross revenue from all BALLX merchants using the platform, for life.",
    )
    add_clause_bullet(
        doc,
        "10.2",
        "If BALLX Permanently Closes:",
        "If BALLX permanently ceases business operations for any reason, BALLX shall cooperate in transitioning its active Brazilian WatBot merchants directly to Sell Tech (subject to merchant consent). In recognition of BALLX's market creation, Sell Tech shall pay BALLX — or BALLX's designated Beneficiary/heirs listed in Schedule C — five percent (5%) of gross revenue collected from those transitioned Brazilian merchants, for life.",
    )
    add_clause_bullet(
        doc,
        "10.3",
        "Successors, Heirs & Beneficiary Designation:",
        "Because a dissolved company cannot hold active bank/crypto accounts, each Party designates an individual Beneficiary (with succession passing to lawful heirs) in Schedule C, which may be updated at any time by signed written notice.",
    )
    add_clause_bullet(
        doc,
        "10.4",
        "Optional Mutual 36× Royalty Buyout:",
        "At any time after a 5% lifetime royalty takes effect under Section 10.1 or 10.2, the paying Party may offer to buy out the ongoing 5% royalty in a single payment equal to thirty-six (36) times the average monthly 5% royalty over the preceding twelve (12) months. Such buyout requires the written agreement of both sides (or the designated Beneficiary).",
    )

    # Article 11
    add_article_heading(doc, "ARTICLE 11", "SERVICE CONTINUITY PROTECTIONS & BACKUP")
    add_sub_heading(doc, "11.1  Monthly Encrypted Backup and Split Key")
    backup_subs = [
        ("(a)", "Backup contents:", "Each month after the first Active Merchant, Sell Tech shall deposit an encrypted package containing: (i) the complete WatBot source code and the BALLX WatBot Connect source code; (ii) the database structure with ONLY BALLX merchant, contact, and conversation data (excluding all other Sell Tech customers); and (iii) an installation and operation guide with step-by-step instructions to install, configure, and run WatBot on a new server, updated with each deposit."),
        ("(b)", "Storage:", "The package shall be uploaded to a dedicated Google Drive folder owned by BALLX, where Sell Tech has upload-only access. BALLX shall keep a second copy in a folder accessible only to BALLX. At least the last twelve (12) deposits shall be kept."),
        ("(c)", "Split key (2-of-3):", "The decryption key shall be split into three shares using a secret-sharing method (such as Shamir's Secret Sharing): Share 1 held by Sell Tech, Share 2 held by BALLX, and Share 3 held by a Neutral Custodian jointly appointed by the Parties in writing prior to the first monthly deposit. Any two (2) shares can open the package; no single share can."),
        ("(d)", "Release on a trigger:", "Upon a verified Continuity Trigger (Section 11.2) or the closure of Sell Tech (Section 10.1), BALLX shall notify the Neutral Custodian with supporting evidence. The Neutral Custodian shall release Share 3 within five (5) business days, unless Sell Tech proves within that period that the trigger did not occur."),
        ("(e)", "Confidentiality until release:", "Before a trigger, BALLX shall not attempt to open the package, and the Neutral Custodian is bound by confidentiality."),
        ("(f)", "Verification:", "With each deposit, Sell Tech shall send the package checksum (hash). Once a year, the Parties shall jointly run a decryption test by video call using Shares 1 and 2."),
        ("(g)", "Complete and working package:", "Sell Tech guarantees that each package is complete and working: by following only the guide, it must be possible to install and run WatBot and the BALLX WatBot Connect on a new server with BALLX data. On the first deposit and at each annual test, a real installation shall be performed on a clean test server, by video call, with both Parties. If the package does not work, Sell Tech shall fix it within fifteen (15) days; else it shall count as abandonment under Section 11.2."),
        ("(h)", "Missed deposits:", "If Sell Tech misses two (2) consecutive deposits and does not cure within fifteen (15) days after written notice, this shall count as abandonment under Section 11.2."),
        ("(i)", "Cost:", "This model has no cost. When the partnership exceeds 50 Active Merchants, the Parties may move to a professional software escrow agent, sharing the cost 50/50."),
    ]
    for m, l, b in backup_subs:
        add_sub_bullet(doc, m, l, b)

    add_clause_bullet(
        doc,
        "11.2",
        "Continuity Triggers & Fair Cure Process:",
        "A Continuity Trigger occurs only if: (a) Sell Tech permanently closes operations; (b) Sell Tech fails to respond to all official support communications (email + WhatsApp) for fifteen (15) consecutive calendar days AND fails to respond within an additional fifteen (15) calendar day formal written Cure Notice referencing this clause (30-day abandonment safeguard); or (c) a critical system-wide outage solely caused by WatBot leaves the platform completely down with zero active engineering remediation for seventy-two (72) consecutive hours. Upon a verified Continuity Trigger, Section 10.1 (white-label handover + 5% lifetime creator share) shall apply.",
    )
    add_clause_bullet(
        doc,
        "11.3",
        "Third-Party Outage Exclusion:",
        "Service disruptions, messaging blocks, WABA bans, API breaking changes, or downtime attributable to Third-Party Outages are excluded from Continuity Triggers and SLA breach calculations, provided Sell Tech communicates promptly and takes reasonable recovery steps.",
    )
    add_clause_bullet(
        doc,
        "11.4",
        "WhatsApp Number Migration Cooperation:",
        "Upon any Voluntary Exit (Article 9) or Continuity Trigger / Closure (Articles 10–11), Sell Tech shall provide full technical cooperation to migrate Active Merchants' WhatsApp Business Accounts (WABAs) and phone numbers cleanly to BALLX's own Meta Tech Provider / Business Manager setup without unnecessary disconnection.",
    )

    # Article 12–15
    add_article_heading(doc, "ARTICLE 12", "INDEPENDENT CONTRACTORS & NO PERMANENT ESTABLISHMENT")
    add_body_p(
        doc,
        "The Parties are independent contractors. Nothing in this Agreement creates an employment relationship, agency, partnership-at-law, fiduciary entity, or tax permanent establishment for Sell Tech in Brazil or for BALLX in India. Neither Party may bind the other or incur obligations on the other's behalf without prior written consent.",
    )

    add_article_heading(doc, "ARTICLE 13", "LIMITATION OF LIABILITY & FORCE MAJEURE")
    add_body_p(
        doc,
        "Neither Party shall be liable for indirect damages or lost profits, and each Party's total liability is capped at the greater of (a) the 35% revenue share received by Sell Tech in the twelve (12) months before the claim and (b) USD 5,000. This cap does not apply to: (i) amounts due and unpaid (revenue share, buyout installments, 5% lifetime share, or 30% referral share); (ii) breach of confidentiality (Article 8) or misuse of the other Party's source code; (iii) personal data breaches caused by that Party (LGPD); (iv) breach of continuity obligations (backup, license handover, and number migration under Articles 9, 10, and 11); and (v) fraud or willful misconduct. Neither Party is liable for delays caused by force majeure events beyond reasonable control.",
    )

    add_article_heading(doc, "ARTICLE 14", "GOVERNING LAW, DISPUTE RESOLUTION & LANGUAGE")
    add_body_p(
        doc,
        "This Agreement is governed by the laws of Brazil. The Parties shall first try to resolve any dispute through direct founder-level negotiation for thirty (30) days after written notice. If not resolved, the dispute shall be finally settled by confidential online arbitration, in English, with a sole arbitrator, under the UNCITRAL Arbitration Rules, seated in Campinas/SP, Brazil (under the Brazilian Arbitration Law, Law No. 9,307/1996) or, if Sell Tech prefers a neutral venue, seated in Singapore. In both cases, Brazilian law governs. Urgent measures may be requested from the courts of Campinas/SP. This Agreement is executed in English; any Portuguese translation is for convenience only, and the English text governs in case of conflict.",
    )

    add_article_heading(doc, "ARTICLE 15", "ELECTRONIC EXECUTION & MISCELLANEOUS")
    add_body_p(
        doc,
        "This Agreement constitutes the entire agreement between the Parties regarding WatBot commercialization in Brazil and supersedes all prior discussions. Amendments must be in writing and signed by both Parties. This Agreement shall be executed electronically through the ZapSign platform (or another platform agreed by both Parties), valid under India's Information Technology Act, 2000 and Brazil's Law No. 14.063/2020, each signed copy constituting an original.",
    )

    # Schedules
    doc.add_page_break()

    add_article_heading(doc, "SCHEDULE A", "COMMERCIAL PRICING, REVENUE SPLIT & AI PACK SCHEDULE")
    add_styled_table(
        doc,
        ["Product / Tier", "Merchant Price", "Sell Tech (35%)", "BALLX (65%)", "Notes / Caps"],
        SCHEDULE_A_ROWS,
        [1.82, 1.18, 1.05, 1.05, 1.47],
    )

    add_article_heading(doc, "SCHEDULE B", "TECHNICAL INTEGRATION, API CONTRACT & SLA")
    add_styled_table(
        doc,
        ["Integration Component", "Agreed Specification"],
        SCHEDULE_B_ROWS,
        [1.85, 4.72],
    )

    add_article_heading(doc, "SCHEDULE C", "LEGAL DETAILS, PAYOUT COORDINATES & BENEFICIARIES")
    add_styled_table(
        doc,
        ["Field", "Sell Tech IND. Productions (Party A)", "BALLX (Party B)"],
        SCHEDULE_C_ROWS,
        [1.65, 2.46, 2.46],
    )

    add_article_heading(doc, "SCHEDULE D", "FUTURE CUSTOM PROJECT COLLABORATION (30% PARTNER SHARE)")
    add_body_p(
        doc,
        "By initialing this Schedule D below (or executing a separate Project Referral Addendum), the Parties confirm the framework for commercial opportunities beyond WatBot — including custom Web3/token/staking portals, Flutter iOS/Android or club fan apps, custom e-commerce storefronts, ERP/CRM systems, bespoke AI copilots, and gamified brand activations:",
    )
    add_clause_bullet(
        doc,
        "D.1",
        "Referral & Co-Delivery Flow:",
        "When BALLX introduces or co-initiates a client, brand, club, sponsor, or merchant project for custom development by Sell Tech, Sell Tech prepares the technical architecture, scope, and fixed project valuation within 48–72 hours and assumes 100% of engineering, UI/UX, QA, and cloud delivery.",
    )
    add_clause_bullet(
        doc,
        "D.2",
        "30% Project Valuation Commission:",
        "In consideration of BALLX's origination and commercial relationship, Sell Tech shall pay BALLX thirty percent (30%) of the total net collected project valuation (for example, USD 3,000 on a USD 10,000 project, or USD 15,000 on a USD 50,000 project), remitted pro-rata as client milestone payments are received by Sell Tech.",
    )
    add_clause_bullet(
        doc,
        "D.3",
        "Activation:",
        "Initialed to include Schedule D in this Agreement:  Sell Tech: ___________    BALLX: ___________  (Or leave blank to execute separately per project).",
    )

    # Execution & Signatures (kept together via keep_with_next so header + lead + table never split)
    p_exec = add_article_heading(doc, "EXECUTION", "IN WITNESS WHEREOF")
    p_exec.paragraph_format.keep_with_next = True
    add_body_p(
        doc,
        "The Parties have caused this Strategic Technology & Commercial Partnership Agreement to be duly executed by their respective authorized representatives as of the Effective Date.",
        space_after=8,
        keep_with_next=True,
    )

    sig = doc.add_table(rows=2, cols=2)
    sig.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(sig, border_hex="D8D6E6")
    sig_headers = ["FOR SELL TECH IND. PRODUCTIONS (PARTY A)", "FOR BALLX (PARTY B)"]
    set_row_cant_split(sig.rows[0])
    set_row_cant_split(sig.rows[1])
    for ci, sh in enumerate(sig_headers):
        cell = sig.rows[0].cells[ci]
        cell.width = Inches(3.285)
        set_cell_shading(cell, "151225")
        set_cell_margins(cell, top=90, bottom=90, left=120, right=120)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.keep_with_next = True
        r = p.add_run(sh)
        r.font.name = FONT_UI
        r.font.size = Pt(9.3)
        r.bold = True
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    sig_bodies = [
        "Signature: _________________________________\n\n"
        "Name: Pratham Soni\n"
        "Title: Founder & CEO, Sell Tech IND. Productions\n"
        "Registration: UDYAM-RJ-17-0408200\n"
        "Location: Jaipur, Rajasthan, India\n"
        "Date: December 17, 2026",
        "Signature: _________________________________\n\n"
        "Name: Thiago Henrique Tavares da Silveira\n"
        "Title: Founder, BALLX (64.230.868 THIAGO HENRIQUE TAVARES DA SILVEIRA)\n"
        "CNPJ: 64.230.868/0001-60  |  CPF: 332.698.258-54\n"
        "Location: Campinas/SP, Brazil\n"
        "Date: December 17, 2026",
    ]
    for ci, sb in enumerate(sig_bodies):
        cell = sig.rows[1].cells[ci]
        cell.width = Inches(3.285)
        set_cell_shading(cell, "FFFFFF")
        set_cell_margins(cell, top=130, bottom=130, left=130, right=130)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.24
        emit_text_with_placeholders(p, sb, font_size=9.3, bold=False, color=C_DARK)

    doc.save(str(OUT_DOCX))
    print(f"Saved DOCX -> {OUT_DOCX}")


# ---------------------------------------------------------------------------
# PDF Generator (Clean Print-Ready A4 via Playwright Chromium)
# ---------------------------------------------------------------------------
def fmt_html(text: str) -> str:
    esc = html_lib.escape(text).replace("\n", "<br/>")
    return PLACEHOLDER_RE.sub(r'<span class="ph">\1</span>', esc)


def render_table_html(headers: list[str], rows: list[list[str]], widths_pct: list[int] | None = None) -> str:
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
    return f'<table><thead><tr>{"".join(ths)}</tr></thead><tbody>{"".join(trs)}</tbody></table>'


def build_pdf_html() -> str:
    logo_uri = ""
    if LOGO_PATH.exists():
        b64 = base64.b64encode(LOGO_PATH.read_bytes()).decode("ascii")
        logo_uri = f"data:image/png;base64,{b64}"

    recitals_html = "".join(
        f'<p class="recital"><span class="lead-indigo">{html_lib.escape(lead)}</span> {fmt_html(body)}</p>'
        for lead, body in RECITALS
    )
    art1_html = "".join(
        f'<p class="p"><span class="lead-dark">{html_lib.escape(lead)}</span> {fmt_html(body)}</p>'
        for lead, body in ARTICLE_1_DEFS
    )

    def cl(num: str, lead: str, text: str) -> str:
        return f'<div class="clause"><span class="cnum">{html_lib.escape(num)}</span><div class="cbody"><span class="lead-dark">{html_lib.escape(lead)}</span> {fmt_html(text)}</div></div>'

    def sub_cl(num: str, lead: str, text: str) -> str:
        return f'<div class="subclause"><span class="cnum">{html_lib.escape(num)}</span><div class="cbody"><span class="lead-dark">{html_lib.escape(lead)}</span> {fmt_html(text)}</div></div>'

    backup_subs_html = "".join(
        sub_cl(m, l, b)
        for m, l, b in [
            ("(a)", "Backup contents:", "Each month after the first Active Merchant, Sell Tech shall deposit an encrypted package containing: (i) the complete WatBot source code and the BALLX WatBot Connect source code; (ii) the database structure with ONLY BALLX merchant, contact, and conversation data (excluding all other Sell Tech customers); and (iii) an installation and operation guide with step-by-step instructions to install, configure, and run WatBot on a new server, updated with each deposit."),
            ("(b)", "Storage:", "The package shall be uploaded to a dedicated Google Drive folder owned by BALLX, where Sell Tech has upload-only access. BALLX shall keep a second copy in a folder accessible only to BALLX. At least the last twelve (12) deposits shall be kept."),
            ("(c)", "Split key (2-of-3):", "The decryption key shall be split into three shares using a secret-sharing method (such as Shamir's Secret Sharing): Share 1 held by Sell Tech, Share 2 held by BALLX, and Share 3 held by a Neutral Custodian jointly appointed by the Parties in writing prior to the first monthly deposit. Any two (2) shares can open the package; no single share can."),
            ("(d)", "Release on a trigger:", "Upon a verified Continuity Trigger (Section 11.2) or the closure of Sell Tech (Section 10.1), BALLX shall notify the Neutral Custodian with supporting evidence. The Neutral Custodian shall release Share 3 within five (5) business days, unless Sell Tech proves within that period that the trigger did not occur."),
            ("(e)", "Confidentiality until release:", "Before a trigger, BALLX shall not attempt to open the package, and the Neutral Custodian is bound by confidentiality."),
            ("(f)", "Verification:", "With each deposit, Sell Tech shall send the package checksum (hash). Once a year, the Parties shall jointly run a decryption test by video call using Shares 1 and 2."),
            ("(g)", "Complete and working package:", "Sell Tech guarantees that each package is complete and working: by following only the guide, it must be possible to install and run WatBot and the BALLX WatBot Connect on a new server with BALLX data. On the first deposit and at each annual test, a real installation shall be performed on a clean test server, by video call, with both Parties. If the package does not work, Sell Tech shall fix it within fifteen (15) days; else it shall count as abandonment under Section 11.2."),
            ("(h)", "Missed deposits:", "If Sell Tech misses two (2) consecutive deposits and does not cure within fifteen (15) days after written notice, this shall count as abandonment under Section 11.2."),
            ("(i)", "Cost:", "This model has no cost. When the partnership exceeds 50 Active Merchants, the Parties may move to a professional software escrow agent, sharing the cost 50/50."),
        ]
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<style>
  @page {{
    size: A4;
    margin: 20mm 18mm 20mm 18mm;
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    font-family: 'Segoe UI', -apple-system, sans-serif;
    font-size: 9.8pt;
    line-height: 1.46;
    color: #222030;
    -webkit-font-smoothing: antialiased;
  }}
  .banner {{
    display: flex;
    align-items: stretch;
    border: 1.5px solid #151225;
    border-radius: 6px;
    overflow: hidden;
    margin-bottom: 11px;
  }}
  .banner-left {{
    flex: 1;
    background: #151225;
    color: #fff;
    padding: 15px 18px;
  }}
  .banner-kicker {{
    font-family: 'Consolas', monospace;
    font-size: 8.5pt;
    font-weight: 700;
    color: #F5B700;
    letter-spacing: 0.06em;
    margin-bottom: 5px;
  }}
  .banner-title {{
    font-size: 14pt;
    font-weight: 800;
    line-height: 1.18;
    margin-bottom: 5px;
  }}
  .banner-sub {{
    font-size: 9.5pt;
    color: #C8C0F5;
  }}
  .banner-right {{
    width: 98px;
    background: #FFFFFF;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 10px;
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
    padding: 10px 13px;
    margin-bottom: 11px;
    font-size: 9pt;
    color: #151225;
  }}
  .callout-title {{
    font-family: 'Consolas', monospace;
    font-size: 8.8pt;
    font-weight: 700;
    color: #6845E3;
    margin-bottom: 3px;
  }}
  .ph {{
    background: #FEF08A;
    color: #151225;
    font-weight: 700;
    padding: 0 3px;
    border-radius: 2px;
  }}
  .p {{
    margin-bottom: 6px;
  }}
  .recital {{
    margin: 0 0 6px 14px;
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
    font-size: 11.5pt;
    font-weight: 800;
    color: #151225;
    border-bottom: 1.5px solid #6845E3;
    padding-bottom: 3px;
    margin: 14px 0 7px;
    break-after: avoid;
    page-break-after: avoid;
  }}
  h2.article span {{
    font-family: 'Consolas', monospace;
    font-size: 10.8pt;
    color: #6845E3;
    margin-right: 7px;
  }}
  h3.sub {{
    font-size: 10pt;
    font-weight: 700;
    color: #151225;
    margin: 9px 0 4px;
    break-after: avoid;
    page-break-after: avoid;
  }}
  .clause {{
    display: flex;
    gap: 8px;
    margin: 0 0 5.5px 4px;
  }}
  .subclause {{
    display: flex;
    gap: 8px;
    margin: 0 0 4.5px 22px;
    font-size: 9.4pt;
  }}
  .cnum {{
    font-weight: 700;
    color: #6845E3;
    min-width: 30px;
    flex-shrink: 0;
  }}
  .cbody {{
    flex: 1;
  }}
  table {{
    width: 100%;
    border-collapse: collapse;
    margin: 6px 0 10px;
    font-size: 9pt;
  }}
  th {{
    background: #151225;
    color: #FFFFFF;
    text-align: left;
    font-weight: 700;
    padding: 7px 9px;
    border: 1px solid #151225;
  }}
  td {{
    padding: 6.5px 9px;
    border: 1px solid #D8D6E6;
    vertical-align: top;
    line-height: 1.38;
  }}
  tr {{ break-inside: avoid; page-break-inside: avoid; }}
  tr.alt td {{ background: #F4F6F6; }}
  td.col0 {{ font-weight: 700; color: #151225; }}
  .page-break {{
    break-before: page;
    page-break-before: always;
  }}
  .exec-block {{
    break-inside: avoid;
    page-break-inside: avoid;
    margin-top: 10px;
  }}
  .sig-box {{
    padding: 12px 12px !important;
    line-height: 1.5 !important;
  }}
</style>
</head>
<body>
  <div class="banner">
    <div class="banner-left">
      <div class="banner-kicker">FINAL EXECUTION AGREEMENT &bull; DECEMBER 17, 2026</div>
      <div class="banner-title">STRATEGIC TECHNOLOGY &amp; COMMERCIAL PARTNERSHIP AGREEMENT</div>
      <div class="banner-sub">Commercialization of &ldquo;WatBot&rdquo; (&ldquo;Pro BALLX&rdquo;) in Brazil &mdash; Sell Tech IND. Productions &times; BALLX</div>
    </div>
    <div class="banner-right">{f'<img src="{logo_uri}"/>' if logo_uri else ''}</div>
  </div>

  <p class="p">This Strategic Technology &amp; Commercial Partnership Agreement (&ldquo;Agreement&rdquo;) is entered into and made effective as of December 17, 2026 (&ldquo;Effective Date&rdquo;), by and between:</p>

  {render_table_html(["Party Role", "Contracting Entity & Identification Details"], PARTIES_ROWS, [25, 75])}

  <p class="p">Sell Tech IND. Productions (&ldquo;Sell Tech&rdquo;) and BALLX (&ldquo;BALLX&rdquo;) are each referred to individually as a &ldquo;Party&rdquo; and collectively as the &ldquo;Parties.&rdquo;</p>

  <h3 class="sub">RECITALS (BACKGROUND)</h3>
  {recitals_html}

  <h2 class="article"><span>ARTICLE 1</span>DEFINITIONS &amp; INTERPRETATION</h2>
  {art1_html}

  <h2 class="article"><span>ARTICLE 2</span>SCOPE OF PARTNERSHIP, PRODUCT &amp; EXCLUSIVITY IN BRAZIL</h2>
  {cl("2.1", "Full Product From Day One:", "Merchants onboarded under this Agreement shall receive the full WatBot feature set (Shared Team Inbox, Contacts & CRM, Kanban Sales Pipelines, WhatsApp Broadcasts, Visual Workflow Automations, AI-Assisted Replies & Knowledge Base, Portuguese UI, REST API/Webhooks, and Analytics), subject only to plan seat/AI reply allowances.")}
  {cl("2.2", "Channel Scope & Future Enhancements:", "Initial commercial launch covers the official Meta WhatsApp Business Cloud API and web/API lead capture. Additional channels (such as Instagram DM or future Meta ecosystem tools) or tiered multi-seat plans may be introduced mutually based on traction.")}
  {cl("2.3", "Exclusivity in Brazil:", "(a) For twenty-four (24) months from the Effective Date, BALLX is Sell Tech's exclusive partner for the marketing, sale, and distribution of WatBot in Brazil. During this period, Sell Tech shall not sell, license, or white-label WatBot to other customers or partners in Brazil, directly or through third parties. (b) Exclusivity is maintained as long as BALLX reaches at least twenty (20) Active Merchants in each 12-month period. If BALLX misses this target, exclusivity ends and this Agreement continues on a non-exclusive basis, with all other terms unchanged. (c) Outside Brazil, Sell Tech retains full, unrestricted ownership and commercial freedom to market, license, and sell WatBot worldwide. (d) If Sell Tech breaches this exclusivity, BALLX shall receive, free of charge, the white-label license described in Section 9.2, plus twelve (12) months of updates, plus a USD 5,000 penalty. (e) After the 24 months, the Parties may renew the exclusivity by written agreement.")}
  {cl("2.4", "Phased Rollout Plan:", "(a) Phase 1 — BALLX Store Internal Test (3–5 days after receipt of BALLX store FAQ, lead fields, test WhatsApp number, and restricted WordPress staging/integration access): WatBot deployed for BALLX Store lead capture and automated store/raffle/order lookup via read-only REST endpoints; (b) Phase 2 — Merchant Pilot (2–4 weeks, aligned with Meta Tech Provider Embedded Signup): 2–3 pilot merchants operating inside the Dokan dashboard; (c) Phase 3 — Commercial Launch: Founder's Plan opened for early merchants.")}
  {cl("2.5", "Launch Priority:", "Every new WatBot feature, product, or channel offered in Brazil shall be launched first at BALLX, at least thirty (30) days before it is offered through any other channel in Brazil.")}
  {cl("2.6", "Reciprocal Brand Visibility:", "BALLX shall display the Sell Tech logo on the BALLX page that presents Pro BALLX, and Sell Tech shall display the BALLX logo on the Sell Tech website as its partner in Brazil. Each Party uses the other's logo solely for this purpose.")}

  <h2 class="article"><span>ARTICLE 3</span>DIVISION OF RESPONSIBILITIES &amp; TECHNICAL STANDARDS</h2>
  <h3 class="sub">3.1 Sell Tech Responsibilities (Technology, AI &amp; Meta)</h3>
  {cl("3.1.1", "Platform Engineering & Maintenance:", "All development, bug fixes, security patches, uptime monitoring, and feature improvements to WatBot and the BALLX WatBot Connect integration plugin.")}
  {cl("3.1.2", "Infrastructure & AI Provisioning:", "Hosting WatBot on Vercel/Supabase, managing central Gemini AI API credentials, enforcing monthly AI reply quotas, and firing 90%/exhausted usage webhooks.")}
  {cl("3.1.3", "Meta Tech Provider Integration:", "Implementing Meta Embedded Signup (and WhatsApp Business App Coexistence where supported by Meta) so merchants connect their WhatsApp numbers directly without manual developer setup.")}
  {cl("3.1.4", "Support SLA:", "Sell Tech shall respond to technical escalations from BALLX within forty-eight (48) hours for standard issues, and initiate active mitigation for critical WatBot-side platform outages affecting all merchants within twenty-four (24) hours.")}
  {cl("3.1.5", "Adherence to BALLX Plugin Method:", "Code contributed inside BALLX WatBot Connect shall follow BALLX's plugin structure (Ear & Mouth hooks, no direct cross-plugin database writes, single-source defaults, status-only retention, X.Y.Z versioning, and zero logged secrets).")}

  <h3 class="sub">3.2 BALLX Responsibilities (Distribution, Billing, Taxes &amp; L1 Support)</h3>
  {cl("3.2.1", "Sales, Checkout & Billing:", "Selling Pro BALLX subscriptions and AI Add-On Packs through ballx.store (via PIX, recurring card, or BALLX subscription engine) and managing dunning/renewals.")}
  {cl("3.2.2", "Brazilian Taxes & Compliance:", "Assuming 100% financial and legal responsibility for all Brazilian municipal, state, and federal taxes, fiscal invoices (Notas Fiscais), and payment gateway fees applicable to BALLX's merchant billing.")}
  {cl("3.2.3", "Portuguese Customer Support (L1):", "Handling merchant onboarding, billing inquiries, and first-line Portuguese customer support in Brazil.")}
  {cl("3.2.4", "Web3 Isolation:", "BALLX's own Adapter 3.0.0 / BALLX Pay checks merchant token balances and emits only eligibility/discount tier signals to the Integration Plugin. Sell Tech never accesses Web3 RPC endpoints, wallets, or private keys.")}
  {cl("3.2.5", "Real-Time Transparency Panel:", "Providing Sell Tech restricted read-only access to the BALLX Repasse Sell Tech screen displaying Active Merchants, plan pricing, AI packs, gross BRL revenue, FX calculations, and monthly transfer status.")}

  <h3 class="sub">3.3 Single-Door Security &amp; Restricted WordPress Access</h3>
  <p class="p">All communication between ballx.store and WatBot shall occur exclusively over HTTPS using authenticated REST APIs, per-environment API keys, Idempotency-Key deduplication, and HMAC-SHA256 signed webhooks. Neither Party shall receive direct database credentials to the other Party&rsquo;s production database. BALLX shall grant Sell Tech a restricted WordPress user account scoped solely to integration development and transparency viewing (never full site Administrator access). BALLX Store order/raffle lookups exposed to the WatBot bot shall remain strictly phone-verified to the active WhatsApp sender.</p>

  <h3 class="sub">3.4 Access and Changes to BALLX Plugins</h3>
  <p class="p">(a) Sell Tech shall list in Schedule B all access it needs to build and maintain the BALLX WatBot Connect (restricted WordPress user on staging/production, API keys, and webhook endpoints). Any new access shall only be granted upon written request. (b) Any change to existing BALLX plugins (such as Parceiros, Sócio, Rifa, Adapter, and BALLX Pay) to support WatBot may only be made with BALLX&rsquo;s written authorization (by email or WhatsApp) or by a member of the BALLX team. (c) The BALLX WatBot Connect is delivered and maintained by Sell Tech as the connector of its product, and its source code shall be included in every backup package (Section 11.1) and in the licenses under Sections 9.2 and 10.1.</p>

  <h2 class="article"><span>ARTICLE 4</span>PRICING, REVENUE SHARE &amp; AI ADD-ON ECONOMICS</h2>
  {cl("4.1", "35% / 65% Gross Revenue Share:", "Across all subscription plans and AI Add-On Packs sold by BALLX, Sell Tech shall receive thirty-five percent (35%) and BALLX shall retain sixty-five percent (65%) of Gross Collected Revenue actually paid by each Active Merchant (whether at Founder's price, token-discounted price, or full panel price).")}
  {cl("4.2", "Subscription Pricing Tiers:", "(a) Founder's Plan: BRL 149.00/month (R$ 52.15 Sell Tech / R$ 96.85 BALLX), capped at the first 30 to 50 early merchants and locked in for them while their subscription remains active; (b) Post-Traction Standard Pricing: Panel list price of BRL 499.00 to BRL 599.00/month, with BALLX token-holder discounts permitted down to a minimum price floor of BRL 299.00/month.")}
  {cl("4.3", "AI Add-On Packs & 40% Maximum Discount Cap:", "Additional monthly AI reply bundles (+1,000 for R$ 39; +2,000 for R$ 69; +3,000 for R$ 99; +10,000 for R$ 249) carry no rollover beyond the active billing month and support optional automatic top-up upon reaching 90% usage. Token-holder discounts on AI Add-On Packs are capped at forty percent (40%) off list price.")}
  {cl("4.4", "BALLX Token-Holder Welcome Pack:", "Eligible merchants holding BALLX tokens receive a one-time +2,000 AI reply Welcome Pack funded by BALLX. BALLX shall credit Sell Tech a fixed commission of BRL 24.15 (35% of the R$ 69 pack price) per activated Welcome Pack.")}
  {cl("4.5", "Meta Messaging Fees:", "Direct Meta WhatsApp messaging costs (e.g., Marketing or Utility templates outside Meta's free 24-hour customer-service window) are paid directly by the merchant to Meta (or billed at exact cost pass-through) and do not enter Gross Collected Revenue or reduce Sell Tech's 35% share.")}
  {cl("4.6", "Non-Payment Grace Period & Data Preservation:", "Unpaid renewals enter a five (5) calendar day grace period before BALLX suspends the workspace via API. Suspended workspaces cease active messaging/AI replies while preserving historical data and allowing merchant CSV/JSON export.")}

  <h2 class="article"><span>ARTICLE 5</span>RECONCILIATION, INVOICING &amp; MONTHLY PAYOUTS</h2>
  {cl("5.1", "Monthly Reconciliation & Invoice (By the 5th):", "Within five (5) calendar days following the close of each calendar month, BALLX's Transparency Panel shall finalize the monthly statement of Gross Collected Revenue, refunds, Welcome Packs, and Sell Tech's 35% total in BRL. Sell Tech shall verify the figures and issue a commercial export invoice in USD to BALLX.")}
  {cl("5.2", "Foreign Exchange Benchmark:", "Monthly BRL totals shall be converted to USD using the official Central Bank of Brazil (Banco Central do Brasil) PTAX closing sell rate on the last business day of the applicable billing month (or the agreed Wise mid-market rate if settled via bank/Wise transfer).")}
  {cl("5.3", "Settlement Deadline & Payment Method (By the 10th):", "BALLX shall remit Sell Tech's full monthly share on or before the tenth (10th) calendar day of each month via USDT (Polygon, TRC-20, or ERC-20 network, to Sell Tech's designated wallet in Schedule C) or, at Sell Tech's written request, via Wise Business / SWIFT bank transfer to Sell Tech's Indian bank account.")}
  {cl("5.4", "Late Payment Cure:", "If any undisputed monthly payout is delayed beyond the 10th, Sell Tech shall provide written notice with a seven (7) business day cure period before exercising suspension or contractual remedies.")}

  <h2 class="article"><span>ARTICLE 6</span>INTELLECTUAL PROPERTY &amp; DATA OWNERSHIP</h2>
  {cl("6.1", "Sell Tech Intellectual Property:", "All worldwide right, title, and interest in WatBot (source code, architecture, UI, AI orchestration, branding, trademarks, and all future enhancements) remain exclusively with Sell Tech IND. Productions. No rights are transferred except as expressly stated under a verified Continuity Trigger or completed Exit Buyout.")}
  {cl("6.2", "BALLX Intellectual Property:", "All worldwide right, title, and interest in ballx.store, BALLX trademarks, BALLX token/Web3 smart contracts, Adapter 3.0.0, BALLX Pay, and BALLX's existing plugins (including BALLX Parceiros, BALLX Sócio, and BALLX Rifa) remain exclusively with BALLX.")}
  {cl("6.3", "Merchant & Lead Data Ownership:", "All merchant profiles, customer contacts, leads, and WhatsApp conversation records belong to the respective merchants and BALLX. WatBot shall preserve full self-service and API export capability (CSV/JSON) at all times.")}

  <h2 class="article"><span>ARTICLE 7</span>DATA PROTECTION (LGPD) &amp; SECURITY</h2>
  <p class="p">Both Parties shall process merchant and end-customer personal data solely as required to deliver the service and in compliance with Brazil&rsquo;s Lei Geral de Proteção de Dados (LGPD &mdash; Law No. 13.709/2018) and applicable Indian data protection laws. BALLX acts as primary controller toward Brazilian merchants and their end customers; Sell Tech acts as technical processor within the WatBot infrastructure. Credentials and tokens shall remain encrypted at rest (AES-256-GCM) and excluded from logs.</p>

  <h2 class="article"><span>ARTICLE 8</span>CONFIDENTIALITY &amp; REFERENCE CODE PROTECTION</h2>
  <p class="p">Each Party shall keep strictly confidential all non-public technical and business information disclosed by the other Party, explicitly including the source code and documentation of BALLX Parceiros, BALLX Sócio, and BALLX Rifa, WatBot source code and backup packages, API secrets, pricing economics, and merchant lists. Confidential information shall be used solely to perform this Agreement and restricted to personnel with a strict need to know. Confidentiality of source code and backup packages survives termination of this Agreement with no time limit; all other confidentiality obligations survive for three (3) years after termination.</p>

  <h2 class="article"><span>ARTICLE 9</span>TERM, ZERO-SALES EXIT &amp; VOLUNTARY EXIT BUYOUT</h2>
  {cl("9.1", "Term & Zero-Sales Termination:", "This Agreement commences on the Effective Date and continues indefinitely until terminated. At any time while there are zero (0) active paying WatBot merchants onboarded through BALLX, either Party may terminate this Agreement upon fifteen (15) days' written notice with zero buyout fee, penalty, or ongoing liability to either side.")}
  {cl("9.2", "Voluntary Exit by Sell Tech (With Active Paying Subscribers):", "If Sell Tech voluntarily elects to cease operating WatBot for BALLX while Active Merchants exist, Sell Tech guarantees service continuity by granting BALLX a perpetual, non-exclusive, non-transferable, royalty-free white-label license to deploy and operate the WatBot software (including the BALLX WatBot Connect) solely for serving active and future BALLX merchants in Brazil (without the right to resell WatBot as a competing standalone SaaS outside BALLX).")}
  {cl("9.3", "Voluntary Exit Buyout Price & Payment Schedule:", "In exchange for the license under Section 9.2, BALLX shall pay Sell Tech a buyout price equal to twelve (12) times Sell Tech's average monthly 35% revenue share over the preceding twelve (12) months (or the average over all full operating months if active for fewer than 12 months), subject to a minimum of USD 5,000 to cover setup and handover engineering. The buyout total shall be paid in twelve (12) equal monthly installments. Upon completion, the Parties may sign an optional technical support retainer.")}

  <h2 class="article"><span>ARTICLE 10</span>COMPANY CLOSURE, 5% LIFETIME ROYALTY &amp; BENEFICIARIES</h2>
  {cl("10.1", "If Sell Tech Permanently Closes:", "If Sell Tech permanently ceases business operations for any reason, Sell Tech shall promptly release and deliver the complete WatBot white-label license (including the BALLX WatBot Connect) and the backup package to BALLX with zero upfront buyout fee so BALLX merchants experience no disruption. In recognition of Sell Tech's creation of WatBot, BALLX (or its continuing operator) shall pay Sell Tech — or Sell Tech's designated Beneficiary/heirs listed in Schedule C — five percent (5%) of gross revenue from all BALLX merchants using the platform, for life.")}
  {cl("10.2", "If BALLX Permanently Closes:", "If BALLX permanently ceases business operations for any reason, BALLX shall cooperate in transitioning its active Brazilian WatBot merchants directly to Sell Tech (subject to merchant consent). In recognition of BALLX's market creation, Sell Tech shall pay BALLX — or BALLX's designated Beneficiary/heirs listed in Schedule C — five percent (5%) of gross revenue collected from those transitioned Brazilian merchants, for life.")}
  {cl("10.3", "Successors, Heirs & Beneficiary Designation:", "Because a dissolved company cannot hold active bank/crypto accounts, each Party designates an individual Beneficiary (with succession passing to lawful heirs) in Schedule C, which may be updated at any time by signed written notice.")}
  {cl("10.4", "Optional Mutual 36× Royalty Buyout:", "At any time after a 5% lifetime royalty takes effect under Section 10.1 or 10.2, the paying Party may offer to buy out the ongoing 5% royalty in a single payment equal to thirty-six (36) times the average monthly 5% royalty over the preceding twelve (12) months. Such buyout requires the written agreement of both sides (or the designated Beneficiary).")}

  <h2 class="article"><span>ARTICLE 11</span>SERVICE CONTINUITY PROTECTIONS &amp; BACKUP</h2>
  <h3 class="sub">11.1 Monthly Encrypted Backup and Split Key</h3>
  {backup_subs_html}
  {cl("11.2", "Continuity Triggers & Fair Cure Process:", "A Continuity Trigger occurs only if: (a) Sell Tech permanently closes operations; (b) Sell Tech fails to respond to all official support communications (email + WhatsApp) for fifteen (15) consecutive calendar days AND fails to respond within an additional fifteen (15) calendar day formal written Cure Notice referencing this clause (30-day abandonment safeguard); or (c) a critical system-wide outage solely caused by WatBot leaves the platform completely down with zero active engineering remediation for seventy-two (72) consecutive hours. Upon a verified Continuity Trigger, Section 10.1 (white-label handover + 5% lifetime creator share) shall apply.")}
  {cl("11.3", "Third-Party Outage Exclusion:", "Service disruptions, messaging blocks, WABA bans, API breaking changes, or downtime attributable to Third-Party Outages are excluded from Continuity Triggers and SLA breach calculations, provided Sell Tech communicates promptly and takes reasonable recovery steps.")}
  {cl("11.4", "WhatsApp Number Migration Cooperation:", "Upon any Voluntary Exit (Article 9) or Continuity Trigger / Closure (Articles 10–11), Sell Tech shall provide full technical cooperation to migrate Active Merchants' WhatsApp Business Accounts (WABAs) and phone numbers cleanly to BALLX's own Meta Tech Provider / Business Manager setup without unnecessary disconnection.")}

  <h2 class="article"><span>ARTICLE 12</span>INDEPENDENT CONTRACTORS &amp; NO PERMANENT ESTABLISHMENT</h2>
  <p class="p">The Parties are independent contractors. Nothing in this Agreement creates an employment relationship, agency, partnership-at-law, fiduciary entity, or tax permanent establishment for Sell Tech in Brazil or for BALLX in India. Neither Party may bind the other or incur obligations on the other&rsquo;s behalf without prior written consent.</p>

  <h2 class="article"><span>ARTICLE 13</span>LIMITATION OF LIABILITY &amp; FORCE MAJEURE</h2>
  <p class="p">Neither Party shall be liable for indirect damages or lost profits, and each Party&rsquo;s total liability is capped at the greater of (a) the 35% revenue share received by Sell Tech in the twelve (12) months before the claim and (b) USD 5,000. This cap does not apply to: (i) amounts due and unpaid (revenue share, buyout installments, 5% lifetime share, or 30% referral share); (ii) breach of confidentiality (Article 8) or misuse of the other Party&rsquo;s source code; (iii) personal data breaches caused by that Party (LGPD); (iv) breach of continuity obligations (backup, license handover, and number migration under Articles 9, 10, and 11); and (v) fraud or willful misconduct. Neither Party is liable for delays caused by force majeure events beyond reasonable control.</p>

  <h2 class="article"><span>ARTICLE 14</span>GOVERNING LAW, DISPUTE RESOLUTION &amp; LANGUAGE</h2>
  <p class="p">This Agreement is governed by the laws of Brazil. The Parties shall first try to resolve any dispute through direct founder-level negotiation for thirty (30) days after written notice. If not resolved, the dispute shall be finally settled by confidential online arbitration, in English, with a sole arbitrator, under the UNCITRAL Arbitration Rules, seated in Campinas/SP, Brazil (under the Brazilian Arbitration Law, Law No. 9,307/1996) or, if Sell Tech prefers a neutral venue, seated in Singapore. In both cases, Brazilian law governs. Urgent measures may be requested from the courts of Campinas/SP. This Agreement is executed in English; any Portuguese translation is for convenience only, and the English text governs in case of conflict.</p>

  <h2 class="article"><span>ARTICLE 15</span>ELECTRONIC EXECUTION &amp; MISCELLANEOUS</h2>
  <p class="p">This Agreement constitutes the entire agreement between the Parties regarding WatBot commercialization in Brazil and supersedes all prior discussions. Amendments must be in writing and signed by both Parties. This Agreement shall be executed electronically through the ZapSign platform (or another platform agreed by both Parties), valid under India&rsquo;s Information Technology Act, 2000 and Brazil&rsquo;s Law No. 14.063/2020, each signed copy constituting an original.</p>

  <div class="page-break"></div>

  <h2 class="article"><span>SCHEDULE A</span>COMMERCIAL PRICING, REVENUE SPLIT &amp; AI PACK SCHEDULE</h2>
  {render_table_html(["Product / Tier", "Merchant Price", "Sell Tech (35%)", "BALLX (65%)", "Notes / Caps"], SCHEDULE_A_ROWS, [25, 18, 15, 15, 27])}

  <h2 class="article"><span>SCHEDULE B</span>TECHNICAL INTEGRATION, API CONTRACT &amp; SLA</h2>
  {render_table_html(["Integration Component", "Agreed Specification"], SCHEDULE_B_ROWS, [28, 72])}

  <h2 class="article"><span>SCHEDULE C</span>LEGAL DETAILS, PAYOUT COORDINATES &amp; BENEFICIARIES</h2>
  {render_table_html(["Field", "Sell Tech IND. Productions (Party A)", "BALLX (Party B)"], SCHEDULE_C_ROWS, [24, 38, 38])}

  <h2 class="article"><span>SCHEDULE D</span>FUTURE CUSTOM PROJECT COLLABORATION (30% PARTNER SHARE)</h2>
  <p class="p">By initialing this Schedule D below (or executing a separate Project Referral Addendum), the Parties confirm the framework for commercial opportunities beyond WatBot &mdash; including custom Web3/token/staking portals, Flutter iOS/Android or club fan apps, custom e-commerce storefronts, ERP/CRM systems, bespoke AI copilots, and gamified brand activations:</p>
  {cl("D.1", "Referral & Co-Delivery Flow:", "When BALLX introduces or co-initiates a client, brand, club, sponsor, or merchant project for custom development by Sell Tech, Sell Tech prepares the technical architecture, scope, and fixed project valuation within 48–72 hours and assumes 100% of engineering, UI/UX, QA, and cloud delivery.")}
  {cl("D.2", "30% Project Valuation Commission:", "In consideration of BALLX's origination and commercial relationship, Sell Tech shall pay BALLX thirty percent (30%) of the total net collected project valuation (for example, USD 3,000 on a USD 10,000 project, or USD 15,000 on a USD 50,000 project), remitted pro-rata as client milestone payments are received by Sell Tech.")}
  {cl("D.3", "Activation:", "Initialed to include Schedule D in this Agreement:  Sell Tech: ___________    BALLX: ___________  (Or leave blank to execute separately per project).")}

  <div class="exec-block">
    <h2 class="article"><span>EXECUTION</span>IN WITNESS WHEREOF</h2>
    <p class="p">The Parties have caused this Strategic Technology &amp; Commercial Partnership Agreement to be duly executed by their respective authorized representatives as of the Effective Date.</p>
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
            <strong>Date:</strong> December 17, 2026
          </td>
          <td class="sig-box">
            Signature: _________________________________<br/><br/>
            <strong>Name:</strong> Thiago Henrique Tavares da Silveira<br/>
            <strong>Title:</strong> Founder, BALLX (64.230.868 THIAGO HENRIQUE TAVARES DA SILVEIRA)<br/>
            <strong>CNPJ:</strong> 64.230.868/0001-60 &nbsp;|&nbsp; <strong>CPF:</strong> 332.698.258-54<br/>
            <strong>Location:</strong> Campinas/SP, Brazil<br/>
            <strong>Date:</strong> December 17, 2026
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
        '<div style="width:100%;font-family:Consolas,monospace;font-size:7.5pt;color:#646275;'
        'padding:0 18mm;display:flex;justify-content:flex-end;border-bottom:1px solid #D8D6E6;padding-bottom:3px;">'
        'STRATEGIC PARTNERSHIP AGREEMENT &nbsp;|&nbsp; SELL TECH IND. PRODUCTIONS &times; BALLX (WATBOT)'
        '</div>'
    )
    footer_tpl = (
        '<div style="width:100%;font-family:Segoe UI,sans-serif;font-size:8pt;color:#646275;'
        'padding:3px 18mm 0;display:flex;justify-content:space-between;border-top:1px solid #D8D6E6;">'
        '<span>CONFIDENTIAL &mdash; FINAL EXECUTION AGREEMENT (DECEMBER 17, 2026)</span>'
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
                margin={"top": "20mm", "bottom": "20mm", "left": "18mm", "right": "18mm"},
            )
            page.close()
        finally:
            browser.close()
    print(f"Saved PDF  -> {OUT_PDF}")


if __name__ == "__main__":
    build_docx()
    build_pdf()
