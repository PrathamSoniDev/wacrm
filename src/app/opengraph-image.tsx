import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";

export const runtime = "nodejs";
export const alt = BRAND.fullName;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  const logoBytes = readFileSync(
    join(process.cwd(), "public", "brand", "watbot-logo.png"),
  );
  const logoSrc = `data:image/png;base64,${logoBytes.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 72px",
          background: "#0B1120",
          color: "#F8FAFC",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              background: "#FFFFFF",
              borderRadius: 18,
              padding: "14px 24px",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoSrc} alt={BRAND.fullName} width={340} height={121} />
          </div>
          <span
            style={{
              fontSize: 20,
              fontWeight: 700,
              color: "#25D366",
            }}
          >
            {BRAND.tagline}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 960 }}>
          <div
            style={{
              fontSize: 54,
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
              color: "#FFFFFF",
            }}
          >
            Turn WhatsApp Conversations Into Business Growth.
          </div>
          <div style={{ fontSize: 23, lineHeight: 1.4, color: "#CBD5E1" }}>
            Shared team inbox, contacts, sales pipelines, broadcasts, no-code
            automations, and AI-assisted replies — unified in one WhatsApp CRM.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid #1E293B",
            paddingTop: 22,
            fontSize: 18,
            color: "#94A3B8",
          }}
        >
          <span>{BRAND.category}</span>
          <span style={{ color: "#25D366", fontWeight: 600 }}>
            {BRAND.appHost}
          </span>
        </div>
      </div>
    ),
    { ...size },
  );
}
