import type { Metadata } from 'next';
import { BRAND, getCanonicalUrl, getSiteUrl } from '@/lib/brand';

export const GOOGLE_SITE_VERIFICATION =
  'hbBFpEdmsNewp_nd6wGWpyIutgAYbdW4ObJ9W9gkQa4';

/**
 * Unverified Local / Entity SEO fields guarded by `isVerifiedValue()`.
 * Replace each `TODO_VERIFY_*` constant once confirmed with Sell Tech IND. Productions;
 * `buildHomeSchemaGraph()` and `buildSubpageSchemaGraph()` automatically omit unverified values
 * so placeholder strings never leak into rendered Schema.org JSON-LD.
 */
export const LOCAL_SEO_PLACEHOLDERS = {
  streetAddress: 'Raja Park Jaipur',
  addressLocality: 'Jaipur',
  addressRegion: 'Rajasthan',
  postalCode: '302003',
  addressCountry: 'IN',
  googleBusinessProfileUrl: 'https://share.google/hf9wIxE5H4iuO64NF',
  openingHours: '10:00-19:00',
  sameAsInstagram: 'https://www.instagram.com/selltechindproductions/',
  sameAsLinkedIn: 'https://www.linkedin.com/company/selltechindproductions/',
  sameAsX: 'https://twitter.com/selltechindproductions',
  sameAsYouTube: 'https://www.youtube.com/c/SellTechINDProductions',
} as const;

export function isVerifiedValue(
  value: string | undefined | null
): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && !trimmed.startsWith('TODO_VERIFY_');
}

export const SEO_PRIMARY_TOPICS = [
  'WhatsApp CRM',
  'WhatsApp Business Cloud API',
  'WhatsApp Business Automation',
  'Shared WhatsApp Team Inbox',
  'WhatsApp Broadcast Campaigns',
  'AI Customer Support WhatsApp',
  'WhatsApp Sales Pipeline CRM',
  'Sell Tech IND. Productions',
  'WatBot',
  'Automation for WhatsApp Business',
  'Best WhatsApp CRM Software',
  'Best WhatsApp Business Automation Platform',
] as const;

export const HOME_HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Connect your WhatsApp Business Account',
    description:
      'Connect your official WhatsApp Business number inside WatBot Settings, with guided onboarding from our support team whenever you need it.',
  },
  {
    step: '02',
    title: 'Organize customer conversations',
    description:
      'Receive customer messages in a shared team inbox, assign conversations to agents, apply tags, and link threads directly to sales pipeline deals.',
  },
  {
    step: '03',
    title: 'Automate customer communication',
    description:
      'Launch interactive button/list flows, schedule template broadcasts, and enable knowledge-grounded AI drafts or auto-replies with human handoff.',
  },
  {
    step: '04',
    title: 'Track business performance',
    description:
      'Watch live KPIs on your workspace dashboard and receive automated monthly performance summaries in your inbox on the 1st of each month.',
  },
] as const;

export const HOME_FAQS = [
  {
    question: 'What is WatBot?',
    answer:
      'WatBot is a WhatsApp CRM and business automation platform developed by Sell Tech IND. Productions. It brings together a shared WhatsApp team inbox, contact CRM, Kanban sales pipelines, template broadcasts, workflow automations, visual flows, AI reply assistance, and automated monthly reporting.',
  },
  {
    question: 'How does WatBot work?',
    answer:
      'Start with a 7-day free trial (no card required), then connect your official WhatsApp Business API credentials inside WatBot Settings. Inbound customer messages arrive via secure webhooks into your shared team inbox, where agents, automations, flows, your embeddable website chat widget, or your AI assistant can respond, tag contacts, and update pipeline deals.',
  },
  {
    question: 'Do I need a WhatsApp Business Account?',
    answer:
      'Yes. WatBot connects with an official WhatsApp Business Account to send and receive live customer messages. Our support team assists with WhatsApp Business onboarding whenever required.',
  },
  {
    question: 'How does WatBot pricing and subscription work?',
    answer:
      'Every new workspace starts with a 7-day free trial with full platform access. After 7 days, choose between two simple monthly plans via Razorpay: Starter Plan at ₹499/month (INR) for official WhatsApp Cloud API inbox, CRM, pipelines, broadcasts, and monthly reports, or Pro Plan at ₹899/month (INR) adding AI drafts & auto-replies, Knowledge Base RAG, visual flow builder, automations, embeddable website widget, REST API, and signed webhooks.',
  },
  {
    question: 'Can multiple team members manage conversations?',
    answer:
      'Yes. Workspace owners and admins can generate one-time invite links to add teammates with Owner, Admin, Agent, or Viewer roles, assign conversations to specific agents or via round-robin, and see live team online/away status.',
  },
  {
    question: 'Can I automate customer replies?',
    answer:
      'Yes. WatBot includes both rule-based Automations (triggers like new message, first inbound message, keyword match, tag added, or schedule) and a visual node-based Flow builder supporting interactive reply buttons, lists, conditions, wait steps, and webhooks.',
  },
  {
    question: 'Can I manage sales leads?',
    answer:
      'Yes. You can create multiple sales pipelines, customize stages, link deals directly to contacts and WhatsApp conversations, assign deal owners, track monetary value in your workspace currency, and monitor won/lost outcomes.',
  },
  {
    question: 'Does WatBot support AI-powered replies?',
    answer:
      'Yes. WatBot lets you connect your own Google Gemini, OpenAI, Anthropic, or OpenAI-compatible API key to draft replies in the inbox, run a knowledge-base-grounded auto-reply bot on WhatsApp and your embeddable website chat widget with per-conversation reply caps, and hand off conversations to human agents with an automatic summary.',
  },
  {
    question: 'How can I contact customer support?',
    answer: `You can chat directly with WatBot Support on WhatsApp at ${BRAND.phoneDisplay}, email ${BRAND.email}, call ${BRAND.phoneDisplay}, or visit our Customer Support page.`,
  },
] as const;

export const WHATSAPP_CAPABILITIES_COMPARISON = [
  {
    capability: 'Team Inbox & Ownership',
    watbot:
      'Shared multi-agent inbox with Owner, Admin, Agent, and Viewer roles plus assignment routing',
    standardApp:
      'Single-device focus with limited multi-agent routing or accountability',
  },
  {
    capability: 'Sales & Lead Tracking',
    watbot:
      'Kanban sales pipelines linked directly to customer chats, tags, and deal values',
    standardApp:
      'Manual labels without deal values, pipeline stages, or velocity tracking',
  },
  {
    capability: 'Automation & Interactive Flows',
    watbot:
      'Rule-based triggers, visual node flows, interactive buttons/lists, and REST webhooks',
    standardApp: 'Static away and greeting messages only',
  },
  {
    capability: 'AI & Knowledge Base',
    watbot:
      'BYOK Gemini, OpenAI, or Anthropic replies grounded in uploaded business knowledge docs',
    standardApp:
      'No built-in RAG knowledge base or automatic human-agent handoff summaries',
  },
  {
    capability: 'Security & Reporting',
    watbot:
      'AES-256-GCM encrypted keys, workspace RLS isolation, and automated monthly Resend reports',
    standardApp:
      'Manual message export and no automated executive email reporting',
  },
] as const;

export type PublicRouteKey = 'home' | 'about' | 'support' | 'privacy' | 'terms';

export interface PublicRouteSeo {
  path: string;
  title: string;
  description: string;
  keywords: string[];
  changeFrequency: 'weekly' | 'monthly' | 'yearly';
  priority: number;
  lastModified: string;
  breadcrumbName: string;
}

export const ROUTES_SEO: Record<PublicRouteKey, PublicRouteSeo> = {
  home: {
    path: '/',
    title: `${BRAND.fullName} | ${BRAND.category}`,
    description:
      'Turn WhatsApp conversations into business growth. Shared team inbox, sales pipeline, broadcasts, workflows, and AI replies by Sell Tech IND. Productions.',
    keywords: [
      ...SEO_PRIMARY_TOPICS,
      'WhatsApp CRM India',
      'WhatsApp CRM platform',
      'Chat Automate Grow',
      'Automation for WhatsApp Business',
      'Best WhatsApp CRM Software',
      'Best WhatsApp Business Automation Platform',
    ],
    changeFrequency: 'weekly',
    priority: 1.0,
    lastModified: '2026-12-18',
    breadcrumbName: 'Home',
  },
  about: {
    path: '/about',
    title: 'About WatBot | WhatsApp CRM by Sell Tech IND. Productions',
    description: `Learn about ${BRAND.fullName} — an AI-ready WhatsApp Business CRM and automation platform serving teams in India, Brazil, and worldwide.`,
    keywords: [
      'About WatBot',
      'Sell Tech IND. Productions',
      'WhatsApp CRM Software',
      'WhatsApp Business API CRM',
    ],
    changeFrequency: 'monthly',
    priority: 0.8,
    lastModified: '2026-12-18',
    breadcrumbName: 'About',
  },
  support: {
    path: '/support',
    title: 'Customer Support | WatBot by Sell Tech IND. Productions',
    description: `Get live onboarding, WhatsApp Business API help, and workspace support for ${BRAND.fullName} via WhatsApp, email, or phone.`,
    keywords: [
      'WatBot Support',
      'WhatsApp Business onboarding support',
      'Sell Tech IND. Productions support',
    ],
    changeFrequency: 'monthly',
    priority: 0.8,
    lastModified: '2026-12-18',
    breadcrumbName: 'Support',
  },
  privacy: {
    path: '/privacy',
    title: 'Privacy Policy | WatBot by Sell Tech IND. Productions',
    description: `Privacy Policy and multi-tenant data protection practices for ${BRAND.fullName}, including AES-256-GCM credential encryption and workspace isolation.`,
    keywords: ['WatBot Privacy Policy', 'WhatsApp CRM data security'],
    changeFrequency: 'yearly',
    priority: 0.4,
    lastModified: '2026-12-18',
    breadcrumbName: 'Privacy Policy',
  },
  terms: {
    path: '/terms',
    title: 'Terms of Service | WatBot by Sell Tech IND. Productions',
    description: `Terms of Service governing platform access, Meta WhatsApp compliance, and annual subscriptions for ${BRAND.fullName}.`,
    keywords: ['WatBot Terms of Service', 'WhatsApp Business CRM terms'],
    changeFrequency: 'yearly',
    priority: 0.4,
    lastModified: '2026-12-18',
    breadcrumbName: 'Terms of Service',
  },
};

export function buildRouteMetadata(routeKey: PublicRouteKey): Metadata {
  const entry = ROUTES_SEO[routeKey];
  const canonicalUrl = getCanonicalUrl(entry.path);
  const ogImageUrl = `${getSiteUrl()}/opengraph-image`;

  return {
    title: entry.title,
    description: entry.description,
    keywords: entry.keywords,
    alternates: {
      canonical: entry.path === '/' ? '/' : entry.path,
      languages: {
        en: canonicalUrl,
        'x-default': canonicalUrl,
      },
    },
    openGraph: {
      type: 'website',
      locale: 'en_US',
      siteName: BRAND.fullName,
      title: entry.title,
      description: entry.description,
      url: canonicalUrl,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: `${BRAND.fullName} — ${BRAND.tagline}`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: entry.title,
      description: entry.description,
      images: [ogImageUrl],
    },
  };
}
