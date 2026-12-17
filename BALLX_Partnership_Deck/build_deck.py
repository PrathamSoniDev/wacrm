"""
Build the executive 12-slide Sell Tech IND. Productions x BALLX
Strategic Partnership Meeting PowerPoint presentation.

Usage:
    python BALLX_Partnership_Deck/build_deck.py
"""

from pathlib import Path
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

# ---------------------------------------------------------------------------
# Paths & Brand Assets
# ---------------------------------------------------------------------------
ROOT_DIR = Path(__file__).resolve().parent.parent
DECK_DIR = Path(__file__).resolve().parent
ASSETS_DIR = DECK_DIR / "assets"

SELLTECH_LOGO = ASSETS_DIR / "selltech-logo.png"
FOUNDER_PORTRAIT = ASSETS_DIR / "founder-pratham-circle.png"
WATBOT_LOGO_LIGHT = ROOT_DIR / "public" / "brand" / "watbot-logo.png"
WATBOT_LOGO_DARK = (
    ROOT_DIR
    / "WatBot_Promotional_Video"
    / "WatBot_Promotional_Video_Project"
    / "assets"
    / "brand"
    / "watbot-logo-dark.png"
)
WATBOT_ICON = ROOT_DIR / "public" / "brand" / "watbot-icon-512.png"
OUT_PPTX = DECK_DIR / "SellTech_x_BALLX_Partnership_Meeting_Deck.pptx"

# ---------------------------------------------------------------------------
# Design Tokens (Unified Sell Tech Indigo + WatBot Emerald + BALLX Gold)
# ---------------------------------------------------------------------------
SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)

FONT_UI = "Segoe UI"
FONT_MONO = "Consolas"

# Surfaces & Inks
C_DARK_BG = RGBColor(0x15, 0x12, 0x25)
C_DARK_CARD = RGBColor(0x1F, 0x1B, 0x36)
C_DARK_CARD_ALT = RGBColor(0x24, 0x1E, 0x42)
C_DARK_BORDER = RGBColor(0x38, 0x30, 0x62)
C_LAVENDER = RGBColor(0xC8, 0xC0, 0xF5)

C_LIGHT_BG = RGBColor(0xF4, 0xF6, 0xF6)
C_WHITE = RGBColor(0xFF, 0xFF, 0xFF)
C_BORDER = RGBColor(0xE0, 0xE2, 0xEC)

C_INK = RGBColor(0x15, 0x12, 0x25)
C_INK_SEC = RGBColor(0x4F, 0x4D, 0x61)
C_INK_MUTED = RGBColor(0x7A, 0x78, 0x8A)

# Brand Accents
C_INDIGO = RGBColor(0x68, 0x45, 0xE3)
C_INDIGO_TINT = RGBColor(0xF0, 0xED, 0xFE)
C_INDIGO_BORDER = RGBColor(0xDC, 0xD4, 0xFA)

C_EMERALD = RGBColor(0x15, 0x80, 0x3D)
C_EMERALD_BRIGHT = RGBColor(0x22, 0xC5, 0x5E)
C_EMERALD_TINT = RGBColor(0xEA, 0xF9, 0xEF)
C_EMERALD_BORDER = RGBColor(0xBB, 0xF7, 0xD0)

C_GOLD = RGBColor(0xB4, 0x7B, 0x00)
C_GOLD_BRIGHT = RGBColor(0xF5, 0xB7, 0x00)
C_GOLD_TINT = RGBColor(0xFE, 0xF8, 0xE1)
C_GOLD_BORDER = RGBColor(0xFD, 0xE6, 0x8A)


# ---------------------------------------------------------------------------
# Low-Level Helpers
# ---------------------------------------------------------------------------
def set_slide_bg(slide, color: RGBColor):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(
    slide,
    x: float,
    y: float,
    w: float,
    h: float,
    fill_color: RGBColor | None = None,
    border_color: RGBColor | None = None,
    border_width: float = 1.0,
    rounded: bool = False,
    radius_ratio: float | None = None,
):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(shape_type, Inches(x), Inches(y), Inches(w), Inches(h))
    if rounded and radius_ratio is not None:
        shp.adjustments[0] = radius_ratio
    shp.shadow.inherit = False
    if fill_color is not None:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill_color
    else:
        shp.fill.background()
    if border_color is not None:
        shp.line.color.rgb = border_color
        shp.line.width = Pt(border_width)
    else:
        shp.line.fill.background()
    return shp


def add_card(
    slide,
    x: float,
    y: float,
    w: float,
    h: float,
    accent_color: RGBColor | None = None,
    bg_color: RGBColor = C_WHITE,
    border_color: RGBColor = C_BORDER,
    accent_h: float = 0.055,
    rounded: bool = True,
):
    card = add_rect(
        slide,
        x,
        y,
        w,
        h,
        fill_color=bg_color,
        border_color=border_color,
        border_width=1.0,
        rounded=rounded,
        radius_ratio=0.04 if rounded else None,
    )
    if accent_color is not None:
        add_rect(
            slide,
            x + 0.08,
            y,
            w - 0.16,
            accent_h,
            fill_color=accent_color,
            border_color=None,
            rounded=False,
        )
    return card


def add_textbox(
    slide,
    x: float,
    y: float,
    w: float,
    h: float,
    text: str = "",
    font_size: int = 12,
    bold: bool = False,
    italic: bool = False,
    color: RGBColor = C_INK,
    font_name: str = FONT_UI,
    align: PP_ALIGN = PP_ALIGN.LEFT,
    valign: MSO_ANCHOR = MSO_ANCHOR.TOP,
    margin_lr: float = 0.04,
    margin_tb: float = 0.02,
    line_spacing: float = 1.15,
):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Inches(margin_lr)
    tf.margin_right = Inches(margin_lr)
    tf.margin_top = Inches(margin_tb)
    tf.margin_bottom = Inches(margin_tb)
    if text:
        p = tf.paragraphs[0]
        p.alignment = align
        p.line_spacing = line_spacing
        r = p.add_run()
        r.text = text
        r.font.name = font_name
        r.font.size = Pt(font_size)
        r.font.bold = bold
        r.font.italic = italic
        r.font.color.rgb = color
    return tb


def add_runs(
    p,
    segments: list[tuple[str, int, bool, RGBColor, str]],
    align: PP_ALIGN = PP_ALIGN.LEFT,
    line_spacing: float = 1.18,
    space_after: int = 4,
):
    p.alignment = align
    p.line_spacing = line_spacing
    p.space_after = Pt(space_after)
    for text, size, bold, color, fname in segments:
        r = p.add_run()
        r.text = text
        r.font.name = fname
        r.font.size = Pt(size)
        r.font.bold = bold
        r.font.color.rgb = color


def add_bullets(
    slide,
    x: float,
    y: float,
    w: float,
    h: float,
    items: list[tuple[str, str]],
    bullet_char: str = "•  ",
    bullet_color: RGBColor = C_INDIGO,
    lead_color: RGBColor = C_INK,
    body_color: RGBColor = C_INK_SEC,
    font_size: int = 11,
    space_after: int = 6,
    line_spacing: float = 1.15,
):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.02)
    tf.margin_right = Inches(0.02)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    for idx, (lead, rest) in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        segs = [(bullet_char, font_size, True, bullet_color, FONT_UI)]
        if lead:
            segs.append((lead + (" " if rest else ""), font_size, True, lead_color, FONT_UI))
        if rest:
            segs.append((rest, font_size, False, body_color, FONT_UI))
        add_runs(p, segs, line_spacing=line_spacing, space_after=space_after)
    return tb


def add_pill(
    slide,
    x: float,
    y: float,
    w: float,
    h: float,
    text: str,
    fill_color: RGBColor,
    text_color: RGBColor,
    border_color: RGBColor | None = None,
    font_size: int = 9,
    font_name: str = FONT_MONO,
    bold: bool = True,
):
    shp = add_rect(
        slide,
        x,
        y,
        w,
        h,
        fill_color=fill_color,
        border_color=border_color,
        border_width=0.9,
        rounded=True,
        radius_ratio=0.45,
    )
    tf = shp.text_frame
    tf.word_wrap = False
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf.margin_left = Inches(0.06)
    tf.margin_right = Inches(0.06)
    tf.margin_top = Inches(0.01)
    tf.margin_bottom = Inches(0.01)
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = text
    r.font.name = font_name
    r.font.size = Pt(font_size)
    r.font.bold = bold
    r.font.color.rgb = text_color
    return shp


def add_slide_chrome(
    slide,
    kicker: str,
    title: str,
    subtitle: str,
    slide_num: int,
    total_slides: int = 12,
    kicker_fill: RGBColor = C_INDIGO_TINT,
    kicker_text: RGBColor = C_INDIGO,
    kicker_border: RGBColor = C_INDIGO_BORDER,
):
    set_slide_bg(slide, C_LIGHT_BG)
    # Kicker pill
    pill_w = max(2.2, len(kicker) * 0.088 + 0.35)
    add_pill(
        slide,
        0.55,
        0.34,
        pill_w,
        0.27,
        kicker,
        fill_color=kicker_fill,
        text_color=kicker_text,
        border_color=kicker_border,
        font_size=9,
    )
    # Title & subtitle
    add_textbox(
        slide,
        0.55,
        0.65,
        11.2,
        0.46,
        title,
        font_size=24,
        bold=True,
        color=C_INK,
        margin_lr=0.0,
        margin_tb=0.0,
    )
    add_textbox(
        slide,
        0.55,
        1.10,
        11.2,
        0.30,
        subtitle,
        font_size=12,
        bold=False,
        color=C_INK_SEC,
        margin_lr=0.0,
        margin_tb=0.0,
    )
    # Top-right subtle brand badge
    badge = add_rect(
        slide,
        12.16,
        0.34,
        0.62,
        0.62,
        fill_color=C_WHITE,
        border_color=C_BORDER,
        border_width=1.0,
        rounded=True,
        radius_ratio=0.18,
    )
    _ = badge
    slide.shapes.add_picture(
        str(SELLTECH_LOGO), Inches(12.22), Inches(0.40), width=Inches(0.50), height=Inches(0.50)
    )
    # Footer hairline & labels
    add_rect(slide, 0.55, 6.96, 12.23, 0.012, fill_color=C_BORDER)
    add_textbox(
        slide,
        0.55,
        7.02,
        9.0,
        0.28,
        "Sell Tech IND. Productions  ×  BALLX   |   Strategic Partnership Meeting  •  Dec 16, 2026",
        font_size=9,
        color=C_INK_MUTED,
        margin_lr=0.0,
        margin_tb=0.0,
    )
    add_textbox(
        slide,
        11.5,
        7.02,
        1.28,
        0.28,
        f"{slide_num:02d} / {total_slides:02d}",
        font_size=9.5,
        bold=True,
        color=C_INDIGO,
        font_name=FONT_MONO,
        align=PP_ALIGN.RIGHT,
        margin_lr=0.0,
        margin_tb=0.0,
    )


def style_table_cell(
    cell,
    text: str,
    fill_color: RGBColor,
    text_color: RGBColor = C_INK,
    font_size: int = 10.5,
    bold: bool = False,
    align: PP_ALIGN = PP_ALIGN.LEFT,
    font_name: str = FONT_UI,
):
    cell.fill.solid()
    cell.fill.fore_color.rgb = fill_color
    cell.vertical_anchor = MSO_ANCHOR.MIDDLE
    cell.margin_left = Inches(0.10)
    cell.margin_right = Inches(0.10)
    cell.margin_top = Inches(0.06)
    cell.margin_bottom = Inches(0.06)
    tf = cell.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.alignment = align
    r = p.add_run()
    r.text = text
    r.font.name = font_name
    r.font.size = Pt(font_size)
    r.font.bold = bold
    r.font.color.rgb = text_color


# ---------------------------------------------------------------------------
# Slide Builders (1 to 12)
# ---------------------------------------------------------------------------
def build_slide_01(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    set_slide_bg(slide, C_DARK_BG)

    # Subtle geometric accent bars at top & side
    add_rect(slide, 0.0, 0.0, 13.333, 0.07, fill_color=C_INDIGO)
    add_rect(slide, 4.44, 0.0, 4.44, 0.07, fill_color=C_EMERALD_BRIGHT)
    add_rect(slide, 8.88, 0.0, 4.453, 0.07, fill_color=C_GOLD_BRIGHT)

    # Top meeting badge
    add_pill(
        slide,
        0.65,
        0.48,
        4.65,
        0.32,
        "STRATEGIC PARTNERSHIP MEETING  •  DEC 16, 2026",
        fill_color=C_DARK_CARD_ALT,
        text_color=C_LAVENDER,
        border_color=C_DARK_BORDER,
        font_size=9.5,
    )

    # Top-right WatBot dark logo + Sell Tech crisp badge
    st_badge = add_rect(
        slide,
        9.45,
        0.42,
        0.74,
        0.74,
        fill_color=C_WHITE,
        border_color=C_DARK_BORDER,
        border_width=1.0,
        rounded=True,
        radius_ratio=0.18,
    )
    _ = st_badge
    slide.shapes.add_picture(
        str(SELLTECH_LOGO), Inches(9.52), Inches(0.49), width=Inches(0.60), height=Inches(0.60)
    )
    add_textbox(
        slide,
        10.22,
        0.58,
        0.35,
        0.40,
        "×",
        font_size=20,
        bold=True,
        color=C_GOLD_BRIGHT,
        align=PP_ALIGN.CENTER,
        valign=MSO_ANCHOR.MIDDLE,
    )
    # WatBot dark logo 799x284 -> ratio 2.8134; height 0.74 -> width 2.08
    slide.shapes.add_picture(
        str(WATBOT_LOGO_DARK), Inches(10.60), Inches(0.42), width=Inches(2.08), height=Inches(0.74)
    )

    # Brand lockup line
    add_textbox(
        slide,
        0.65,
        1.48,
        12.0,
        0.38,
        "SELL TECH IND. PRODUCTIONS   ×   BALLX (BRAZIL)",
        font_size=14,
        bold=True,
        color=C_GOLD_BRIGHT,
        font_name=FONT_MONO,
        margin_lr=0.0,
    )

    # Hero Headline
    add_textbox(
        slide,
        0.65,
        1.92,
        11.8,
        1.45,
        "WatBot for Brazil &\nLong-Term Technology Alliance",
        font_size=40,
        bold=True,
        color=C_WHITE,
        margin_lr=0.0,
        line_spacing=1.10,
    )

    # Hero Subtitle
    add_textbox(
        slide,
        0.65,
        3.48,
        10.8,
        0.68,
        "Finalizing our 35% / 65% WatBot commercialization, service continuity safeguards, 6-week Brazil rollout, and a multi-vertical collaboration with 30% partner valuation share.",
        font_size=15,
        color=C_LAVENDER,
        margin_lr=0.0,
        line_spacing=1.28,
    )

    # Three Pillar KPI Cards
    cards = [
        (
            "35% / 65%",
            "WATBOT GROSS REVENUE SPLIT",
            "Full WatBot CRM (" '"Pro BALLX"' ") with Founder's Plan at R$ 149/mo and AI add-on packs.",
            C_EMERALD_BRIGHT,
        ),
        (
            "6 WEEKS",
            "PHASE 0 TEST TO LAUNCH",
            "BALLX Store internal lead-capture live in 3–5 days; Meta Embedded Signup in Phase 2.",
            C_GOLD_BRIGHT,
        ),
        (
            "30% SHARE",
            "FUTURE PROJECT VALUATION",
            "Beyond WatBot: BALLX earns 30% of project valuation on referred Web3, Mobile, AI & Web builds.",
            C_INDIGO,
        ),
    ]
    for i, (metric, label, desc, accent) in enumerate(cards):
        cx = 0.65 + i * 4.08
        add_card(
            slide,
            cx,
            4.55,
            3.88,
            1.88,
            accent_color=accent,
            bg_color=C_DARK_CARD,
            border_color=C_DARK_BORDER,
            accent_h=0.06,
        )
        add_textbox(
            slide, cx + 0.22, 4.72, 3.44, 0.48, metric, font_size=26, bold=True, color=accent, margin_lr=0.0
        )
        add_textbox(
            slide,
            cx + 0.22,
            5.22,
            3.44,
            0.26,
            label,
            font_size=9.5,
            bold=True,
            color=C_WHITE,
            font_name=FONT_MONO,
            margin_lr=0.0,
        )
        add_textbox(
            slide,
            cx + 0.22,
            5.52,
            3.44,
            0.78,
            desc,
            font_size=10.5,
            color=C_LAVENDER,
            margin_lr=0.0,
            line_spacing=1.20,
        )

    # Bottom Presenter Strip
    add_rect(slide, 0.65, 6.72, 12.03, 0.015, fill_color=C_DARK_BORDER)
    add_textbox(
        slide,
        0.65,
        6.82,
        8.5,
        0.34,
        "Pratham Soni (Founder & CEO, Sell Tech IND. Productions)   ×   Thiago Henrique (Founder, BALLX)",
        font_size=11,
        bold=True,
        color=C_WHITE,
        margin_lr=0.0,
    )
    add_textbox(
        slide,
        9.3,
        6.82,
        3.38,
        0.34,
        "8:00 PM IST  |  11:30 AM Brasília",
        font_size=10.5,
        bold=True,
        color=C_EMERALD_BRIGHT,
        font_name=FONT_MONO,
        align=PP_ALIGN.RIGHT,
        margin_lr=0.0,
    )


def build_slide_02(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_slide_chrome(
        slide,
        "01 / COMPANY OVERVIEW",
        "About Sell Tech IND. Productions",
        "Full-lifecycle software engineering, AI automation, and Web3 studio powering WatBot from Jaipur, India.",
        2,
    )

    # Left Column: Founder Profile Card
    add_card(slide, 0.55, 1.56, 4.75, 5.18, accent_color=C_INDIGO)
    slide.shapes.add_picture(
        str(FOUNDER_PORTRAIT), Inches(0.80), Inches(1.80), width=Inches(1.38), height=Inches(1.38)
    )
    add_textbox(
        slide,
        2.32,
        1.86,
        2.80,
        0.36,
        "Pratham Soni",
        font_size=19,
        bold=True,
        color=C_INK,
        margin_lr=0.0,
    )
    add_textbox(
        slide,
        2.32,
        2.22,
        2.80,
        0.48,
        "Founder & CEO\nPrincipal Engineer & Architect",
        font_size=11,
        bold=True,
        color=C_INDIGO,
        margin_lr=0.0,
        line_spacing=1.20,
    )
    add_pill(
        slide,
        2.32,
        2.78,
        2.15,
        0.26,
        "JAIPUR, INDIA  •  EST. 2021",
        fill_color=C_INDIGO_TINT,
        text_color=C_INDIGO,
        border_color=C_INDIGO_BORDER,
        font_size=8.5,
    )

    # Quote box
    add_rect(
        slide,
        0.80,
        3.38,
        4.25,
        1.10,
        fill_color=C_INDIGO_TINT,
        border_color=C_INDIGO_BORDER,
        rounded=True,
        radius_ratio=0.08,
    )
    add_textbox(
        slide,
        0.95,
        3.48,
        3.95,
        0.90,
        '"Technology should not just solve today\'s problems — it should create new opportunities for tomorrow."',
        font_size=11.5,
        italic=True,
        bold=True,
        color=C_INK,
        margin_lr=0.0,
        line_spacing=1.25,
        valign=MSO_ANCHOR.MIDDLE,
    )

    # Studio details bullets
    add_bullets(
        slide,
        0.80,
        4.66,
        4.25,
        1.92,
        [
            ("Headquarters:", "Mansarovar, Jaipur, Rajasthan, India (founded 2021)."),
            ("Global Delivery:", "India, US, Canada, UAE, Australia — now expanding with BALLX to Brazil."),
            ("Engineering Model:", "Product architecture, UI/UX, full-stack, QA & cloud under one roof."),
            ("Direct Contact:", "info@selltechindproductions.in  |  +91 8107734889"),
        ],
        bullet_color=C_INDIGO,
        font_size=10.5,
        space_after=6,
    )

    # Right Column Top: 2x2 KPI Cards
    kpis = [
        ("2021", "YEAR FOUNDED", "Over 5 years building production SaaS, mobile & Web3 systems.", C_INDIGO),
        ("16", "ENGINEERING PRACTICES", "Web, Mobile, Flutter, AI, Automation, Blockchain, ERP/CRM & Games.", C_EMERALD),
        ("79+", "PORTFOLIO & CLIENT BUILDS", "13 Flagship case studies, 5 architecture blueprints & 61 archive builds.", C_GOLD),
        ("100%", "CLIENT IP OWNERSHIP", "Clean, modular codebases, automated QA & direct client ownership.", C_INDIGO),
    ]
    for idx, (val, lbl, sub, col) in enumerate(kpis):
        col_i = idx % 2
        row_i = idx // 2
        kx = 5.55 + col_i * 3.68
        ky = 1.56 + row_i * 1.66
        add_card(slide, kx, ky, 3.48, 1.48, accent_color=col)
        add_textbox(slide, kx + 0.22, ky + 0.14, 3.04, 0.48, val, font_size=28, bold=True, color=col, margin_lr=0.0)
        add_textbox(
            slide, kx + 0.22, ky + 0.62, 3.04, 0.24, lbl, font_size=9, bold=True, color=C_INK, font_name=FONT_MONO, margin_lr=0.0
        )
        add_textbox(
            slide, kx + 0.22, ky + 0.88, 3.04, 0.50, sub, font_size=10, color=C_INK_SEC, margin_lr=0.0, line_spacing=1.18
        )

    # Right Column Bottom: 7-Stage Delivery Lifecycle Card
    add_card(slide, 5.55, 4.92, 7.16, 1.82, accent_color=C_EMERALD)
    add_textbox(
        slide,
        5.77,
        5.08,
        6.7,
        0.28,
        "7-STAGE PRODUCTION DELIVERY LIFECYCLE",
        font_size=10,
        bold=True,
        color=C_EMERALD,
        font_name=FONT_MONO,
        margin_lr=0.0,
    )
    stages = ["1. Discover", "2. Architect", "3. UI / UX", "4. Build", "5. QA & Sec", "6. Deploy", "7. Scale"]
    for s_idx, st_name in enumerate(stages):
        sx = 5.77 + s_idx * 0.97
        add_pill(
            slide,
            sx,
            5.48,
            0.91,
            0.38,
            st_name,
            fill_color=C_EMERALD_TINT if s_idx % 2 == 0 else C_INDIGO_TINT,
            text_color=C_EMERALD if s_idx % 2 == 0 else C_INDIGO,
            border_color=C_EMERALD_BORDER if s_idx % 2 == 0 else C_INDIGO_BORDER,
            font_size=8.5,
            font_name=FONT_UI,
        )
    add_textbox(
        slide,
        5.77,
        6.02,
        6.72,
        0.58,
        "Website: selltechindproductions.in   •   GitHub: @selltechindproductions   •   X: @selltechind\nSingle accountable engineering partner — no outsourcing handoffs, fast iteration cycles.",
        font_size=10.5,
        color=C_INK_SEC,
        margin_lr=0.0,
        line_spacing=1.25,
    )


def build_slide_03(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_slide_chrome(
        slide,
        "02 / CAPABILITIES & PORTFOLIO",
        "16 Engineering Practices & Proven Track Record",
        "End-to-end delivery across SaaS, Mobile, Web3, E-Commerce, AI, and Enterprise systems — well beyond WatBot.",
        3,
    )

    domains = [
        (
            "WEB, SAAS & CLOUD PLATFORMS",
            "React, Next.js, TypeScript, Node.js, Python, Go, Supabase, PostgreSQL, AWS & Vercel.",
            "Highlights: Carzonrent, HotelTonight, Equinox Platform, WatBot SaaS.",
            C_INDIGO,
        ),
        (
            "MOBILE APPS (FLUTTER & NATIVE)",
            "Cross-platform iOS & Android apps with Flutter, React Native, Swift & Kotlin.",
            "Highlights: EazyDiner, BOX8, FreshMenu, Kplar Rewards & Wallet App.",
            C_EMERALD,
        ),
        (
            "BLOCKCHAIN, DEFI & WEB3 (24 BUILDS)",
            "Smart contracts (Solidity), ERC-20/721 tokens, staking portals, Wagmi/Viem & Web3 UX.",
            "Highlights: Delta Exchange, Oceanpoint dApp, Taikonz Staking, EscrowApp.",
            C_GOLD,
        ),
        (
            "E-COMMERCE & MARKETPLACES (17 BUILDS)",
            "High-converting D2C storefronts, custom checkout flows & multi-vendor commerce.",
            "Highlights: Everstylish, Di Bruno Bros., Bon Bon Bon, iTailor, Bestazaar.",
            C_INDIGO,
        ),
        (
            "AI AGENTS, RAG & AUTOMATION",
            "Google Gemini, OpenAI, LangChain, vector knowledge bases & event-driven workflows.",
            "Highlights: WatBot AI Customer Support, Knowledge Base RAG, Lead Flows.",
            C_EMERALD,
        ),
        (
            "ERP, CRM, GAMES & GROWTH",
            "Custom internal ERPs, hospitality systems, Unity / Three.js / WebGL games, UI/UX & SEO.",
            "Highlights: Indus Catering, Elite Mart, Web3 SW Game Integration.",
            C_GOLD,
        ),
    ]

    for i, (heading, stack_txt, proof_txt, col) in enumerate(domains):
        c_idx = i % 3
        r_idx = i // 3
        cx = 0.55 + c_idx * 4.18
        cy = 1.56 + r_idx * 2.26
        add_card(slide, cx, cy, 3.96, 2.08, accent_color=col)
        add_textbox(
            slide,
            cx + 0.20,
            cy + 0.16,
            3.56,
            0.30,
            heading,
            font_size=10,
            bold=True,
            color=col,
            font_name=FONT_MONO,
            margin_lr=0.0,
        )
        add_textbox(
            slide,
            cx + 0.20,
            cy + 0.50,
            3.56,
            0.78,
            stack_txt,
            font_size=11,
            color=C_INK,
            margin_lr=0.0,
            line_spacing=1.22,
        )
        add_rect(slide, cx + 0.20, cy + 1.36, 3.56, 0.012, fill_color=C_BORDER)
        add_textbox(
            slide,
            cx + 0.20,
            cy + 1.44,
            3.56,
            0.54,
            proof_txt,
            font_size=10,
            bold=True,
            color=C_INK_SEC,
            margin_lr=0.0,
            line_spacing=1.18,
        )

    # Bottom Stack Strip
    add_rect(
        slide,
        0.55,
        6.14,
        12.23,
        0.64,
        fill_color=C_WHITE,
        border_color=C_BORDER,
        rounded=True,
        radius_ratio=0.14,
    )
    add_textbox(
        slide,
        0.78,
        6.22,
        2.15,
        0.48,
        "CORE TECH STACK",
        font_size=9.5,
        bold=True,
        color=C_INDIGO,
        font_name=FONT_MONO,
        valign=MSO_ANCHOR.MIDDLE,
        margin_lr=0.0,
    )
    add_textbox(
        slide,
        2.85,
        6.22,
        9.70,
        0.48,
        "Next.js • React • TypeScript • Tailwind  |  Node.js • Python • Go  |  Flutter • Swift • Kotlin  |  Supabase • PostgreSQL • Redis  |  Solidity • Gemini AI • Vercel",
        font_size=10.5,
        bold=True,
        color=C_INK_SEC,
        valign=MSO_ANCHOR.MIDDLE,
        margin_lr=0.0,
    )


def build_slide_04(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_slide_chrome(
        slide,
        "03 / PRODUCT SCOPE",
        'WatBot as "Pro BALLX" — Full Platform from Day 1',
        "Merchants receive the complete WhatsApp CRM, AI, Broadcast, and Automation suite — already built and production-ready.",
        4,
        kicker_fill=C_EMERALD_TINT,
        kicker_text=C_EMERALD,
        kicker_border=C_EMERALD_BORDER,
    )

    # Place WatBot logo cleanly in top right next to title area
    # 799x284 -> ratio 2.8134; height 0.56 -> width 1.575
    slide.shapes.add_picture(
        str(WATBOT_LOGO_LIGHT), Inches(10.35), Inches(0.36), width=Inches(1.58), height=Inches(0.56)
    )

    features = [
        (
            "01  SHARED TEAM INBOX",
            [
                ("Multi-Agent Workspace:", "Multiple staff reply from one official WhatsApp number."),
                ("Routing & Notes:", "Assign conversations, add internal team notes & tags."),
            ],
            C_EMERALD,
        ),
        (
            "02  CRM & SALES PIPELINES",
            [
                ("Contact Intelligence:", "Full customer profiles, history, tags & custom fields."),
                ("Kanban Deal Boards:", "Track leads from first chat to closed sale."),
            ],
            C_INDIGO,
        ),
        (
            "03  GEMINI AI + KNOWLEDGE BASE",
            [
                ("Brand-Trained AI:", "Upload FAQs, PDFs & URLs for accurate Portuguese replies."),
                ("Human Handoff:", "Instant escalation to a live agent whenever needed."),
            ],
            C_EMERALD,
        ),
        (
            "04  BROADCASTS & AUTOMATION",
            [
                ("Template Campaigns:", "Send approved Meta WhatsApp campaigns to segmented lists."),
                ("Visual Workflows:", "Trigger-condition-action flows, delays & webhooks."),
            ],
            C_GOLD,
        ),
        (
            "05  LEAD CAPTURE & REST API",
            [
                ("Click-to-WhatsApp:", "Capture ad & landing-page leads straight into CRM."),
                ("BALLX Integration:", "REST API (/api/v1) & webhooks connect BALLX Store forms."),
            ],
            C_INDIGO,
        ),
        (
            "06  BRAZIL READY & REPORTING",
            [
                ("Portuguese UI Built-In:", "Native pt interface ready for Brazilian merchants."),
                ("Live Analytics:", "Dashboard KPIs + automated monthly email reports."),
            ],
            C_EMERALD,
        ),
    ]

    for i, (hdr, bullets, col) in enumerate(features):
        c_idx = i % 3
        r_idx = i // 3
        cx = 0.55 + c_idx * 4.18
        cy = 1.54 + r_idx * 2.22
        add_card(slide, cx, cy, 3.96, 2.04, accent_color=col)
        add_textbox(
            slide,
            cx + 0.20,
            cy + 0.16,
            3.56,
            0.28,
            hdr,
            font_size=10,
            bold=True,
            color=col,
            font_name=FONT_MONO,
            margin_lr=0.0,
        )
        add_bullets(
            slide,
            cx + 0.20,
            cy + 0.52,
            3.56,
            1.40,
            bullets,
            bullet_color=col,
            font_size=10.5,
            space_after=8,
        )

    # Bottom transparent channel scope notice
    add_rect(
        slide,
        0.55,
        6.04,
        12.23,
        0.74,
        fill_color=C_GOLD_TINT,
        border_color=C_GOLD_BORDER,
        border_width=1.2,
        rounded=True,
        radius_ratio=0.14,
    )
    add_textbox(
        slide,
        0.78,
        6.12,
        11.78,
        0.58,
        "TRANSPARENT V1 CHANNEL SCOPE:  WatBot delivers 100% of WhatsApp CRM, AI, Pipelines, Broadcasts & Web/API Lead Capture on Day 1.\nNote: Native Instagram DM inbox is not part of V1 today — Click-to-WhatsApp ad capture works immediately, and Instagram DM can be added in Phase 2.",
        font_size=10.5,
        bold=True,
        color=C_INK,
        margin_lr=0.0,
        line_spacing=1.25,
        valign=MSO_ANCHOR.MIDDLE,
    )


def build_slide_05(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_slide_chrome(
        slide,
        "04 / PRICING & REVENUE SHARE",
        "Commercial Model & 35% / 65% Gross Revenue Split",
        "Aligned pricing tiers protecting margins at launch and scaling profitability with BALLX token utility.",
        5,
        kicker_fill=C_EMERALD_TINT,
        kicker_text=C_EMERALD,
        kicker_border=C_EMERALD_BORDER,
    )

    cols = [
        (
            "FOUNDER'S PLAN (LAUNCH)",
            "R$ 149 / mo",
            "Locked-in rate for first 30–50 early merchants",
            C_EMERALD,
            C_EMERALD_TINT,
            [
                ("Gross Split:", "35% Sell Tech (R$ 52.15)  /  65% BALLX (R$ 96.85)."),
                ("Full Product:", "Complete WatBot CRM, inbox, pipelines & flows."),
                ("Included AI:", "Starter monthly AI replies allowance included."),
                ("Strategy:", "Fast adoption & case studies in Phase 1 rollout."),
            ],
        ),
        (
            "POST-TRACTION PRICING",
            "R$ 299 – R$ 599",
            "BALLX token unlocks discount down to R$ 299 floor",
            C_GOLD,
            C_GOLD_TINT,
            [
                ("Panel List Price:", "R$ 499 – R$ 599/mo shown to standard buyers."),
                ("Token Discount Floor:", "Minimum R$ 299/mo with BALLX token benefits."),
                ("Same 35% / 65% Split:", "Calculated on gross subscription revenue collected."),
                ("Sell Tech Per Merchant:", "R$ 104.65 (at R$ 299) up to R$ 209.65 (at R$ 599)."),
            ],
        ),
        (
            "META WHATSAPP FEES",
            "Direct Pass-Through",
            "Tech Provider Embedded Signup + Coexistence",
            C_INDIGO,
            C_INDIGO_TINT,
            [
                ("1-Click Onboarding:", "Merchants connect number via Meta Embedded Signup."),
                ("Coexistence Ready:", "Existing WhatsApp Business App stays active."),
                ("Service Replies:", "24h customer-initiated replies are FREE on Meta."),
                ("Broadcast Templates:", "Billed at Meta cost — never cut from 35/65 split."),
            ],
        ),
    ]

    for i, (badge, price, sub, col, tint, bullets) in enumerate(cols):
        cx = 0.55 + i * 4.18
        add_card(slide, cx, 1.54, 3.96, 4.46, accent_color=col)
        add_pill(
            slide,
            cx + 0.22,
            1.76,
            2.45,
            0.27,
            badge,
            fill_color=tint,
            text_color=col,
            font_size=8.5,
        )
        add_textbox(
            slide, cx + 0.22, 2.12, 3.52, 0.54, price, font_size=26, bold=True, color=col, margin_lr=0.0
        )
        add_textbox(
            slide, cx + 0.22, 2.66, 3.52, 0.42, sub, font_size=10.5, bold=True, color=C_INK_SEC, margin_lr=0.0
        )
        add_rect(slide, cx + 0.22, 3.16, 3.52, 0.012, fill_color=C_BORDER)
        add_bullets(
            slide,
            cx + 0.22,
            3.30,
            3.52,
            2.56,
            bullets,
            bullet_color=col,
            font_size=10.8,
            space_after=10,
        )

    # Bottom Summary Banner
    add_rect(
        slide,
        0.55,
        6.16,
        12.23,
        0.60,
        fill_color=C_DARK_BG,
        border_color=C_DARK_BORDER,
        rounded=True,
        radius_ratio=0.14,
    )
    add_textbox(
        slide,
        0.78,
        6.22,
        11.78,
        0.48,
        "CONFIRMED PRINCIPLE:  35% Sell Tech / 65% BALLX applies cleanly to GROSS collected revenue across subscriptions and AI add-on packs.",
        font_size=11.5,
        bold=True,
        color=C_WHITE,
        align=PP_ALIGN.CENTER,
        valign=MSO_ANCHOR.MIDDLE,
    )


def build_slide_06(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_slide_chrome(
        slide,
        "05 / AI UNIT ECONOMICS",
        "AI Add-On Packs & BALLX Holder Welcome Pack",
        "High-margin metered AI expansion powered by Google Gemini 2.5 Flash-Lite (~R$ 0.002–0.006 per reply).",
        6,
    )

    # Left Table Card
    add_card(slide, 0.55, 1.54, 7.75, 5.20, accent_color=C_INDIGO)
    add_textbox(
        slide,
        0.78,
        1.70,
        7.30,
        0.30,
        "AI ADD-ON PACK REVENUE BREAKDOWN (35% SELL TECH / 65% BALLX)",
        font_size=10,
        bold=True,
        color=C_INDIGO,
        font_name=FONT_MONO,
        margin_lr=0.0,
    )

    rows, cols_cnt = 5, 6
    tbl_shape = slide.shapes.add_table(
        rows, cols_cnt, Inches(0.78), Inches(2.10), Inches(7.28), Inches(3.35)
    )
    tbl = tbl_shape.table
    col_widths = [1.05, 1.05, 0.95, 1.25, 1.15, 1.83]
    for ci, cw in enumerate(col_widths):
        tbl.columns[ci].width = Inches(cw)

    headers = ["Pack", "Replies", "Full Price", "Sell Tech (35%)", "BALLX (65%)", "Max 40% Disc. Floor"]
    for ci, htxt in enumerate(headers):
        style_table_cell(
            tbl.cell(0, ci),
            htxt,
            C_DARK_BG,
            C_WHITE,
            font_size=9.5,
            bold=True,
            align=PP_ALIGN.CENTER if ci > 0 else PP_ALIGN.LEFT,
        )

    data = [
        ("Starter", "+1,000", "R$ 39", "R$ 13.65", "R$ 25.35", "R$ 23.40 (ST: R$ 8.19)"),
        ("Growth", "+2,000", "R$ 69", "R$ 24.15", "R$ 44.85", "R$ 41.40 (ST: R$ 14.49)"),
        ("Scale", "+3,000", "R$ 99", "R$ 34.65", "R$ 64.35", "R$ 59.40 (ST: R$ 20.79)"),
        ("Enterprise", "+10,000", "R$ 249", "R$ 87.15", "R$ 161.85", "R$ 149.40 (ST: R$ 52.29)"),
    ]
    for ri, row_vals in enumerate(data, start=1):
        bg = C_WHITE if ri % 2 == 1 else C_LIGHT_BG
        for ci, val in enumerate(row_vals):
            col_txt = C_EMERALD if ci == 3 else (C_INDIGO if ci == 0 else C_INK)
            style_table_cell(
                tbl.cell(ri, ci),
                val,
                bg,
                col_txt,
                font_size=10,
                bold=(ci in (0, 3)),
                align=PP_ALIGN.CENTER if ci > 0 else PP_ALIGN.LEFT,
            )

    # Note beneath table inside left card
    add_rect(
        slide,
        0.78,
        5.64,
        7.28,
        0.88,
        fill_color=C_EMERALD_TINT,
        border_color=C_EMERALD_BORDER,
        rounded=True,
        radius_ratio=0.10,
    )
    add_textbox(
        slide,
        0.95,
        5.72,
        6.94,
        0.72,
        "Margin Guarantee: At ~R$ 0.002–0.006 per AI reply (Gemini 2.5 Flash-Lite), 1,000 replies cost ~R$ 2–6.\nEven with a max 40% BALLX token discount cap, Sell Tech's 35% share covers AI costs with healthy profit.",
        font_size=10,
        bold=True,
        color=C_INK,
        margin_lr=0.0,
        line_spacing=1.22,
        valign=MSO_ANCHOR.MIDDLE,
    )

    # Right Stack: 3 Cards
    right_cards = [
        (
            "BALLX HOLDER WELCOME PACK",
            "R$ 24.15 / pack",
            "Merchants holding BALLX token get +2,000 AI replies funded by BALLX.\nSell Tech receives 35% of R$ 69 = R$ 24.15 per activated welcome pack.",
            C_GOLD,
        ),
        (
            "90% AUTO TOP-UP & VALIDITY",
            "Smart Threshold",
            "Extra AI replies are valid for the current billing month (no rollover).\nAt 90% usage, WatBot triggers a webhook for optional auto top-up.",
            C_EMERALD,
        ),
        (
            "MAXIMUM 40% DISCOUNT CAP",
            "Recommended Rule",
            "Capping BALLX token discounts on AI packs at 40% guarantees scalable unit economics for both partners across heavy-usage accounts.",
            C_INDIGO,
        ),
    ]
    for i, (k, big, body, col) in enumerate(right_cards):
        ry = 1.54 + i * 1.78
        add_card(slide, 8.50, ry, 4.28, 1.62, accent_color=col)
        add_textbox(
            slide, 8.70, ry + 0.14, 3.88, 0.24, k, font_size=9.5, bold=True, color=col, font_name=FONT_MONO, margin_lr=0.0
        )
        add_textbox(
            slide, 8.70, ry + 0.38, 3.88, 0.34, big, font_size=17, bold=True, color=C_INK, margin_lr=0.0
        )
        add_textbox(
            slide, 8.70, ry + 0.76, 3.88, 0.78, body, font_size=10, color=C_INK_SEC, margin_lr=0.0, line_spacing=1.20
        )


def build_slide_07(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_slide_chrome(
        slide,
        "06 / OPERATIONS & PAYOUTS",
        "Clear Division of Roles & Monthly Payout Workflow",
        "Zero Brazilian entity overhead for Sell Tech; full real-time financial transparency for both partners.",
        7,
    )

    # Top two role cards
    add_card(slide, 0.55, 1.54, 5.98, 3.24, accent_color=C_INDIGO)
    add_pill(
        slide, 0.78, 1.74, 3.35, 0.28, "SELL TECH IND. PRODUCTIONS (TECH)", C_INDIGO_TINT, C_INDIGO, font_size=9
    )
    add_bullets(
        slide,
        0.78,
        2.14,
        5.52,
        2.48,
        [
            ("Full Engineering & Roadmap:", "All WatBot features, bug fixes, security & AI upgrades."),
            ("Cloud & AI Infrastructure:", "Vercel, Supabase, Meta Tech Provider & Gemini API ops."),
            ("WordPress Integration:", "Restricted dev access solely for BALLX ↔ WatBot bridge."),
            ("Committed Support SLA:", "48-hour standard response; 24-hour critical outage resolution."),
            ("Monthly Escrow:", "Encrypted code + BALLX-scoped backup delivery."),
        ],
        bullet_color=C_INDIGO,
        font_size=10.8,
        space_after=8,
    )

    add_card(slide, 6.80, 1.54, 5.98, 3.24, accent_color=C_GOLD)
    add_pill(
        slide, 7.03, 1.74, 3.15, 0.28, "BALLX (BRAZIL GROWTH & OPS)", C_GOLD_TINT, C_GOLD, font_size=9
    )
    add_bullets(
        slide,
        7.03,
        2.14,
        5.52,
        2.48,
        [
            ("Growth & Distribution:", "Merchant acquisition, sales & BALLX token campaigns."),
            ("Portuguese Support (L1):", "All merchant onboarding & day-to-day support in Brazil."),
            ("Billing & Brazilian Taxes:", "100% of BRL collection, invoicing & Brazilian tax compliance."),
            ("Live Transparency Panel:", "Real-time dashboard showing merchants, revenue & payout."),
            ("Phase 1 Test Inputs:", "BALLX Store WordPress access, test number & FAQ."),
        ],
        bullet_color=C_GOLD,
        font_size=10.8,
        space_after=8,
    )

    # Bottom 4-step monthly payout timeline
    add_card(slide, 0.55, 4.96, 12.23, 1.80, accent_color=C_EMERALD)
    add_textbox(
        slide,
        0.78,
        5.12,
        11.5,
        0.28,
        "MONTHLY SETTLEMENT & PAYOUT SCHEDULE (NO BRAZIL COMPANY REQUIRED)",
        font_size=10,
        bold=True,
        color=C_EMERALD,
        font_name=FONT_MONO,
        margin_lr=0.0,
    )
    steps = [
        ("1st – 30th", "Collect in BRL", "BALLX collects plans & AI packs and handles Brazilian taxes.", C_INK),
        ("By 5th", "Reconcile & Invoice", "Both sides verify dashboard totals; Sell Tech sends simple USD invoice.", C_INDIGO),
        ("FX Benchmark", "Transparent Rate", "Month-end PTAX / Wise mid-market BRL → USD conversion rate.", C_GOLD),
        ("By 10th", "Transfer Payout", "Monthly 35% transfer in USDT (TRC-20/ERC-20) or optional Wise/Bank.", C_EMERALD),
    ]
    for i, (when, what, detail, col) in enumerate(steps):
        sx = 0.78 + i * 2.98
        add_rect(
            slide,
            sx,
            5.48,
            2.80,
            1.12,
            fill_color=C_LIGHT_BG,
            border_color=C_BORDER,
            rounded=True,
            radius_ratio=0.08,
        )
        add_textbox(
            slide, sx + 0.12, 5.54, 2.56, 0.24, when, font_size=9.5, bold=True, color=col, font_name=FONT_MONO, margin_lr=0.0
        )
        add_textbox(
            slide, sx + 0.12, 5.78, 2.56, 0.26, what, font_size=12, bold=True, color=C_INK, margin_lr=0.0
        )
        add_textbox(
            slide, sx + 0.12, 6.06, 2.56, 0.48, detail, font_size=9.5, color=C_INK_SEC, margin_lr=0.0, line_spacing=1.15
        )


def build_slide_08(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_slide_chrome(
        slide,
        "07 / LEGAL & CONTINUITY — ALIGN TODAY",
        "IP Ownership & Balanced Continuity Safeguards",
        "Protecting BALLX merchants against service disruption while protecting Sell Tech's global IP and engineering investment.",
        8,
    )

    pillars = [
        (
            "01  IP OWNERSHIP & LICENSE",
            [
                ("100% Sell Tech IP:", "WatBot core platform, brand & global rights belong solely to Sell Tech."),
                ("Non-Exclusive Continuity:", "Any continuity license is strictly non-exclusive for active BALLX merchants."),
                ("No-Sale Cancellation:", "If zero merchants are active, either party may exit with zero penalty."),
            ],
            C_INDIGO,
        ),
        (
            "02  VOLUNTARY EXIT BUYOUT",
            [
                ("12× Monthly Share Formula:", "12 × avg monthly Sell Tech share (last 12 mo), paid in 12 installments."),
                ("Recommended Early Floor:", "Fair minimum buyout floor (e.g. $5,000–$10,000) before revenue ramps."),
                ("Smooth Handover:", "Coordinated Meta number migration + optional paid support contract."),
            ],
            C_GOLD,
        ),
        (
            "03  FAIR TRIGGERS & SCOPED ESCROW",
            [
                ("BALLX-Only Data Escrow:", "Monthly encrypted code + BALLX merchant data ONLY (not global tenants)."),
                ("Exclude 3rd-Party Outages:", "Meta, Vercel, Supabase or Gemini outages do not trigger continuity."),
                ("Abandonment Cure Period:", "30-day written cure notice for missed support (vs sudden trigger)."),
            ],
            C_EMERALD,
        ),
        (
            "04  MUTUAL 5% LIFETIME SHARE",
            [
                ("If Either Closes:", "Closing company (or named beneficiary/heirs) receives 5% of revenue for life."),
                ("Mutual Fairness:", "Applies equally to BALLX (Brazil merchants) and Sell Tech (active merchants)."),
                ("Optional 36× Buyout:", "Active partner may offer 36 × avg monthly 5% if both sides agree."),
            ],
            C_INDIGO,
        ),
    ]

    for i, (title_p, items, col) in enumerate(pillars):
        c_idx = i % 2
        r_idx = i // 2
        cx = 0.55 + c_idx * 6.24
        cy = 1.54 + r_idx * 2.60
        add_card(slide, cx, cy, 5.99, 2.42, accent_color=col)
        add_textbox(
            slide, cx + 0.22, cy + 0.18, 5.55, 0.30, title_p, font_size=11, bold=True, color=col, font_name=FONT_MONO, margin_lr=0.0
        )
        add_bullets(
            slide,
            cx + 0.22,
            cy + 0.56,
            5.55,
            1.74,
            items,
            bullet_color=col,
            font_size=10.8,
            space_after=8,
        )


def build_slide_09(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_slide_chrome(
        slide,
        "08 / EXECUTION TIMELINE",
        "6-Week Integration & Brazil Launch Roadmap",
        "BALLX Store internal testing goes live in 3–5 days while Meta Tech Provider & WordPress integration build in parallel.",
        9,
        kicker_fill=C_EMERALD_TINT,
        kicker_text=C_EMERALD,
        kicker_border=C_EMERALD_BORDER,
    )

    phases = [
        (
            "PHASE 0",
            "Days 1–5",
            "BALLX Store Live Test",
            [
                ("Workspace:", "Dedicated BALLX Store tenant ready."),
                ("Test Number:", "Connect test WhatsApp number."),
                ("AI FAQ:", "Load Portuguese FAQ & lead fields."),
                ("Goal:", "Internal lead capture validated."),
            ],
            "Out: Live Store Test",
            C_EMERALD,
        ),
        (
            "PHASE 1",
            "Weeks 1–2",
            "Managed AI & Quotas",
            [
                ("Platform Gemini:", "Central managed AI key setup."),
                ("Reply Metering:", "Per-workspace monthly counters."),
                ("Auto Top-Up:", "90% usage threshold webhook."),
                ("Language:", "Dynamic PT / EN UI switcher."),
            ],
            "Out: Quota + PT UI",
            C_INDIGO,
        ),
        (
            "PHASE 2",
            "Weeks 2–4",
            "Meta Tech Provider",
            [
                ("Embedded Signup:", "1-click merchant Meta OAuth."),
                ("Coexistence:", "Keep WhatsApp Business App."),
                ("Multi-Tenant:", "Per-merchant WABA webhook route."),
                ("Goal:", "Zero manual token copying."),
            ],
            "Out: 1-Click Onboarding",
            C_GOLD,
        ),
        (
            "PHASE 3",
            "Weeks 3–5",
            "BALLX WP Bridge",
            [
                ("WordPress Module:", "Restricted integration endpoint."),
                ("SSO Provisioning:", "Auto-create WatBot accounts."),
                ("Billing Sync:", "Subscription & AI pack webhooks."),
                ("Dashboard:", "Real-time usage sync to BALLX."),
            ],
            "Out: Billing + SSO Sync",
            C_INDIGO,
        ),
        (
            "PHASE 4–5",
            "Weeks 5–6",
            "Pilot & Brazil Launch",
            [
                ("QA & Load Test:", "Webhook stress & multi-tenant audit."),
                ("Founder's Cohort:", "First 30–50 merchants onboarded."),
                ("Price Lock:", "R$ 149/mo Founder's Plan active."),
                ("Scale:", "Open public Pro BALLX sales."),
            ],
            "Out: Brazil Go-Live",
            C_EMERALD,
        ),
    ]

    for i, (ph, dur, name, items, out_lbl, col) in enumerate(phases):
        px = 0.55 + i * 2.48
        add_card(slide, px, 1.62, 2.34, 4.30, accent_color=col)
        add_pill(slide, px + 0.16, 1.82, 1.05, 0.25, ph, C_DARK_BG, C_WHITE, font_size=8.5)
        add_textbox(
            slide, px + 1.24, 1.82, 0.96, 0.25, dur, font_size=8.5, bold=True, color=col, font_name=FONT_MONO, align=PP_ALIGN.RIGHT, margin_lr=0.0
        )
        add_textbox(
            slide, px + 0.16, 2.18, 2.02, 0.46, name, font_size=13.5, bold=True, color=C_INK, margin_lr=0.0, line_spacing=1.15
        )
        add_rect(slide, px + 0.16, 2.70, 2.02, 0.012, fill_color=C_BORDER)
        add_bullets(
            slide,
            px + 0.16,
            2.84,
            2.02,
            2.45,
            items,
            bullet_char="› ",
            bullet_color=col,
            font_size=9.5,
            space_after=8,
        )
        add_pill(
            slide,
            px + 0.16,
            5.42,
            2.02,
            0.30,
            out_lbl,
            fill_color=C_LIGHT_BG,
            text_color=col,
            border_color=C_BORDER,
            font_size=8.8,
            font_name=FONT_UI,
        )

    # Immediate Prerequisite Strip
    add_rect(
        slide,
        0.55,
        6.10,
        12.23,
        0.66,
        fill_color=C_INDIGO_TINT,
        border_color=C_INDIGO_BORDER,
        rounded=True,
        radius_ratio=0.14,
    )
    add_textbox(
        slide,
        0.78,
        6.16,
        11.78,
        0.54,
        "PHASE 0 STARTS THIS WEEK AS SOON AS BALLX SHARES:  (1) Admin account details  •  (2) Test WhatsApp number  •  (3) Portuguese FAQ & lead fields  •  (4) WordPress dev access",
        font_size=10.8,
        bold=True,
        color=C_INK,
        align=PP_ALIGN.CENTER,
        valign=MSO_ANCHOR.MIDDLE,
    )


def build_slide_10(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_slide_chrome(
        slide,
        "09 / FUTURE COLLABORATIONS",
        "Expanding Beyond WatBot: Ecosystem & Enterprise Builds",
        "Sell Tech's 16 engineering practices unlock new revenue streams across BALLX's token ecosystem, clubs, sponsors & Brazilian SMEs.",
        10,
        kicker_fill=C_GOLD_TINT,
        kicker_text=C_GOLD,
        kicker_border=C_GOLD_BORDER,
    )

    verticals = [
        (
            "01  WEB3, TOKEN & STAKING PORTALS",
            "BALLX token utilities, staking dApps, loyalty reward contracts, NFT passes & treasury dashboards (24 Web3 builds delivered).",
            "For: BALLX Ecosystem & Crypto Brands",
            C_GOLD,
        ),
        (
            "02  FLUTTER & FAN ENGAGEMENT APPS",
            "High-speed iOS & Android apps for BALLX Store, partner sports clubs (Sócio-Torcedor), ticketing & member rewards.",
            "For: Sports Clubs, Retail & Consumer Brands",
            C_EMERALD,
        ),
        (
            "03  HIGH-CONVERTING E-COMMERCE",
            "Custom Next.js / headless D2C storefronts, PIX/card checkout flows & native WhatsApp cart recovery (17 commerce builds).",
            "For: BALLX Merchants & D2C Sellers",
            C_INDIGO,
        ),
        (
            "04  CUSTOM ERP, CRM & PORTALS",
            "Tailored back-office ERPs, multi-vendor marketplaces, distributor portals & real-time operational analytics.",
            "For: Mid-Market Brazilian Enterprises",
            C_INDIGO,
        ),
        (
            "05  BESPOKE AI COPILOTS & AGENTS",
            "Domain-specific RAG assistants, voice/document automation & custom API integrations beyond standard WatBot SaaS.",
            "For: Real Estate, Education & Healthcare",
            C_EMERALD,
        ),
        (
            "06  GAMIFIED SPONSOR CAMPAIGNS",
            "Interactive 2D/3D web & mobile mini-games, fan leaderboards & Web3-connected brand activations (Unity / Three.js).",
            "For: Club Sponsors & Brand Launches",
            C_GOLD,
        ),
    ]

    for i, (title_v, desc_v, tag_v, col) in enumerate(verticals):
        c_idx = i % 3
        r_idx = i // 3
        cx = 0.55 + c_idx * 4.18
        cy = 1.54 + r_idx * 2.60
        add_card(slide, cx, cy, 3.96, 2.42, accent_color=col)
        add_textbox(
            slide, cx + 0.20, cy + 0.16, 3.56, 0.30, title_v, font_size=10, bold=True, color=col, font_name=FONT_MONO, margin_lr=0.0
        )
        add_textbox(
            slide, cx + 0.20, cy + 0.52, 3.56, 1.24, desc_v, font_size=11, color=C_INK, margin_lr=0.0, line_spacing=1.24
        )
        add_pill(
            slide,
            cx + 0.20,
            cy + 1.90,
            3.56,
            0.32,
            tag_v,
            fill_color=C_LIGHT_BG,
            text_color=C_INK_SEC,
            border_color=C_BORDER,
            font_size=9,
            font_name=FONT_UI,
        )


def build_slide_11(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_slide_chrome(
        slide,
        "10 / 30% COMMISSION MODEL",
        "Partner Referral & Co-Delivery: 30% of Project Valuation",
        "Whenever BALLX introduces or co-initiates a custom software project, Sell Tech delivers 100% and shares 30% of the project valuation.",
        11,
        kicker_fill=C_GOLD_TINT,
        kicker_text=C_GOLD,
        kicker_border=C_GOLD_BORDER,
    )

    # Top Hero Formula Banner
    add_rect(
        slide,
        0.55,
        1.52,
        12.23,
        0.66,
        fill_color=C_DARK_BG,
        border_color=C_GOLD_BRIGHT,
        border_width=1.4,
        rounded=True,
        radius_ratio=0.14,
    )
    add_textbox(
        slide,
        0.75,
        1.58,
        11.83,
        0.54,
        "BALLX Brings Client / Project   →   Sell Tech Scopes & Delivers End-to-End   →   BALLX Earns 30% of Project Valuation",
        font_size=13.5,
        bold=True,
        color=C_GOLD_BRIGHT,
        align=PP_ALIGN.CENTER,
        valign=MSO_ANCHOR.MIDDLE,
    )

    # Left Column: 4-Step Flow
    add_card(slide, 0.55, 2.36, 5.75, 4.38, accent_color=C_INDIGO)
    add_textbox(
        slide, 0.78, 2.52, 5.3, 0.28, "HOW CO-DELIVERY WORKS (ZERO TECH OVERHEAD)", font_size=10, bold=True, color=C_INDIGO, font_name=FONT_MONO, margin_lr=0.0
    )
    flow_steps = [
        ("01  INTRODUCE OPPORTUNITY", "BALLX brings any client, merchant, club, or sponsor needing custom tech."),
        ("02  48–72H PROPOSAL & VALUATION", "Sell Tech creates architecture, scope, timeline & fixed project quote."),
        ("03  100% SELL TECH DELIVERY", "Sell Tech handles UI/UX, engineering, QA, cloud deployment & handover."),
        ("04  30% MILESTONE PAYOUTS", "As client milestone payments arrive, Sell Tech transfers 30% to BALLX."),
    ]
    for idx, (st_t, st_d) in enumerate(flow_steps):
        fy = 2.92 + idx * 0.92
        add_rect(
            slide, 0.78, fy, 5.29, 0.78, fill_color=C_LIGHT_BG, border_color=C_BORDER, rounded=True, radius_ratio=0.10
        )
        add_textbox(
            slide, 0.94, fy + 0.08, 4.98, 0.24, st_t, font_size=10, bold=True, color=C_INDIGO, font_name=FONT_MONO, margin_lr=0.0
        )
        add_textbox(
            slide, 0.94, fy + 0.34, 4.98, 0.36, st_d, font_size=10.5, color=C_INK_SEC, margin_lr=0.0
        )

    # Right Column: Illustrative Valuation Table + Partner Benefits
    add_card(slide, 6.55, 2.36, 6.23, 4.38, accent_color=C_GOLD)
    add_textbox(
        slide, 6.78, 2.52, 5.8, 0.28, "ILLUSTRATIVE BALLX PARTNER EARNINGS (30% MODEL)", font_size=10, bold=True, color=C_GOLD, font_name=FONT_MONO, margin_lr=0.0
    )

    tbl_shape = slide.shapes.add_table(
        5, 4, Inches(6.78), Inches(2.90), Inches(5.77), Inches(2.50)
    )
    tbl = tbl_shape.table
    for ci, cw in enumerate([1.85, 1.30, 1.32, 1.30]):
        tbl.columns[ci].width = Inches(cw)

    for ci, ht in enumerate(["Example Project", "Valuation", "BALLX (30%)", "Sell Tech (70%)"]):
        style_table_cell(tbl.cell(0, ci), ht, C_DARK_BG, C_WHITE, font_size=9.5, bold=True, align=PP_ALIGN.CENTER if ci > 0 else PP_ALIGN.LEFT)

    examples = [
        ("D2C Store / Web MVP", "$10,000", "$3,000", "$7,000"),
        ("Flutter App / Web3 Portal", "$25,000", "$7,500", "$17,500"),
        ("Custom SaaS / Club App", "$50,000", "$15,000", "$35,000"),
        ("Enterprise Platform Suite", "$100,000", "$30,000", "$70,000"),
    ]
    for ri, row_v in enumerate(examples, start=1):
        bg = C_WHITE if ri % 2 == 1 else C_LIGHT_BG
        for ci, v in enumerate(row_v):
            ct = C_EMERALD if ci == 2 else (C_INDIGO if ci == 1 else C_INK)
            style_table_cell(tbl.cell(ri, ci), v, bg, ct, font_size=10, bold=(ci in (0, 2)), align=PP_ALIGN.CENTER if ci > 0 else PP_ALIGN.LEFT)

    add_rect(
        slide, 6.78, 5.58, 5.77, 0.94, fill_color=C_GOLD_TINT, border_color=C_GOLD_BORDER, rounded=True, radius_ratio=0.10
    )
    add_bullets(
        slide,
        6.92,
        5.66,
        5.50,
        0.80,
        [
            ("Zero Risk for BALLX:", "No dev payroll needed; Sell Tech carries engineering risk."),
            ("Optional Retainers:", "Ongoing AMC / support retainers can also follow shared splits."),
        ],
        bullet_color=C_GOLD,
        font_size=10,
        space_after=4,
    )


def build_slide_12(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    set_slide_bg(slide, C_DARK_BG)

    add_rect(slide, 0.0, 0.0, 13.333, 0.07, fill_color=C_EMERALD_BRIGHT)
    add_pill(
        slide,
        0.65,
        0.40,
        3.25,
        0.28,
        "11 / CLOSE & 7-DAY KICKOFF",
        fill_color=C_DARK_CARD_ALT,
        text_color=C_EMERALD_BRIGHT,
        border_color=C_DARK_BORDER,
        font_size=9.5,
    )
    add_textbox(
        slide,
        0.65,
        0.78,
        11.8,
        0.52,
        "Tonight's Alignment & Next 7 Days",
        font_size=28,
        bold=True,
        color=C_WHITE,
        margin_lr=0.0,
    )
    add_textbox(
        slide,
        0.65,
        1.30,
        11.5,
        0.34,
        "Four quick confirmations today let us sign within 48 hours and launch BALLX Store testing this week.",
        font_size=13,
        color=C_LAVENDER,
        margin_lr=0.0,
    )

    # Left Card: 4 Decisions Tonight
    add_card(
        slide,
        0.65,
        1.82,
        5.88,
        3.92,
        accent_color=C_EMERALD_BRIGHT,
        bg_color=C_DARK_CARD,
        border_color=C_DARK_BORDER,
    )
    add_textbox(
        slide,
        0.88,
        2.02,
        5.4,
        0.30,
        "4 ITEMS TO CONFIRM TONIGHT",
        font_size=10.5,
        bold=True,
        color=C_EMERALD_BRIGHT,
        font_name=FONT_MONO,
        margin_lr=0.0,
    )
    add_bullets(
        slide,
        0.88,
        2.44,
        5.42,
        3.15,
        [
            ("Commercial Terms:", "35/65 gross split, R$ 149 Founder's Plan & max 40% AI discount cap."),
            ("Payout Cadence:", "Reconcile by 5th, pay by 10th via USDT (or Wise/bank) at PTAX/Wise rate."),
            ("Continuity Refinements:", "Exclude 3rd-party outages, BALLX-only escrow & fair early buyout floor."),
            ("30% Collaboration Addendum:", "Include or add separate partner addendum for custom projects."),
        ],
        bullet_char="✓  ",
        bullet_color=C_EMERALD_BRIGHT,
        lead_color=C_WHITE,
        body_color=C_LAVENDER,
        font_size=11,
        space_after=12,
    )

    # Right Card: Next 7-Day Timeline
    add_card(
        slide,
        6.80,
        1.82,
        5.88,
        3.92,
        accent_color=C_GOLD_BRIGHT,
        bg_color=C_DARK_CARD,
        border_color=C_DARK_BORDER,
    )
    add_textbox(
        slide,
        7.03,
        2.02,
        5.4,
        0.30,
        "IMMEDIATE 7-DAY ACTION PLAN",
        font_size=10.5,
        bold=True,
        color=C_GOLD_BRIGHT,
        font_name=FONT_MONO,
        margin_lr=0.0,
    )
    milestones = [
        ("DEC 16 (TONIGHT)", "Align terms; BALLX shares Phase 1 store inputs & WP dev access.", C_EMERALD_BRIGHT),
        ("DEC 17 – 18", "Sell Tech delivers clean written Partnership Agreement for review.", C_GOLD_BRIGHT),
        ("DEC 19 – 21", "BALLX Store WhatsApp AI FAQ + lead capture live for internal test.", C_INDIGO),
        ("DEC 22 – 23", "Sign agreement & submit Meta Tech Provider verification.", C_EMERALD_BRIGHT),
    ]
    for idx, (dt, desc, col) in enumerate(milestones):
        my = 2.46 + idx * 0.80
        add_rect(
            slide,
            7.03,
            my,
            5.42,
            0.68,
            fill_color=C_DARK_CARD_ALT,
            border_color=C_DARK_BORDER,
            rounded=True,
            radius_ratio=0.10,
        )
        add_textbox(
            slide, 7.18, my + 0.06, 5.12, 0.22, dt, font_size=9.5, bold=True, color=col, font_name=FONT_MONO, margin_lr=0.0
        )
        add_textbox(
            slide, 7.18, my + 0.30, 5.12, 0.32, desc, font_size=10.5, color=C_WHITE, margin_lr=0.0
        )

    # Bottom Brand & Contact Footer Box
    add_rect(
        slide,
        0.65,
        5.96,
        12.03,
        1.08,
        fill_color=C_DARK_CARD,
        border_color=C_DARK_BORDER,
        rounded=True,
        radius_ratio=0.12,
    )
    add_rect(
        slide,
        0.85,
        6.12,
        0.76,
        0.76,
        fill_color=C_WHITE,
        border_color=C_DARK_BORDER,
        rounded=True,
        radius_ratio=0.16,
    )
    slide.shapes.add_picture(
        str(SELLTECH_LOGO), Inches(0.92), Inches(6.19), width=Inches(0.62), height=Inches(0.62)
    )
    # WatBot dark logo height 0.72 -> width 2.025
    slide.shapes.add_picture(
        str(WATBOT_LOGO_DARK), Inches(1.78), Inches(6.14), width=Inches(2.03), height=Inches(0.72)
    )
    add_textbox(
        slide,
        4.10,
        6.08,
        8.36,
        0.84,
        "Pratham Soni  •  Founder & CEO, Sell Tech IND. Productions\ninfo@selltechindproductions.in   |   +91 8107734889 (WhatsApp)\nselltechindproductions.in   |   watbot.selltechindproductions.in",
        font_size=11.5,
        bold=True,
        color=C_WHITE,
        align=PP_ALIGN.RIGHT,
        valign=MSO_ANCHOR.MIDDLE,
        line_spacing=1.28,
        margin_lr=0.0,
    )


def main():
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H

    build_slide_01(prs)
    build_slide_02(prs)
    build_slide_03(prs)
    build_slide_04(prs)
    build_slide_05(prs)
    build_slide_06(prs)
    build_slide_07(prs)
    build_slide_08(prs)
    build_slide_09(prs)
    build_slide_10(prs)
    build_slide_11(prs)
    build_slide_12(prs)

    prs.save(str(OUT_PPTX))
    print(f"Saved {len(prs.slides)} slides -> {OUT_PPTX}")


if __name__ == "__main__":
    main()
