"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface WidgetState {
  enabled: boolean;
  mode: "ai_chat" | "whatsapp_only";
  widget_key: string;
  embed_code: string;
  domains: string[];
  title: string;
  subtitle: string;
  launcher_label: string;
  greeting: string;
  placeholder: string;
  handoff_label: string;
  accent_color: string;
  position: "left" | "right";
  whatsapp_handoff_number: string;
  ai_configured: boolean;
  branding: { text: string; url: string };
}

export function WebWidgetSettings() {
  const t = useTranslations("WebWidget");
  const { canEditSettings } = useAuth();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [copied, setCopied] = useState(false);

  const [enabled, setEnabled] = useState(false);
  const [mode, setMode] = useState<"ai_chat" | "whatsapp_only">("ai_chat");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [launcherLabel, setLauncherLabel] = useState("Chat with us");
  const [greeting, setGreeting] = useState("");
  const [placeholder, setPlaceholder] = useState("Type your message...");
  const [handoffLabel, setHandoffLabel] = useState("Continue on WhatsApp ↗");
  const [accentColor, setAccentColor] = useState("#00C875");
  const [position, setPosition] = useState<"left" | "right">("right");
  const [phone, setPhone] = useState("");
  const [domainsText, setDomainsText] = useState("*");
  const [embedCode, setEmbedCode] = useState("");
  const [aiConfigured, setAiConfigured] = useState(false);
  const [brandText, setBrandText] = useState("Powered by WatBot • Sell Tech");

  const applyState = (data: WidgetState) => {
    setEnabled(Boolean(data.enabled));
    setMode(data.mode === "whatsapp_only" ? "whatsapp_only" : "ai_chat");
    setTitle(data.title);
    setSubtitle(data.subtitle);
    setLauncherLabel(data.launcher_label);
    setGreeting(data.greeting);
    setPlaceholder(data.placeholder);
    setHandoffLabel(data.handoff_label);
    setAccentColor(data.accent_color || "#00C875");
    setPosition(data.position === "left" ? "left" : "right");
    setPhone(data.whatsapp_handoff_number || "");
    setDomainsText((data.domains ?? ["*"]).join("\n"));
    setEmbedCode(data.embed_code);
    setAiConfigured(Boolean(data.ai_configured));
    setBrandText(data.branding?.text || "Powered by WatBot • Sell Tech");
  };

  useEffect(() => {
    let active = true;
    fetch("/api/account/web-widget")
      .then(async (r) => {
        if (!r.ok) throw new Error("load");
        return (await r.json()) as WidgetState;
      })
      .then((data) => {
        if (active) applyState(data);
      })
      .catch(() => {
        if (active) toast.error(t("loadError"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [t]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSettings) return;
    setSaving(true);
    try {
      const res = await fetch("/api/account/web-widget", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          mode,
          title,
          subtitle,
          launcher_label: launcherLabel,
          greeting,
          placeholder,
          handoff_label: handoffLabel,
          accent_color: accentColor,
          position,
          whatsapp_handoff_number: phone,
          domains: domainsText,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(body.error || t("saveError"));
        return;
      }
      const data = (await res.json()) as WidgetState;
      applyState(data);
      toast.success(t("saved"));
    } catch {
      toast.error(t("saveError"));
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!embedCode) return;
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopied(true);
      toast.success(t("copied"));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Unable to copy automatically — please select and copy the code.");
    }
  };

  const handleRotate = async () => {
    if (!canEditSettings || !window.confirm(t("rotateConfirm"))) return;
    setRotating(true);
    try {
      const res = await fetch("/api/account/web-widget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotate_key" }),
      });
      if (!res.ok) {
        toast.error(t("saveError"));
        return;
      }
      const data = (await res.json()) as { embed_code: string };
      setEmbedCode(data.embed_code);
      toast.success(t("rotated"));
    } catch {
      toast.error(t("saveError"));
    } finally {
      setRotating(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-primary" />
          Loading website widget...
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Copy Code Card */}
      <Card className="border-primary/30 bg-primary/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-foreground">
            <Code2 className="size-4 text-primary" />
            {t("embedTitle")}
          </CardTitle>
          <CardDescription>{t("embedDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
            <pre className="flex-1 overflow-x-auto rounded-lg border border-border bg-[#07110d] px-4 py-3 font-mono text-xs text-[#6ee7b7]">
              <code>{embedCode}</code>
            </pre>
            <Button
              type="button"
              onClick={handleCopy}
              className="shrink-0 gap-2 sm:self-center"
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? t("copied") : t("copyCode")}
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{t("brandingNote", { brand: brandText })}</span>
            {canEditSettings ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRotate}
                disabled={rotating}
                className="gap-1.5"
              >
                <RefreshCw
                  className={`size-3.5 ${rotating ? "animate-spin" : ""}`}
                />
                {t("rotateKey")}
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {!aiConfigured && mode === "ai_chat" ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{t("aiMissingWarn")}</span>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Settings Form */}
        <Card className="xl:col-span-7">
          <CardHeader>
            <CardTitle className="text-foreground">{t("title")}</CardTitle>
            <CardDescription>{t("subtitle")}</CardDescription>
          </CardHeader>
          <CardContent>
            {!canEditSettings ? (
              <p className="mb-4 rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                {t("readOnlyNote")}
              </p>
            ) : null}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/40 p-4">
                <div className="min-w-0">
                  <Label className="text-sm font-semibold text-foreground">
                    {t("enabledLabel")}
                  </Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t("enabledDesc")}
                  </p>
                </div>
                <Switch
                  checked={enabled}
                  onCheckedChange={setEnabled}
                  disabled={!canEditSettings}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ww-mode">{t("modeLabel")}</Label>
                  <select
                    id="ww-mode"
                    value={mode}
                    onChange={(e) =>
                      setMode(
                        e.target.value === "whatsapp_only"
                          ? "whatsapp_only"
                          : "ai_chat",
                      )
                    }
                    disabled={!canEditSettings}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="ai_chat">{t("modeAi")}</option>
                    <option value="whatsapp_only">{t("modeWa")}</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ww-position">{t("positionField")}</Label>
                  <select
                    id="ww-position"
                    value={position}
                    onChange={(e) =>
                      setPosition(e.target.value === "left" ? "left" : "right")
                    }
                    disabled={!canEditSettings}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="right">{t("posRight")}</option>
                    <option value="left">{t("posLeft")}</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ww-title">{t("titleField")}</Label>
                  <Input
                    id="ww-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    disabled={!canEditSettings}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ww-subtitle">{t("subtitleField")}</Label>
                  <Input
                    id="ww-subtitle"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    disabled={!canEditSettings}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ww-launcher">{t("launcherField")}</Label>
                  <Input
                    id="ww-launcher"
                    value={launcherLabel}
                    onChange={(e) => setLauncherLabel(e.target.value)}
                    disabled={!canEditSettings}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ww-accent">{t("accentField")}</Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={t("accentField")}
                      value={/^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : "#00C875"}
                      onChange={(e) => setAccentColor(e.target.value)}
                      disabled={!canEditSettings}
                      className="h-10 w-12 cursor-pointer rounded-md border border-input bg-background p-1"
                    />
                    <Input
                      id="ww-accent"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      disabled={!canEditSettings}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ww-greeting">{t("greetingField")}</Label>
                <Textarea
                  id="ww-greeting"
                  rows={2}
                  value={greeting}
                  onChange={(e) => setGreeting(e.target.value)}
                  disabled={!canEditSettings}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ww-phone">{t("phoneField")}</Label>
                  <Input
                    id="ww-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="919876543210"
                    disabled={!canEditSettings}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {t("phoneHint")}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ww-handoff">{t("handoffLabelField")}</Label>
                  <Input
                    id="ww-handoff"
                    value={handoffLabel}
                    onChange={(e) => setHandoffLabel(e.target.value)}
                    disabled={!canEditSettings}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ww-domains">{t("domainsField")}</Label>
                <Textarea
                  id="ww-domains"
                  rows={3}
                  value={domainsText}
                  onChange={(e) => setDomainsText(e.target.value)}
                  placeholder="mybusiness.com&#10;*.mybusiness.com"
                  disabled={!canEditSettings}
                />
                <p className="text-[11px] text-muted-foreground">
                  {t("domainsHint")}
                </p>
              </div>

              {canEditSettings ? (
                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={saving} className="gap-2">
                    {saving ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : null}
                    {saving ? t("saving") : t("save")}
                  </Button>
                </div>
              ) : null}
            </form>
          </CardContent>
        </Card>

        {/* Live Interactive Preview */}
        <Card className="xl:col-span-5">
          <CardHeader>
            <CardTitle className="text-base text-foreground">
              {t("previewTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col items-end gap-3 rounded-xl border border-border bg-[#07100c] p-4">
              {/* Mock Panel */}
              <div className="w-full max-w-[320px] overflow-hidden rounded-2xl border border-white/12 bg-[#0c1411] text-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 bg-[#101c17] px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{title || "Support"}</p>
                    <p className="truncate text-[11px] text-zinc-400">
                      {subtitle || "Instant help"}
                    </p>
                  </div>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-sm">
                    ×
                  </span>
                </div>

                <div className="min-h-[140px] space-y-2 bg-[#09100d] p-4">
                  <div className="max-w-[85%] rounded-xl border border-white/10 bg-[#16241e] px-3 py-2 text-xs leading-relaxed text-zinc-100">
                    {greeting || "Hi! How can we help you today?"}
                  </div>
                </div>

                <div className="border-t border-white/10 bg-[#0d1914] px-3 py-2 text-center">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                    <MessageCircle className="size-3.5" />
                    {handoffLabel || "Continue on WhatsApp ↗"}
                  </span>
                </div>

                {mode === "ai_chat" ? (
                  <div className="flex items-center gap-2 border-t border-white/10 bg-[#101c17] px-3 py-2.5">
                    <div className="flex-1 rounded-full border border-white/15 bg-[#09100d] px-3 py-1.5 text-[11px] text-zinc-400">
                      {placeholder || "Type your message..."}
                    </div>
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full text-[#06120c]"
                      style={{
                        backgroundColor: /^#[0-9a-fA-F]{6}$/.test(accentColor)
                          ? accentColor
                          : "#00C875",
                      }}
                    >
                      <Send className="size-3.5" />
                    </span>
                  </div>
                ) : null}

                <div className="border-t border-white/5 bg-[#080e0b] px-3 py-1.5 text-center text-[10px] font-semibold text-zinc-400">
                  {brandText}
                </div>
              </div>

              {/* Mock Launcher Pill */}
              <div
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold text-[#06120c] shadow-lg ${
                  position === "left" ? "self-start" : "self-end"
                }`}
                style={{
                  backgroundColor: /^#[0-9a-fA-F]{6}$/.test(accentColor)
                    ? accentColor
                    : "#00C875",
                }}
              >
                <MessageCircle className="size-4" />
                {launcherLabel || "Chat with us"}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
