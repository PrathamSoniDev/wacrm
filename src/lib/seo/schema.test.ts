import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  HOME_FAQS,
  HOME_HOW_IT_WORKS,
  LOCAL_SEO_PLACEHOLDERS,
  ROUTES_SEO,
  buildRouteMetadata,
  isVerifiedValue,
} from "@/config/seo.config";
import { buildHomeSchemaGraph, buildSubpageSchemaGraph } from "@/lib/seo/schema";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

describe("SEO & Schema.org Graph", () => {
  it("keeps TODO_VERIFY_* placeholders out of serialized home JSON-LD", () => {
    const graph = buildHomeSchemaGraph();
    const serialized = JSON.stringify(graph);

    expect(serialized).not.toContain("TODO_VERIFY_");
    expect(isVerifiedValue(LOCAL_SEO_PLACEHOLDERS.streetAddress)).toBe(false);
    expect(isVerifiedValue("verified-value")).toBe(true);
  });

  it("emits unique @id values and required Schema.org types on the homepage", () => {
    const graph = buildHomeSchemaGraph();
    const nodes = graph["@graph"] as Array<Record<string, unknown>>;

    const types = nodes.map((n) => n["@type"]);
    expect(types).toContain("Organization");
    expect(types).toContain("ProfessionalService");
    expect(types).toContain("WebSite");
    expect(types).toContain("SoftwareApplication");
    expect(types).toContain("WebPage");
    expect(types).toContain("BreadcrumbList");
    expect(types).toContain("FAQPage");
    expect(types).toContain("HowTo");

    const ids = nodes.map((n) => n["@id"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps FAQPage and HowTo JSON-LD in 1:1 sync with exported UI datasets", () => {
    const graph = buildHomeSchemaGraph();
    const nodes = graph["@graph"] as Array<Record<string, unknown>>;

    const faqNode = nodes.find((n) => n["@type"] === "FAQPage") as {
      mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }>;
    };
    expect(faqNode.mainEntity).toHaveLength(HOME_FAQS.length);
    faqNode.mainEntity.forEach((item, index) => {
      expect(item.name).toBe(HOME_FAQS[index].question);
      expect(item.acceptedAnswer.text).toBe(HOME_FAQS[index].answer);
    });

    const howToNode = nodes.find((n) => n["@type"] === "HowTo") as {
      step: Array<{ name: string; text: string }>;
    };
    expect(howToNode.step).toHaveLength(HOME_HOW_IT_WORKS.length);
    howToNode.step.forEach((step, index) => {
      expect(step.name).toBe(HOME_HOW_IT_WORKS[index].title);
      expect(step.text).toBe(HOME_HOW_IT_WORKS[index].description);
    });
  });

  it("builds valid subpage graphs without TODO_VERIFY_* leaks", () => {
    const subpages: Array<{
      key: "about" | "support" | "privacy" | "terms";
      path: string;
      label: string;
    }> = [
      { key: "about", path: "/about", label: "About WatBot" },
      { key: "support", path: "/support", label: "Customer Support" },
      { key: "privacy", path: "/privacy", label: "Privacy Policy" },
      { key: "terms", path: "/terms", label: "Terms of Service" },
    ];

    for (const page of subpages) {
      const metadata = buildRouteMetadata(page.key);
      expect(metadata.alternates?.canonical).toBe(page.path);

      const graph = buildSubpageSchemaGraph({
        routeKey: page.key,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: page.label, path: page.path },
        ],
      });
      const serialized = JSON.stringify(graph);
      expect(serialized).not.toContain("TODO_VERIFY_");

      const nodes = graph["@graph"] as Array<Record<string, unknown>>;
      const breadcrumb = nodes.find((n) => n["@type"] === "BreadcrumbList") as {
        itemListElement: Array<{ position: number; name: string }>;
      };
      expect(breadcrumb.itemListElement).toHaveLength(2);
      expect(breadcrumb.itemListElement[1].name).toBe(page.label);
    }
  });
});

describe("Technical SEO & GEO Assets", () => {
  it("allows standard and AI search bots in robots() including llms.txt", () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];
    const agents = rules.map((r) => r.userAgent);

    for (const expectedAgent of [
      "*",
      "Googlebot",
      "Bingbot",
      "OAI-SearchBot",
      "ChatGPT-User",
      "PerplexityBot",
      "Claude-Web",
      "Applebot",
      "Google-Extended",
    ]) {
      expect(agents).toContain(expectedAgent);
    }

    for (const rule of rules) {
      expect(rule.allow).toContain("/llms.txt");
      expect(rule.allow).toContain("/llms-full.txt");
      expect(rule.disallow).toContain("/admin");
      expect(rule.disallow).toContain("/api/");
    }
  });

  it("includes every public marketing route in sitemap()", () => {
    const entries = sitemap();
    const urls = entries.map((e) => e.url);
    expect(entries).toHaveLength(Object.keys(ROUTES_SEO).length);
    expect(urls.some((u) => u.endsWith("/about"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/support"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/privacy"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/terms"))).toBe(true);
  });

  it("provides public/llms.txt and public/llms-full.txt GEO files", () => {
    const llmsPath = path.join(process.cwd(), "public", "llms.txt");
    const llmsFullPath = path.join(process.cwd(), "public", "llms-full.txt");

    expect(fs.existsSync(llmsPath)).toBe(true);
    expect(fs.existsSync(llmsFullPath)).toBe(true);

    const llmsContent = fs.readFileSync(llmsPath, "utf8");
    const llmsFullContent = fs.readFileSync(llmsFullPath, "utf8");

    expect(llmsContent).toContain("https://watbot.selltechindproductions.in/");
    expect(llmsContent).toContain("Sell Tech IND. Productions");
    expect(llmsFullContent).toContain("WatBot vs. Standard WhatsApp Business App");
  });
});
