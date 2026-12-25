import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import { getCanonicalUrl, getSiteUrl } from "@/lib/brand";
import { normalizeVerifiedPhone } from "@/lib/partner/ballx-store-tools";

export const dynamic = "force-dynamic";

const BRANDING = {
  text: "Powered by WatBot • Sell Tech",
  url: getCanonicalUrl("/"),
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function generateCoreWidgetKey(): string {
  return `wb_pub_${crypto.randomBytes(20).toString("hex")}`;
}

function buildEmbedCode(widgetKey: string): string {
  const baseUrl = getSiteUrl().replace(/\/+$/, "");
  return `<script async src="${baseUrl}/embed/watbot-widget.js" data-key="${widgetKey}"></script>`;
}

function parseDomains(raw: unknown): string[] {
  const list: string[] = Array.isArray(raw)
    ? raw.filter((v): v is string => typeof v === "string")
    : typeof raw === "string"
      ? raw.split(/[\n,;]+/)
      : [];

  const cleaned = list
    .map((entry) => {
      let s = entry.trim().toLowerCase();
      if (!s) return "";
      if (s === "*") return "*";
      s = s.replace(/^https?:\/\//, "").replace(/\/.*$/, "").trim();
      return s;
    })
    .filter(Boolean);

  return Array.from(new Set(cleaned)).slice(0, 30);
}

function serializeWidgetState(
  accountName: string,
  cfg: Record<string, unknown>,
  widgetKey: string,
  defaultPhone: string,
  aiConfigured: boolean,
) {
  const domains = Array.isArray(cfg.external_widget_domains)
    ? cfg.external_widget_domains.filter((d): d is string => typeof d === "string")
    : ["*"];

  const phoneRaw =
    typeof cfg.whatsapp_handoff_number === "string" && cfg.whatsapp_handoff_number.trim()
      ? cfg.whatsapp_handoff_number
      : defaultPhone;

  return {
    enabled: Boolean(cfg.external_widget_enabled),
    mode: cfg.external_widget_mode === "whatsapp_only" ? "whatsapp_only" : "ai_chat",
    widget_key: widgetKey,
    embed_code: buildEmbedCode(widgetKey),
    domains: domains.length > 0 ? domains : ["*"],
    title:
      typeof cfg.external_widget_title === "string" && cfg.external_widget_title.trim()
        ? cfg.external_widget_title
        : `${accountName} Support`,
    subtitle:
      typeof cfg.external_widget_subtitle === "string" && cfg.external_widget_subtitle.trim()
        ? cfg.external_widget_subtitle
        : "Instant AI & WhatsApp help",
    launcher_label:
      typeof cfg.external_widget_launcher === "string" && cfg.external_widget_launcher.trim()
        ? cfg.external_widget_launcher
        : "Chat with us",
    greeting:
      typeof cfg.external_widget_greeting === "string" && cfg.external_widget_greeting.trim()
        ? cfg.external_widget_greeting
        : "Hi! How can we help you today?",
    placeholder:
      typeof cfg.external_widget_placeholder === "string" && cfg.external_widget_placeholder.trim()
        ? cfg.external_widget_placeholder
        : "Type your message...",
    handoff_label:
      typeof cfg.external_widget_handoff_label === "string" && cfg.external_widget_handoff_label.trim()
        ? cfg.external_widget_handoff_label
        : "Continue on WhatsApp ↗",
    accent_color:
      typeof cfg.external_widget_accent === "string" && HEX_COLOR_RE.test(cfg.external_widget_accent)
        ? cfg.external_widget_accent
        : "#00C875",
    position: cfg.external_widget_position === "left" ? "left" : "right",
    whatsapp_handoff_number: normalizeVerifiedPhone(phoneRaw),
    ai_configured: aiConfigured,
    branding: BRANDING,
  };
}

export async function GET() {
  try {
    const ctx = await requireRole("viewer");
    const db = supabaseAdmin();

    const [{ data: account }, { data: waCfg }, { data: aiCfg }] = await Promise.all([
      db
        .from("accounts")
        .select("id, name, partner_source, partner_config")
        .eq("id", ctx.accountId)
        .maybeSingle(),
      db
        .from("whatsapp_config")
        .select("display_phone_number")
        .eq("account_id", ctx.accountId)
        .maybeSingle(),
      db
        .from("ai_configs")
        .select("id, is_enabled")
        .eq("account_id", ctx.accountId)
        .maybeSingle(),
    ]);

    const cfg = ((account?.partner_config ?? {}) as Record<string, unknown>) || {};
    let widgetKey =
      typeof cfg.external_widget_key === "string" ? cfg.external_widget_key.trim() : "";

    if (!widgetKey) {
      widgetKey = generateCoreWidgetKey();
      const nextCfg = {
        ...cfg,
        external_widget_key: widgetKey,
        external_widget_domains: Array.isArray(cfg.external_widget_domains)
          ? cfg.external_widget_domains
          : ["*"],
      };
      await db
        .from("accounts")
        .update({ partner_config: nextCfg })
        .eq("id", ctx.accountId);
    }

    const defaultPhone = normalizeVerifiedPhone(
      (waCfg?.display_phone_number as string | null) ?? "",
    );

    return NextResponse.json(
      serializeWidgetState(
        account?.name || ctx.account.name,
        cfg,
        widgetKey,
        defaultPhone,
        Boolean(aiCfg?.id),
      ),
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole("admin");
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const db = supabaseAdmin();
    const [{ data: account }, { data: waCfg }, { data: aiCfg }] = await Promise.all([
      db
        .from("accounts")
        .select("id, name, partner_source, partner_config")
        .eq("id", ctx.accountId)
        .maybeSingle(),
      db
        .from("whatsapp_config")
        .select("display_phone_number")
        .eq("account_id", ctx.accountId)
        .maybeSingle(),
      db
        .from("ai_configs")
        .select("id, is_enabled")
        .eq("account_id", ctx.accountId)
        .maybeSingle(),
    ]);

    const existing = ((account?.partner_config ?? {}) as Record<string, unknown>) || {};
    const widgetKey =
      typeof existing.external_widget_key === "string" && existing.external_widget_key.trim()
        ? existing.external_widget_key.trim()
        : generateCoreWidgetKey();

    const domains =
      "domains" in body
        ? parseDomains(body.domains)
        : Array.isArray(existing.external_widget_domains)
          ? (existing.external_widget_domains as string[])
          : ["*"];

    const accent =
      typeof body.accent_color === "string" && HEX_COLOR_RE.test(body.accent_color.trim())
        ? body.accent_color.trim()
        : typeof existing.external_widget_accent === "string"
          ? existing.external_widget_accent
          : "#00C875";

    const nextCfg: Record<string, unknown> = {
      ...existing,
      external_widget_key: widgetKey,
      external_widget_enabled:
        typeof body.enabled === "boolean"
          ? body.enabled
          : Boolean(existing.external_widget_enabled),
      external_widget_mode:
        body.mode === "whatsapp_only"
          ? "whatsapp_only"
          : body.mode === "ai_chat"
            ? "ai_chat"
            : existing.external_widget_mode === "whatsapp_only"
              ? "whatsapp_only"
              : "ai_chat",
      external_widget_domains: domains.length > 0 ? domains : ["*"],
      external_widget_title:
        typeof body.title === "string"
          ? body.title.trim().slice(0, 60)
          : existing.external_widget_title,
      external_widget_subtitle:
        typeof body.subtitle === "string"
          ? body.subtitle.trim().slice(0, 80)
          : existing.external_widget_subtitle,
      external_widget_launcher:
        typeof body.launcher_label === "string"
          ? body.launcher_label.trim().slice(0, 40)
          : existing.external_widget_launcher,
      external_widget_greeting:
        typeof body.greeting === "string"
          ? body.greeting.trim().slice(0, 400)
          : existing.external_widget_greeting,
      external_widget_placeholder:
        typeof body.placeholder === "string"
          ? body.placeholder.trim().slice(0, 80)
          : existing.external_widget_placeholder,
      external_widget_handoff_label:
        typeof body.handoff_label === "string"
          ? body.handoff_label.trim().slice(0, 60)
          : existing.external_widget_handoff_label,
      external_widget_accent: accent,
      external_widget_position:
        body.position === "left"
          ? "left"
          : body.position === "right"
            ? "right"
            : existing.external_widget_position === "left"
              ? "left"
              : "right",
      whatsapp_handoff_number:
        typeof body.whatsapp_handoff_number === "string"
          ? normalizeVerifiedPhone(body.whatsapp_handoff_number)
          : existing.whatsapp_handoff_number,
    };

    const { error: updateErr } = await db
      .from("accounts")
      .update({ partner_config: nextCfg })
      .eq("id", ctx.accountId);

    if (updateErr) {
      console.error("[PATCH /api/account/web-widget] update error:", updateErr);
      return NextResponse.json(
        { error: "Failed to save website widget settings." },
        { status: 500 },
      );
    }

    const defaultPhone = normalizeVerifiedPhone(
      (waCfg?.display_phone_number as string | null) ?? "",
    );

    return NextResponse.json(
      serializeWidgetState(
        account?.name || ctx.account.name,
        nextCfg,
        widgetKey,
        defaultPhone,
        Boolean(aiCfg?.id),
      ),
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole("admin");
    const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
    if (body?.action !== "rotate_key") {
      return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
    }

    const db = supabaseAdmin();
    const { data: account } = await db
      .from("accounts")
      .select("partner_config")
      .eq("id", ctx.accountId)
      .maybeSingle();

    const existing = ((account?.partner_config ?? {}) as Record<string, unknown>) || {};
    const newKey = generateCoreWidgetKey();

    const { error: updateErr } = await db
      .from("accounts")
      .update({
        partner_config: {
          ...existing,
          external_widget_key: newKey,
        },
      })
      .eq("id", ctx.accountId);

    if (updateErr) {
      return NextResponse.json({ error: "Failed to rotate key." }, { status: 500 });
    }

    return NextResponse.json({
      widget_key: newKey,
      embed_code: buildEmbedCode(newKey),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
