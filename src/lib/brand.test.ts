import { describe, expect, it, afterEach } from "vitest";
import {
  BRAND,
  getCanonicalUrl,
  getSiteUrl,
  getWhatsAppSupportUrl,
} from "./brand";

describe("BRAND config", () => {
  const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;

  afterEach(() => {
    if (originalSiteUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
    }
    if (originalAppUrl === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
    }
  });

  it("exposes official WatBot and Sell Tech IND. Productions metadata", () => {
    expect(BRAND.name).toBe("WatBot");
    expect(BRAND.companyName).toBe("Sell Tech IND. Productions");
    expect(BRAND.appUrl).toBe("https://watbot.selltechindproductions.in");
    expect(BRAND.appHost).toBe("watbot.selltechindproductions.in");
    expect(BRAND.phoneDisplay).toBe("+91 8107734889");
    expect(BRAND.phoneHref).toBe("tel:+918107734889");
    expect(BRAND.emailHref).toBe("mailto:info@selltechindproductions.in");
    expect(BRAND.website).toBe("https://selltechindproductions.in/");
  });

  it("builds the exact international WhatsApp support URL", () => {
    const url = getWhatsAppSupportUrl();
    expect(url.startsWith("https://wa.me/918107734889?text=")).toBe(true);
    expect(decodeURIComponent(url.split("?text=")[1])).toBe(
      BRAND.whatsappDefaultMessage,
    );
  });

  it("resolves getSiteUrl and canonical URLs cleanly", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(getSiteUrl()).toBe("https://watbot.selltechindproductions.in");
    expect(getCanonicalUrl("/")).toBe(
      "https://watbot.selltechindproductions.in/",
    );
    expect(getCanonicalUrl("/support")).toBe(
      "https://watbot.selltechindproductions.in/support",
    );

    process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com///";
    expect(getSiteUrl()).toBe("https://app.example.com");

    process.env.NEXT_PUBLIC_SITE_URL = "https://watbot.example.com///";
    expect(getSiteUrl()).toBe("https://watbot.example.com");
    expect(getCanonicalUrl("/")).toBe("https://watbot.example.com/");
  });
});
