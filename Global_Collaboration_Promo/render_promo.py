"""
Render the V3 luxury flagship "Global Collaboration" promotional graphic suite
for Sell Tech IND. Productions (WatBot) x BALLX (BALLX Store / Pro BALLX).

Clean executive messaging (zero technical jargon) paired with a sculptural
chamfered crystal-obsidian centerpiece, dual studio spotlights, diagonal glass
specular sheen, and multi-ring SVG orbital bridge medallion.

Generates editable HTML templates and exact PNG outputs:
  - Global_Collaboration_Square_1080x1080.png   (1:1 Instagram / LinkedIn / WhatsApp)
  - Global_Collaboration_Portrait_1080x1350.png (4:5 Instagram / LinkedIn Feed)
  - Global_Collaboration_Banner_1920x1080.png   (16:9 LinkedIn / X / Hero Banner)

Usage:
    python Global_Collaboration_Promo/render_promo.py
"""

import base64
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parent.parent
PROMO_DIR = Path(__file__).resolve().parent
ASSETS_DIR = PROMO_DIR / "assets"

PLATE_VERTICAL = ASSETS_DIR / "studio_3d_vertical.jpg"
PLATE_WIDE = ASSETS_DIR / "studio_3d_wide.jpg"
WATBOT_LOGO_DARK = (
    ROOT_DIR
    / "WatBot_Promotional_Video"
    / "WatBot_Promotional_Video_Project"
    / "assets"
    / "brand"
    / "watbot-logo-dark.png"
)
SELLTECH_LOGO = ROOT_DIR / "BALLX_Partnership_Deck" / "assets" / "selltech-logo.png"


def to_data_uri(path: Path, mime: str) -> str:
    raw = path.read_bytes()
    return f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"


INDIA_FLAG_SVG = """
<svg width="20" height="14" viewBox="0 0 20 14" fill="none" xmlns="http://www.w3.org/2000/svg" style="border-radius:2px;box-shadow:0 0 0 1px rgba(255,255,255,0.22)">
  <rect width="20" height="4.67" fill="#FF9933"/>
  <rect y="4.67" width="20" height="4.67" fill="#FFFFFF"/>
  <rect y="9.33" width="20" height="4.67" fill="#138808"/>
  <circle cx="10" cy="7" r="1.6" stroke="#000080" stroke-width="0.6" fill="none"/>
</svg>
"""

BRAZIL_FLAG_SVG = """
<svg width="20" height="14" viewBox="0 0 20 14" fill="none" xmlns="http://www.w3.org/2000/svg" style="border-radius:2px;box-shadow:0 0 0 1px rgba(255,255,255,0.22)">
  <rect width="20" height="14" fill="#009B3A"/>
  <polygon points="10,1.8 17.8,7 10,12.2 2.2,7" fill="#FFDF00"/>
  <circle cx="10" cy="7" r="2.5" fill="#002776"/>
  <path d="M7.8 6.8 Q10 5.9 12.2 7.4" stroke="#FFFFFF" stroke-width="0.55" fill="none"/>
</svg>
"""

NOISE_SVG = (
    "data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E"
    "%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E"
    "%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E"
)


def orbital_crest_svg(size: int) -> str:
    return f"""
<svg width="{size}" height="{size}" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" style="overflow:visible">
  <defs>
    <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FDE047" stop-opacity="0.42"/>
      <stop offset="48%" stop-color="#22C55E" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#050912" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ringA" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4ADE80"/>
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#F5B700"/>
    </linearGradient>
    <linearGradient id="ringB" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FACC15" stop-opacity="0.9"/>
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#22C55E" stop-opacity="0.9"/>
    </linearGradient>
  </defs>
  <!-- Ambient flare -->
  <circle cx="60" cy="60" r="58" fill="url(#coreGlow)"/>
  <!-- Outer dashed compass ring -->
  <circle cx="60" cy="60" r="51" stroke="rgba(255,255,255,0.22)" stroke-width="1" stroke-dasharray="3 5"/>
  <!-- Mid precision metallic ring -->
  <circle cx="60" cy="60" r="42" stroke="url(#ringA)" stroke-width="1.6"/>
  <!-- Diagonal orbital ellipses -->
  <ellipse cx="60" cy="60" rx="54" ry="20" transform="rotate(-28 60 60)" stroke="url(#ringB)" stroke-width="1.2" opacity="0.85"/>
  <ellipse cx="60" cy="60" rx="54" ry="20" transform="rotate(28 60 60)" stroke="url(#ringA)" stroke-width="1.2" opacity="0.7"/>
  <!-- Cardinal ticks -->
  <line x1="60" y1="3" x2="60" y2="11" stroke="#4ADE80" stroke-width="1.8"/>
  <line x1="60" y1="109" x2="60" y2="117" stroke="#F5B700" stroke-width="1.8"/>
  <line x1="3" y1="60" x2="11" y2="60" stroke="#4ADE80" stroke-width="1.8"/>
  <line x1="109" y1="60" x2="117" y2="60" stroke="#F5B700" stroke-width="1.8"/>
  <!-- Inner dark crystal disc -->
  <circle cx="60" cy="60" r="30" fill="#070C17" stroke="url(#ringA)" stroke-width="1.8"/>
  <!-- Sculpted X emblem -->
  <text x="60" y="69" text-anchor="middle" fill="#FDE047" font-family="Segoe UI, sans-serif" font-weight="900" font-size="30">×</text>
</svg>
"""


def build_html(
    width: int,
    height: int,
    variant: str,
    plate_uri: str,
    watbot_uri: str,
    selltech_uri: str,
) -> str:
    is_banner = variant == "banner"
    is_portrait = variant == "portrait"

    frame_inset = 26 if is_banner else 22
    pad_x = 84 if is_banner else (54 if is_portrait else 50)
    pad_top = 46 if is_banner else (58 if is_portrait else 44)
    pad_bottom = 42 if is_banner else (50 if is_portrait else 40)

    if is_banner:
        title_line1_size = 82
        title_line2_size = 92
        sub_size = 22
        chamfer = 26
        monolith_pad = "34px 48px"
        monolith_max_w = "1480px"
        watbot_h = 88
        ballx_size = 64
        crest_size = 114
        product_title_size = 24
        product_sub_size = 15.5
        company_name_size = 16.5
        globe_spacer = "145px"
        bg_pos = "center 68%"
    elif is_portrait:
        title_line1_size = 72
        title_line2_size = 78
        sub_size = 21
        chamfer = 22
        monolith_pad = "30px 32px"
        monolith_max_w = "100%"
        watbot_h = 72
        ballx_size = 54
        crest_size = 100
        product_title_size = 20
        product_sub_size = 14
        company_name_size = 14.5
        globe_spacer = "290px"
        bg_pos = "center 84%"
    else:  # square 1080x1080
        title_line1_size = 66
        title_line2_size = 72
        sub_size = 19.5
        chamfer = 20
        monolith_pad = "26px 30px"
        monolith_max_w = "100%"
        watbot_h = 66
        ballx_size = 50
        crest_size = 94
        product_title_size = 19
        product_sub_size = 13.5
        company_name_size = 14
        globe_spacer = "165px"
        bg_pos = "center 82%"

    clip_outer = (
        f"polygon({chamfer}px 0, calc(100% - {chamfer}px) 0, "
        f"100% {chamfer}px, 100% calc(100% - {chamfer}px), "
        f"calc(100% - {chamfer}px) 100%, {chamfer}px 100%, "
        f"0 calc(100% - {chamfer}px), 0 {chamfer}px)"
    )
    inner_c = chamfer - 1
    clip_inner = (
        f"polygon({inner_c}px 0, calc(100% - {inner_c}px) 0, "
        f"100% {inner_c}px, 100% calc(100% - {inner_c}px), "
        f"calc(100% - {inner_c}px) 100%, {inner_c}px 100%, "
        f"0 calc(100% - {inner_c}px), 0 {inner_c}px)"
    )

    crest_html = orbital_crest_svg(crest_size)

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width={width}, initial-scale=1.0" />
<title>Global Collaboration — WatBot × BALLX</title>
<style>
  * {{
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }}
  html, body {{
    width: {width}px;
    height: {height}px;
    overflow: hidden;
    background: #03060C;
    font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', sans-serif;
    color: #FFFFFF;
    -webkit-font-smoothing: antialiased;
  }}
  .canvas {{
    position: relative;
    width: {width}px;
    height: {height}px;
    overflow: hidden;
    background: #03060C;
  }}
  .artwork {{
    position: absolute;
    inset: 0;
    background-image: url('{plate_uri}');
    background-size: cover;
    background-position: {bg_pos};
    z-index: 0;
  }}
  .vignette {{
    position: absolute;
    inset: 0;
    background:
      linear-gradient(180deg,
        rgba(3, 6, 12, 0.72) 0%,
        rgba(3, 6, 12, 0.28) 36%,
        rgba(3, 6, 12, 0.04) 64%,
        rgba(3, 6, 12, 0.76) 90%,
        rgba(3, 6, 12, 0.94) 100%),
      radial-gradient(ellipse 90% 48% at 50% 15%, rgba(16, 185, 129, 0.08) 0%, transparent 70%);
    z-index: 1;
  }}
  .grain {{
    position: absolute;
    inset: 0;
    background-image: url("{NOISE_SVG}");
    opacity: 0.04;
    pointer-events: none;
    z-index: 2;
  }}
  .reg-frame {{
    position: absolute;
    inset: {frame_inset}px;
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 14px;
    pointer-events: none;
    z-index: 4;
  }}
  .corner {{
    position: absolute;
    width: 14px;
    height: 14px;
    z-index: 5;
  }}
  .corner-tl {{ top: {frame_inset - 1}px; left: {frame_inset - 1}px; border-top: 2px solid #22C55E; border-left: 2px solid #22C55E; border-top-left-radius: 4px; }}
  .corner-tr {{ top: {frame_inset - 1}px; right: {frame_inset - 1}px; border-top: 2px solid #F5B700; border-right: 2px solid #F5B700; border-top-right-radius: 4px; }}
  .corner-bl {{ bottom: {frame_inset - 1}px; left: {frame_inset - 1}px; border-bottom: 2px solid #F5B700; border-left: 2px solid #F5B700; border-bottom-left-radius: 4px; }}
  .corner-br {{ bottom: {frame_inset - 1}px; right: {frame_inset - 1}px; border-bottom: 2px solid #22C55E; border-right: 2px solid #22C55E; border-bottom-right-radius: 4px; }}

  .stage {{
    position: relative;
    z-index: 3;
    width: 100%;
    height: 100%;
    padding: {pad_top}px {pad_x}px {pad_bottom}px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }}

  /* Hero Section */
  .hero {{
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: {13 if is_portrait else 9}px;
  }}
  .masthead-pill {{
    display: inline-flex;
    align-items: center;
    gap: 11px;
    padding: 8px 18px;
    border-radius: 999px;
    background: rgba(8, 13, 24, 0.72);
    backdrop-filter: blur(14px);
    border: 1px solid rgba(255, 255, 255, 0.16);
    box-shadow: 0 8px 30px rgba(0, 0, 0, 0.45);
    font-family: 'Consolas', ui-monospace, monospace;
    font-size: {13 if is_banner else 12}px;
    font-weight: 700;
    letter-spacing: 0.14em;
    color: #E2E8F0;
    text-transform: uppercase;
  }}
  .sep-dot {{
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: #F5B700;
  }}
  .title-stack {{
    display: flex;
    flex-direction: column;
    align-items: center;
    line-height: 0.96;
    margin-top: 2px;
  }}
  .title-top {{
    font-size: {title_line1_size}px;
    font-weight: 900;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #FFFFFF;
    text-shadow: 0 10px 35px rgba(0, 0, 0, 0.75);
  }}
  .title-bottom {{
    font-size: {title_line2_size}px;
    font-weight: 900;
    letter-spacing: -0.02em;
    text-transform: uppercase;
    background: linear-gradient(92deg, #86EFAC 0%, #22C55E 32%, #FDE047 68%, #F5B700 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    filter: drop-shadow(0 8px 28px rgba(34, 197, 94, 0.28));
  }}
  .hero-flare {{
    display: flex;
    align-items: center;
    justify-content: center;
    width: 340px;
    gap: 10px;
    margin: 2px 0;
  }}
  .flare-line-l {{
    flex: 1;
    height: 1.5px;
    background: linear-gradient(90deg, transparent, #4ADE80);
  }}
  .flare-line-r {{
    flex: 1;
    height: 1.5px;
    background: linear-gradient(90deg, #F5B700, transparent);
  }}
  .flare-diamond {{
    width: 7px;
    height: 7px;
    transform: rotate(45deg);
    background: linear-gradient(135deg, #4ADE80, #FACC15);
    box-shadow: 0 0 12px rgba(250, 204, 21, 0.8);
  }}
  .tagline {{
    max-width: {960 if is_banner else 760}px;
    font-size: {sub_size}px;
    font-weight: 500;
    line-height: 1.35;
    color: #CBD5E1;
    text-shadow: 0 2px 14px rgba(0, 0, 0, 0.85);
  }}

  /* =========================================================
     V3 SCULPTURAL CHAMFERED CRYSTAL-OBSIDIAN SHOWCASE PRISM
     ========================================================= */
  .prism-shell {{
    position: relative;
    width: 100%;
    max-width: {monolith_max_w};
    margin: {14 if is_portrait else 6}px auto 0;
    padding: 1.5px;
    clip-path: {clip_outer};
    background: linear-gradient(
      125deg,
      rgba(74, 222, 128, 0.85) 0%,
      rgba(255, 255, 255, 0.55) 26%,
      rgba(255, 255, 255, 0.14) 50%,
      rgba(250, 204, 21, 0.55) 74%,
      rgba(245, 183, 0, 0.90) 100%
    );
    filter: drop-shadow(0 28px 55px rgba(0, 0, 0, 0.72));
  }}
  .prism-core {{
    position: relative;
    width: 100%;
    padding: {monolith_pad};
    clip-path: {clip_inner};
    background:
      radial-gradient(ellipse 52% 95% at 14% 25%, rgba(34, 197, 94, 0.20) 0%, transparent 72%),
      radial-gradient(ellipse 52% 95% at 86% 25%, rgba(245, 183, 0, 0.18) 0%, transparent 72%),
      linear-gradient(145deg, rgba(8, 14, 26, 0.90) 0%, rgba(5, 9, 18, 0.94) 52%, rgba(12, 16, 28, 0.90) 100%);
    backdrop-filter: blur(26px);
    -webkit-backdrop-filter: blur(26px);
    overflow: hidden;
  }}
  /* Micro dot-matrix + diagonal studio crystal sheen inside prism */
  .prism-dots {{
    position: absolute;
    inset: 0;
    background-image: radial-gradient(rgba(255, 255, 255, 0.11) 1px, transparent 1px);
    background-size: 18px 18px;
    opacity: 0.25;
    pointer-events: none;
  }}
  .prism-sheen {{
    position: absolute;
    top: -45%;
    left: -15%;
    width: 65%;
    height: 190%;
    transform: rotate(22deg);
    background: linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.05) 50%, transparent 100%);
    pointer-events: none;
  }}
  .prism-grid {{
    position: relative;
    z-index: 2;
    display: grid;
    grid-template-columns: 1fr {crest_size + 24}px 1fr;
    align-items: stretch;
    gap: {18 if is_banner else 10}px;
  }}

  /* Wings inside Prism */
  .wing {{
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: {14 if is_banner else 12}px;
    min-width: 0;
  }}
  .wing-right {{
    align-items: flex-end;
    text-align: right;
  }}
  .wing-header {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: {watbot_h + 4}px;
  }}
  .wing-right .wing-header {{
    flex-direction: row-reverse;
  }}
  .watbot-logo {{
    height: {watbot_h}px;
    width: auto;
    object-fit: contain;
    filter: drop-shadow(0 8px 24px rgba(34, 197, 94, 0.35));
  }}
  .ballx-logo {{
    font-size: {ballx_size}px;
    font-weight: 900;
    letter-spacing: -0.025em;
    line-height: 1;
    color: #FFFFFF;
    text-shadow: 0 8px 26px rgba(245, 183, 0, 0.30);
  }}
  .ballx-logo .gold-x {{
    color: #F5B700;
  }}
  .badge-pill {{
    padding: 6px 13px;
    border-radius: 999px;
    font-family: 'Consolas', ui-monospace, monospace;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.10em;
    text-transform: uppercase;
    white-space: nowrap;
  }}
  .badge-green {{
    background: linear-gradient(135deg, rgba(34, 197, 94, 0.22), rgba(16, 185, 129, 0.08));
    color: #86EFAC;
    border: 1px solid rgba(74, 222, 128, 0.45);
    box-shadow: 0 0 18px rgba(34, 197, 94, 0.16);
  }}
  .badge-gold {{
    background: linear-gradient(135deg, rgba(245, 183, 0, 0.24), rgba(234, 179, 8, 0.08));
    color: #FDE047;
    border: 1px solid rgba(250, 204, 21, 0.50);
    box-shadow: 0 0 18px rgba(245, 183, 0, 0.18);
  }}
  .product-block {{
    display: flex;
    flex-direction: column;
    gap: 5px;
  }}
  .product-title {{
    font-size: {product_title_size}px;
    font-weight: 800;
    letter-spacing: -0.01em;
    color: #FFFFFF;
  }}
  .product-desc {{
    font-size: {product_sub_size}px;
    font-weight: 500;
    color: #CBD5E1;
    line-height: 1.38;
  }}

  /* Embossed Metallic Company Attribution Capsule */
  .company-capsule {{
    display: inline-flex;
    align-items: center;
    gap: 11px;
    padding: 9px 14px;
    border-radius: 13px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.10);
    width: 100%;
  }}
  .capsule-left {{
    border-left: 3px solid #22C55E;
  }}
  .capsule-right {{
    justify-content: flex-end;
    border-right: 3px solid #F5B700;
  }}
  .st-badge {{
    width: 36px;
    height: 36px;
    border-radius: 9px;
    background: #FFFFFF;
    padding: 3px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
  }}
  .st-badge img {{
    width: 100%;
    height: 100%;
    object-fit: contain;
  }}
  .bx-badge {{
    width: 36px;
    height: 36px;
    border-radius: 9px;
    background: linear-gradient(145deg, #161F33 0%, #090E1A 100%);
    border: 1px solid rgba(245, 183, 0, 0.65);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 900;
    font-size: 14px;
    color: #FFFFFF;
    flex-shrink: 0;
    box-shadow: 0 4px 14px rgba(245, 183, 0, 0.20);
  }}
  .company-role {{
    font-family: 'Consolas', ui-monospace, monospace;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.09em;
    color: #94A3B8;
    text-transform: uppercase;
    display: block;
    margin-bottom: 1px;
  }}
  .company-name {{
    font-size: {company_name_size}px;
    font-weight: 700;
    color: #FFFFFF;
    white-space: nowrap;
  }}

  /* Center Sculptural Bridge */
  .bridge-col {{
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }}
  .beam-top {{
    width: 1.5px;
    flex: 1;
    min-height: 18px;
    background: linear-gradient(180deg, rgba(74, 222, 128, 0) 0%, rgba(255, 255, 255, 0.45) 100%);
  }}
  .beam-bottom {{
    width: 1.5px;
    flex: 1;
    min-height: 18px;
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.45) 0%, rgba(245, 183, 0, 0) 100%);
  }}

  /* Open 3D Globe Showcase Window */
  .globe-window {{
    height: {globe_spacer};
    width: 100%;
    pointer-events: none;
  }}

  /* Bottom Editorial Strip */
  .footer-zone {{
    display: flex;
    flex-direction: column;
    gap: 12px;
  }}
  .feature-ticker {{
    display: flex;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
    gap: 14px;
    font-family: 'Consolas', ui-monospace, monospace;
    font-size: {13 if is_banner else 12}px;
    font-weight: 700;
    letter-spacing: 0.11em;
    color: #E2E8F0;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.95);
  }}
  .star-emerald {{ color: #4ADE80; }}
  .star-gold {{ color: #FACC15; }}
  .urls-bar {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 22px;
    border-radius: 12px;
    background: rgba(5, 9, 17, 0.80);
    backdrop-filter: blur(12px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    font-family: 'Consolas', ui-monospace, monospace;
    font-size: {14 if is_banner else 12.5}px;
    font-weight: 700;
    color: #CBD5E1;
  }}
  .url-green {{ color: #4ADE80; }}
  .url-gold {{ color: #FACC15; }}
</style>
</head>
<body>
  <div class="canvas">
    <div class="artwork"></div>
    <div class="vignette"></div>
    <div class="grain"></div>
    <div class="reg-frame"></div>
    <div class="corner corner-tl"></div>
    <div class="corner corner-tr"></div>
    <div class="corner corner-bl"></div>
    <div class="corner corner-br"></div>

    <div class="stage">
      <!-- Top Hero -->
      <header class="hero">
        <div class="masthead-pill">
          {INDIA_FLAG_SVG}
          <span>INDIA</span>
          <span class="sep-dot"></span>
          <span>BRAZIL</span>
          {BRAZIL_FLAG_SVG}
          <span class="sep-dot"></span>
          <span>OFFICIAL PARTNERSHIP • DEC 2026</span>
        </div>

        <div class="title-stack">
          <span class="title-top">Global</span>
          <span class="title-bottom">Collaboration</span>
        </div>

        <div class="hero-flare">
          <span class="flare-line-l"></span>
          <span class="flare-diamond"></span>
          <span class="flare-line-r"></span>
        </div>

        <p class="tagline">
          Connecting India’s Digital Innovation with Brazil’s Growing Sports Commerce &amp; Merchant Ecosystem
        </p>
      </header>

      <!-- V3 Sculptural Chamfered Crystal-Obsidian Showcase Centerpiece -->
      <section class="prism-shell">
        <div class="prism-core">
          <div class="prism-dots"></div>
          <div class="prism-sheen"></div>

          <div class="prism-grid">
            <!-- Left Wing: WatBot by Sell Tech IND. Productions -->
            <div class="wing">
              <div class="wing-header">
                <img class="watbot-logo" src="{watbot_uri}" alt="WatBot Logo" />
                <span class="badge-pill badge-green">Featured Product</span>
              </div>
              <div class="product-block">
                <div class="product-title">WatBot</div>
                <div class="product-desc">Smarter Customer Conversations, Retention &amp; Business Growth</div>
              </div>
              <div class="company-capsule capsule-left">
                <div class="st-badge"><img src="{selltech_uri}" alt="Sell Tech IND. Productions" /></div>
                <div>
                  <span class="company-role">Developed By • India</span>
                  <span class="company-name">Sell Tech IND. Productions</span>
                </div>
              </div>
            </div>

            <!-- Center Orbital Crest -->
            <div class="bridge-col">
              <div class="beam-top"></div>
              {crest_html}
              <div class="beam-bottom"></div>
            </div>

            <!-- Right Wing: BALLX Store & Pro BALLX by BALLX -->
            <div class="wing wing-right">
              <div class="wing-header">
                <div class="ballx-logo">BALL<span class="gold-x">X</span></div>
                <span class="badge-pill badge-gold">Pro BALLX</span>
              </div>
              <div class="product-block">
                <div class="product-title">BALLX Store &amp; Pro BALLX</div>
                <div class="product-desc">Connecting Sports Clubs, Top Brands &amp; Local Merchants</div>
              </div>
              <div class="company-capsule capsule-right">
                <div>
                  <span class="company-role">Ecosystem Partner • Brazil</span>
                  <span class="company-name">BALLX &nbsp;•&nbsp; ballx.store</span>
                </div>
                <div class="bx-badge">B<span style="color:#F5B700">X</span></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Open Window Letting the 3D Globe & Light Ribbons Shine -->
      <div class="globe-window"></div>

      <!-- Bottom Editorial Bar (Zero Technical Jargon) -->
      <footer class="footer-zone">
        <div class="feature-ticker">
          <span>INDIA × BRAZIL</span>
          <span class="star-emerald">✦</span>
          <span>SMARTER CUSTOMER GROWTH</span>
          <span class="star-gold">✦</span>
          <span>EMPOWERING MERCHANTS &amp; CLUBS</span>
          <span class="star-emerald">✦</span>
          <span>GLOBAL VISION</span>
        </div>

        <div class="urls-bar">
          <div>
            <span class="url-green">watbot.selltechindproductions.in</span>
            &nbsp;&nbsp;•&nbsp;&nbsp;
            <span>selltechindproductions.in</span>
          </div>
          <div class="url-gold">ballx.store</div>
        </div>
      </footer>
    </div>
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


def main():
    vert_uri = to_data_uri(PLATE_VERTICAL, "image/jpeg")
    wide_uri = to_data_uri(PLATE_WIDE, "image/jpeg")
    watbot_uri = to_data_uri(WATBOT_LOGO_DARK, "image/png")
    selltech_uri = to_data_uri(SELLTECH_LOGO, "image/png")

    variants = [
        ("square", 1080, 1080, vert_uri, "Global_Collaboration_Square_1080x1080.png", "template_1080x1080.html"),
        ("portrait", 1080, 1350, vert_uri, "Global_Collaboration_Portrait_1080x1350.png", "template_1080x1350.html"),
        ("banner", 1920, 1080, wide_uri, "Global_Collaboration_Banner_1920x1080.png", "template_1920x1080.html"),
    ]

    exe = find_browser_executable()
    launch_opts = {"headless": True}
    if exe:
        launch_opts["executable_path"] = exe

    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_opts)
        try:
            for variant, w, h, plate_uri, png_name, html_name in variants:
                html_str = build_html(w, h, variant, plate_uri, watbot_uri, selltech_uri)
                html_path = PROMO_DIR / html_name
                html_path.write_text(html_str, encoding="utf-8")

                page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
                page.set_content(html_str, wait_until="load")
                page.screenshot(path=str(PROMO_DIR / png_name), type="png")
                page.close()
                print(f"Rendered V3 {png_name} ({w}x{h})")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
