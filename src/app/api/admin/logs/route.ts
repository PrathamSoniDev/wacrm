import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";

export async function GET(request: Request) {
  try {
    const { admin } = await requirePlatformAdmin();
    const url = new URL(request.url);
    const actionFilter = url.searchParams.get("action")?.trim() ?? "";

    let query = admin
      .from("platform_activity_logs")
      .select("id, admin_user_id, admin_email, action, target_type, target_id, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(200);

    if (actionFilter) {
      query = query.eq("action", actionFilter);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json(
        { error: "Failed to load activity logs" },
        { status: 500 },
      );
    }

    return NextResponse.json({ logs: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}
