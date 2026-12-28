import { BRAND, getCanonicalUrl, getSiteUrl, getWhatsAppSupportUrl } from "@/lib/brand";
import {
  HOME_FAQS,
  HOME_HOW_IT_WORKS,
  LOCAL_SEO_PLACEHOLDERS,
  ROUTES_SEO,
  isVerifiedValue,
  type PublicRouteKey,
} from "@/config/seo.config";

export interface BreadcrumbItem {
  name: string;
  path: string;
}

function getIds() {
  const siteUrl = getSiteUrl();
  const homeUrl = getCanonicalUrl("/");
  return {
    siteUrl,
    homeUrl,
    organizationId: `${homeUrl}#organization`,
    localBusinessId: `${homeUrl}#localbusiness`,
    websiteId: `${homeUrl}#website`,
    softwareId: `${homeUrl}#software`,
  };
}

function buildVerifiedSameAs(): string[] {
  const candidates = [
    BRAND.website,
    LOCAL_SEO_PLACEHOLDERS.googleBusinessProfileUrl,
    LOCAL_SEO_PLACEHOLDERS.sameAsInstagram,
    LOCAL_SEO_PLACEHOLDERS.sameAsLinkedIn,
    LOCAL_SEO_PLACEHOLDERS.sameAsX,
    LOCAL_SEO_PLACEHOLDERS.sameAsYouTube,
  ];
  return candidates.filter((entry) => isVerifiedValue(entry));
}

function buildVerifiedPostalAddress(): Record<string, string> | undefined {
  const { streetAddress, addressLocality, addressRegion, postalCode, addressCountry } =
    LOCAL_SEO_PLACEHOLDERS;
  const hasAnyAddress =
    isVerifiedValue(streetAddress) ||
    isVerifiedValue(addressLocality) ||
    isVerifiedValue(addressRegion) ||
    isVerifiedValue(postalCode);

  if (!hasAnyAddress) {
    return undefined;
  }

  return {
    "@type": "PostalAddress",
    ...(isVerifiedValue(streetAddress) ? { streetAddress } : {}),
    ...(isVerifiedValue(addressLocality) ? { addressLocality } : {}),
    ...(isVerifiedValue(addressRegion) ? { addressRegion } : {}),
    ...(isVerifiedValue(postalCode) ? { postalCode } : {}),
    addressCountry,
  };
}

function buildCoreEntities() {
  const ids = getIds();
  const sameAs = buildVerifiedSameAs();
  const address = buildVerifiedPostalAddress();
  const logoUrl = `${ids.siteUrl}${BRAND.logoPath}`;
  const supportUrl = getCanonicalUrl("/support");

  const organizationNode: Record<string, unknown> = {
    "@type": "Organization",
    "@id": ids.organizationId,
    name: BRAND.companyName,
    url: BRAND.website,
    logo: {
      "@type": "ImageObject",
      url: logoUrl,
    },
    email: BRAND.email,
    telephone: BRAND.phoneDisplay,
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        telephone: BRAND.phoneDisplay,
        email: BRAND.email,
        url: supportUrl,
        availableLanguage: ["English", "Hindi"],
        areaServed: ["IN", "BR"],
      },
      {
        "@type": "ContactPoint",
        contactType: "WhatsApp support",
        url: getWhatsAppSupportUrl(),
        availableLanguage: ["English"],
      },
    ],
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  const localBusinessNode: Record<string, unknown> = {
    "@type": "ProfessionalService",
    "@id": ids.localBusinessId,
    name: BRAND.fullName,
    url: ids.homeUrl,
    image: logoUrl,
    email: BRAND.email,
    telephone: BRAND.phoneDisplay,
    parentOrganization: { "@id": ids.organizationId },
    areaServed: [
      { "@type": "Country", name: "India" },
      { "@type": "Country", name: "Brazil" },
    ],
    ...(address ? { address } : {}),
    ...(isVerifiedValue(LOCAL_SEO_PLACEHOLDERS.openingHours)
      ? { openingHours: LOCAL_SEO_PLACEHOLDERS.openingHours }
      : {}),
  };

  const websiteNode: Record<string, unknown> = {
    "@type": "WebSite",
    "@id": ids.websiteId,
    name: BRAND.fullName,
    alternateName: BRAND.name,
    url: ids.homeUrl,
    publisher: { "@id": ids.organizationId },
    inLanguage: "en",
  };

  const softwareNode: Record<string, unknown> = {
    "@type": "SoftwareApplication",
    "@id": ids.softwareId,
    name: BRAND.name,
    alternateName: BRAND.fullName,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "WhatsApp CRM & Business Automation Platform",
    operatingSystem: "Web",
    url: ids.homeUrl,
    image: `${ids.siteUrl}/opengraph-image`,
    description:
      "WhatsApp CRM & Business Automation Platform by Sell Tech IND. Productions featuring shared team inbox, contacts, sales pipelines, broadcasts, automations, and AI-assisted replies.",
    creator: { "@id": ids.organizationId },
    publisher: { "@id": ids.organizationId },
    offers: [
      {
        "@type": "Offer",
        name: "WatBot Starter Plan",
        price: "499",
        priceCurrency: "INR",
        availability: "https://schema.org/InStock",
        url: `${ids.siteUrl}/signup?plan=starter`,
        category: "Monthly Workspace Subscription",
        priceSpecification: {
          "@type": "UnitPriceSpecification",
          price: "499",
          priceCurrency: "INR",
          unitText: "MONTH",
        },
      },
      {
        "@type": "Offer",
        name: "WatBot Pro Plan",
        price: "899",
        priceCurrency: "INR",
        availability: "https://schema.org/InStock",
        url: `${ids.siteUrl}/signup?plan=pro`,
        category: "Monthly Workspace Subscription",
        priceSpecification: {
          "@type": "UnitPriceSpecification",
          price: "899",
          priceCurrency: "INR",
          unitText: "MONTH",
        },
      },
    ],
    featureList: [
      "Shared WhatsApp Business Team Inbox",
      "Contact CRM with Tags and Custom Attributes",
      "Kanban Sales Pipeline Management",
      "Approved WhatsApp Template Broadcasts",
      "Rule-Based Workflow Automations and Visual Flows",
      "BYOK AI Drafts, Auto-Replies, and Knowledge Base",
      "REST API v1 and HMAC-Signed Outbound Webhooks",
      "Automated Monthly Performance Email Reports",
    ],
  };

  return {
    ids,
    organizationNode,
    localBusinessNode,
    websiteNode,
    softwareNode,
  };
}

export function buildHomeSchemaGraph() {
  const { ids, organizationNode, localBusinessNode, websiteNode, softwareNode } =
    buildCoreEntities();
  const route = ROUTES_SEO.home;
  const pageUrl = getCanonicalUrl(route.path);

  const webPageNode = {
    "@type": "WebPage",
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name: route.title,
    description: route.description,
    isPartOf: { "@id": ids.websiteId },
    about: { "@id": ids.softwareId },
    primaryImageOfPage: {
      "@type": "ImageObject",
      url: `${ids.siteUrl}/opengraph-image`,
    },
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: ["h1", "[data-speakable='true']"],
    },
  };

  const breadcrumbNode = {
    "@type": "BreadcrumbList",
    "@id": `${pageUrl}#breadcrumb`,
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: pageUrl,
      },
    ],
  };

  const faqNode = {
    "@type": "FAQPage",
    "@id": `${pageUrl}#faq`,
    mainEntity: HOME_FAQS.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  const howToNode = {
    "@type": "HowTo",
    "@id": `${pageUrl}#howto`,
    name: "How to Get Started with WatBot WhatsApp CRM",
    description:
      "Connect your WhatsApp Business Account, organize customer conversations, automate replies, and track performance in four steps.",
    step: HOME_HOW_IT_WORKS.map((item, index) => ({
      "@type": "HowToStep",
      position: index + 1,
      name: item.title,
      text: item.description,
    })),
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      organizationNode,
      localBusinessNode,
      websiteNode,
      softwareNode,
      webPageNode,
      breadcrumbNode,
      faqNode,
      howToNode,
    ],
  };
}

export function buildSubpageSchemaGraph({
  routeKey,
  breadcrumbs,
}: {
  routeKey: Exclude<PublicRouteKey, "home">;
  breadcrumbs: BreadcrumbItem[];
}) {
  const { ids, organizationNode, localBusinessNode, websiteNode, softwareNode } =
    buildCoreEntities();
  const route = ROUTES_SEO[routeKey];
  const pageUrl = getCanonicalUrl(route.path);

  const webPageNode = {
    "@type": "WebPage",
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name: route.title,
    description: route.description,
    isPartOf: { "@id": ids.websiteId },
    about: { "@id": ids.softwareId },
    breadcrumb: { "@id": `${pageUrl}#breadcrumb` },
  };

  const breadcrumbNode = {
    "@type": "BreadcrumbList",
    "@id": `${pageUrl}#breadcrumb`,
    itemListElement: breadcrumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: getCanonicalUrl(crumb.path),
    })),
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      organizationNode,
      localBusinessNode,
      websiteNode,
      softwareNode,
      webPageNode,
      breadcrumbNode,
    ],
  };
}
