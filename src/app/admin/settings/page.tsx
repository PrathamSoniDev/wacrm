"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

interface PlatformSettings {
  platform_name: string;
  brand_subtitle: string;
  brand_logo_url: string | null;
  primary_color: string;
  accent_color: string;
  company_name: string;
  official_website: string;
  support_email: string;
  support_phone: string;
  whatsapp_support_number: string;
  global_announcement: string | null;
  global_announcement_enabled: boolean;
  maintenance_mode: boolean;
  maintenance_message: string | null;
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [integrations, setIntegrations] = useState<{
    resendConfigured: boolean;
    resendFromEmail: string | null;
    cronConfigured: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/settings", { cache: "no-store" });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || "Failed to load settings");
        setSettings(body.settings);
        setIntegrations(body.integrations);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Save failed");
      setSettings(body.settings);
      toast.success("Platform configuration updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-7 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Platform Configuration
        </h1>
        <p className="text-sm text-muted-foreground">
          Global WatBot branding, Sell Tech IND. Productions support metadata,
          announcements, and integration status.
        </p>
      </div>

      {/* Integration status (read-only flags, never exposes secrets) */}
      <Card>
        <CardHeader>
          <CardTitle>Email &amp; Scheduler Configuration Status</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-4 text-sm">
          <div className="flex items-center gap-2">
            <span>Resend Email API:</span>
            <Badge
              variant={integrations?.resendConfigured ? "default" : "destructive"}
            >
              {integrations?.resendConfigured ? "Configured" : "Not Configured"}
            </Badge>
            {integrations?.resendFromEmail ? (
              <span className="text-xs text-muted-foreground">
                ({integrations.resendFromEmail})
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <span>Monthly Report Cron Secret:</span>
            <Badge
              variant={integrations?.cronConfigured ? "default" : "outline"}
            >
              {integrations?.cronConfigured ? "Configured" : "Missing"}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Brand &amp; Support Settings</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Platform Name</Label>
              <Input
                value={settings.platform_name}
                onChange={(e) =>
                  setSettings({ ...settings, platform_name: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Brand Subtitle</Label>
              <Input
                value={settings.brand_subtitle}
                onChange={(e) =>
                  setSettings({ ...settings, brand_subtitle: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Company Name</Label>
              <Input
                value={settings.company_name}
                onChange={(e) =>
                  setSettings({ ...settings, company_name: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Official Website</Label>
              <Input
                value={settings.official_website}
                onChange={(e) =>
                  setSettings({ ...settings, official_website: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Support Email</Label>
              <Input
                value={settings.support_email}
                onChange={(e) =>
                  setSettings({ ...settings, support_email: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Support Phone</Label>
              <Input
                value={settings.support_phone}
                onChange={(e) =>
                  setSettings({ ...settings, support_phone: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>WhatsApp Support Number (E.164 digits)</Label>
              <Input
                value={settings.whatsapp_support_number}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    whatsapp_support_number: e.target.value,
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Brand Logo URL (optional)</Label>
              <Input
                value={settings.brand_logo_url ?? ""}
                placeholder="https://..."
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    brand_logo_url: e.target.value || null,
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Primary Brand Color</Label>
              <Input
                value={settings.primary_color}
                onChange={(e) =>
                  setSettings({ ...settings, primary_color: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Accent Brand Color</Label>
              <Input
                value={settings.accent_color}
                onChange={(e) =>
                  setSettings({ ...settings, accent_color: e.target.value })
                }
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Announcements &amp; Maintenance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Global Announcement Banner</p>
                <p className="text-xs text-muted-foreground">
                  Publish an informational announcement across platform settings.
                </p>
              </div>
              <Switch
                checked={settings.global_announcement_enabled}
                onCheckedChange={(checked) =>
                  setSettings({
                    ...settings,
                    global_announcement_enabled: checked,
                  })
                }
              />
            </div>
            <Input
              value={settings.global_announcement ?? ""}
              placeholder="Announcement text..."
              onChange={(e) =>
                setSettings({
                  ...settings,
                  global_announcement: e.target.value || null,
                })
              }
            />

            <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
              <div>
                <p className="text-sm font-medium">Platform Maintenance Mode</p>
                <p className="text-xs text-muted-foreground">
                  Flag scheduled maintenance windows cleanly.
                </p>
              </div>
              <Switch
                checked={settings.maintenance_mode}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, maintenance_mode: checked })
                }
              />
            </div>
            <Input
              value={settings.maintenance_message ?? ""}
              placeholder="Maintenance notice..."
              onChange={(e) =>
                setSettings({
                  ...settings,
                  maintenance_message: e.target.value || null,
                })
              }
            />
          </CardContent>
        </Card>

        <Button type="submit" disabled={saving}>
          {saving ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Save className="size-4" />
          )}
          Save Platform Configuration
        </Button>
      </form>
    </div>
  );
}
