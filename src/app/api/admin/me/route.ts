import { NextResponse } from "next/server";
import { getPlatformAdmin } from "@/lib/admin/auth";

export async function GET() {
  try {
    const ctx = await getPlatformAdmin();
    if (!ctx) {
      return NextResponse.json({ isAdmin: false, role: null }, { status: 200 });
    }
    return NextResponse.json({ isAdmin: true, role: ctx.role }, { status: 200 });
  } catch (err) {
    console.error("[GET /api/admin/me] error:", err);
    return NextResponse.json({ isAdmin: false, role: null }, { status: 200 });
  }
}
