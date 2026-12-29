import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";

function csvEscape(v: unknown): string {
  const str = v == null ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

type LogCategory = "admin" | "partner" | "ai" | "subscription" | "whatsapp";

function categorizeAction(action: string): LogCategory {
  const a = action.toLowerCase();
  if (a.startsWith("partner.")) return "partner";
  if (a.startsWith("ai.")) return "ai";
  if (a.startsWith("subscription.")) return "subscription";
  if (a.startsWith("whatsapp.")) return "whatsapp";
  return "admin";
}

interface LogRow {
  id: string;
  admin_user_id: string | null;
  admin_email: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export async function GET(request: Request) {
  try {
    const { admin } = await requirePlatformAdmin();
    const url = new URL(request.url);
    const categoryFilter = url.searchParams.get("category")?.trim().toLowerCase() ?? "all";
    const actionFilter = url.searchParams.get("action")?.trim().toLowerCase() ?? "";
    const searchFilter = url.searchParams.get("search")?.trim().toLowerCase() ?? "";
    const rangeDays = Math.min(
      365,
      Math.max(1, Number.parseInt(url.searchParams.get("range") ?? "30", 10) || 30),
    );
    const limit = Math.min(
      500,
      Math.max(1, Number.parseInt(url.searchParams.get("limit") ?? "200", 10) || 200),
    );
    const format = url.searchParams.get("format")?.trim().toLowerCase() ?? "";

    const cutoffIso = new Date(Date.now() - rangeDays * 86_400_000).toISOString();

    const { data, error } = await admin
      .from("platform_activity_logs")
      .select(
        "id, admin_user_id, admin_email, action, target_type, target_id, metadata, created_at",
      )
      .gte("created_at", cutoffIso)
      .order("created_at", { ascending: false })
      .limit(500);

    if (error) {
      return NextResponse.json(
        { error: "Failed to load activity logs" },
        { status: 500 },
      );
    }

    const rows = ((data ?? []) as LogRow[]).map((row) => ({
      ...row,
      category: categorizeAction(row.action),
      metadata:
        row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
          ? row.metadata
          : {},
    }));

    const countsByCategory: Record<string, number> = {
      all: rows.length,
      admin: 0,
      partner: 0,
      ai: 0,
      subscription: 0,
      whatsapp: 0,
    };
    for (const r of rows) {
      countsByCategory[r.category] = (countsByCategory[r.category] ?? 0) + 1;
    }

    const availableActions = Array.from(new Set(rows.map((r) => r.action))).sort();

    const filtered = rows.filter((r) => {
      if (categoryFilter && categoryFilter !== "all" && r.category !== categoryFilter) {
        return false;
      }
      if (actionFilter && r.action.toLowerCase() !== actionFilter) {
        return false;
      }
      if (searchFilter) {
        const hay = [
          r.action,
          r.admin_email ?? "",
          r.target_type,
          r.target_id ?? "",
          String(r.metadata.summary ?? ""),
          JSON.stringify(r.metadata),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(searchFilter)) return false;
      }
      return true;
    });

    const sliced = filtered.slice(0, limit);

    if (format === "csv") {
      const header = [
        "created_at",
        "category",
        "actor",
        "action",
        "target_type",
        "target_id",
        "metadata",
      ].join(",");
      const lines = sliced.map((r) =>
        [
          csvEscape(r.created_at),
          csvEscape(r.category),
          csvEscape(r.admin_email ?? r.admin_user_id ?? "system"),
          csvEscape(r.action),
          csvEscape(r.target_type),
          csvEscape(r.target_id ?? ""),
          csvEscape(JSON.stringify(r.metadata)),
        ].join(","),
      );
      return new NextResponse([header, ...lines].join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="watbot-platform-logs-${rangeDays}d.csv"`,
        },
      });
    }

    return NextResponse.json({
      logs: sliced,
      total: filtered.length,
      countsByCategory,
      availableActions,
      rangeDays,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
