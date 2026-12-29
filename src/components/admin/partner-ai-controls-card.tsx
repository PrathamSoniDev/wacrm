"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Bot,
  Database,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

interface WorkspaceControl {
  accountId: string;
  name: string;
  externalMerchantId: string | null;
  plan: string | null;
  status: string | null;
  model: string;
  isActive: boolean;
  autoReplyEnabled: boolean;
  autoReplyMaxPerConversation: number;
  thinkingLevel: string;
  semanticSearchEnabled: boolean;
  faqFirstHandoff: boolean;
  locationContextEnabled: boolean;
  partnerToolsEnabled: boolean;
  raffleToolsEnabled: boolean;
  hasPlatformBotKey: boolean;
  kbDocsCount: number;
  kbChunksCount: number;
  kbEmbeddedChunksCount: number;
}

export function PartnerAiControlsCard() {
  const [workspaces, setWorkspaces] = useState<WorkspaceControl[]>([]);
  const [models, setModels] = useState<string[]>([
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
  ]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [draft, setDraft] = useState<WorkspaceControl | null>(null);
  const [platformBotKey, setPlatformBotKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reindexing, setReindexing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/ballx/controls", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load controls");
      const list = (body.workspaces ?? []) as WorkspaceControl[];
      setWorkspaces(list);
      if (Array.isArray(body.availableModels) && body.availableModels.length > 0) {
        setModels(body.availableModels);
      }
      if (list.length > 0) {
        const preferred =
          list.find((w) => w.externalMerchantId === "ballx-store-main") ??
          list.find((w) => w.accountId === selectedId) ??
          list[0];
        setSelectedId((prev) =>
          prev && list.some((w) => w.accountId === prev)
            ? prev
            : preferred.accountId,
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load controls");
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const match = workspaces.find((w) => w.accountId === selectedId) ?? null;
    setDraft(match ? { ...match } : null);
    setPlatformBotKey("");
  }, [selectedId, workspaces]);

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/ballx/controls", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: draft.accountId,
          model: draft.model,
          thinkingLevel: draft.thinkingLevel,
          autoReplyEnabled: draft.autoReplyEnabled,
          autoReplyMaxPerConversation: draft.autoReplyMaxPerConversation,
          semanticSearchEnabled: draft.semanticSearchEnabled,
          faqFirstHandoff: draft.faqFirstHandoff,
          locationContextEnabled: draft.locationContextEnabled,
          partnerToolsEnabled: draft.partnerToolsEnabled,
          raffleToolsEnabled: draft.raffleToolsEnabled,
          ...(platformBotKey.trim()
            ? { platformBotKey: platformBotKey.trim() }
            : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to save controls");
      toast.success("Partner AI controls saved");
      setPlatformBotKey("");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save controls");
    } finally {
      setSaving(false);
    }
  };

  const handleReindex = async () => {
    if (!draft) return;
    setReindexing(true);
    try {
      const res = await fetch("/api/admin/ballx/controls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reindex_kb",
          accountId: draft.accountId,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Re-index failed");
      toast.success(
        `Embedded ${body.chunksEmbedded} chunks across ${body.docsProcessed} docs`,
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Re-index failed");
    } finally {
      setReindexing(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Bot className="size-4 text-primary" />
            AI Model, Tools &amp; Knowledge Controls
          </CardTitle>
          {draft ? (
            <Badge variant="outline" className="font-mono text-[11px]">
              {draft.kbEmbeddedChunksCount}/{draft.kbChunksCount} embedded
            </Badge>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={load}
            disabled={loading}
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {draft ? (
            <Button
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="gap-1.5"
            >
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Save className="size-3.5" />
              )}
              Save Controls
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent>
        {loading && !draft ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="size-5 animate-spin text-primary" />
          </div>
        ) : !draft ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No BALLX workspaces provisioned yet.
          </p>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="bxw-ctrl-ws" className="text-xs">
                  Workspace
                </Label>
                <select
                  id="bxw-ctrl-ws"
                  value={selectedId}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  {workspaces.map((w) => (
                    <option key={w.accountId} value={w.accountId}>
                      {w.name} ({w.externalMerchantId ?? w.accountId.slice(0, 8)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bxw-ctrl-model" className="text-xs">
                  Gemini Model
                </Label>
                <select
                  id="bxw-ctrl-model"
                  value={draft.model}
                  onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  {Array.from(new Set([draft.model, ...models])).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bxw-ctrl-think" className="text-xs">
                  Reasoning / Thinking Level
                </Label>
                <select
                  id="bxw-ctrl-think"
                  value={draft.thinkingLevel}
                  onChange={(e) =>
                    setDraft({ ...draft, thinkingLevel: e.target.value })
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="">Default (Model managed)</option>
                  <option value="low">low (Fastest / Hydrogen min)</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bxw-ctrl-cap" className="text-xs">
                  Max Auto-Replies / Thread (0 = Unlimited)
                </Label>
                <div className="flex gap-1.5">
                  <Input
                    id="bxw-ctrl-cap"
                    type="number"
                    min={0}
                    max={10000}
                    value={draft.autoReplyMaxPerConversation}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        autoReplyMaxPerConversation: Math.max(
                          0,
                          Number.parseInt(e.target.value, 10) || 0,
                        ),
                      })
                    }
                    className="h-9 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 px-2 text-[11px]"
                    onClick={() =>
                      setDraft({ ...draft, autoReplyMaxPerConversation: 0 })
                    }
                  >
                    ∞
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  key: "semanticSearchEnabled" as const,
                  label: "Semantic Vector Search",
                  desc: "Gemini 1536-dim KB embeddings",
                },
                {
                  key: "faqFirstHandoff" as const,
                  label: "FAQ-First Handoff",
                  desc: "Answer from FAQ first; hand off on request",
                },
                {
                  key: "locationContextEnabled" as const,
                  label: "Location Pin Context",
                  desc: "Feed WhatsApp lat/lng pins to AI",
                },
                {
                  key: "partnerToolsEnabled" as const,
                  label: "Dynamic Partner Tools",
                  desc: "GET /ferramentas, POST /ferramenta/acao, /parceiros/perto",
                },
                {
                  key: "raffleToolsEnabled" as const,
                  label: "BALLX Rifa 2.7.2 Tools",
                  desc: "Raffle routes + /rifa/avisos delivery",
                },
                {
                  key: "autoReplyEnabled" as const,
                  label: "WhatsApp Auto-Reply",
                  desc: "Enable automated inbound replies",
                },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">
                      {item.label}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {item.desc}
                    </p>
                  </div>
                  <Switch
                    checked={draft[item.key]}
                    onCheckedChange={(checked) =>
                      setDraft({ ...draft, [item.key]: Boolean(checked) })
                    }
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-3.5 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1 space-y-1.5">
                <div className="flex items-center gap-2">
                  <Label htmlFor="bxw-ctrl-pkey" className="text-xs">
                    BALLX Platform Bot Key (optional, enables loja=todas)
                  </Label>
                  <Badge variant={draft.hasPlatformBotKey ? "outline" : "secondary"} className="text-[10px]">
                    {draft.hasPlatformBotKey ? "Configured" : "Using Store Key"}
                  </Badge>
                </div>
                <Input
                  id="bxw-ctrl-pkey"
                  type="password"
                  value={platformBotKey}
                  onChange={(e) => setPlatformBotKey(e.target.value)}
                  placeholder="Leave blank to keep existing encrypted key"
                  className="h-9 max-w-md text-xs"
                />
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleReindex}
                disabled={reindexing}
                className="gap-1.5"
              >
                {reindexing ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Database className="size-3.5" />
                )}
                Re-index KB ({draft.kbDocsCount} docs)
                <Sparkles className="size-3 text-primary" />
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
