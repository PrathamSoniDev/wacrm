import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  CheckCircle2,
  Code2,
  Database,
  GitBranch,
  Globe,
  GraduationCap,
  Headphones,
  Home,
  KeyRound,
  Layers,
  Lock,
  Mail,
  MessageCircle,
  MessageSquare,
  Phone,
  Radio,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  UserCheck,
  Users,
  UsersRound,
  Workflow,
  Zap,
} from "lucide-react";

import { createClient } from "@/lib/supabase/server";
import {
  BRAND,
  getCanonicalUrl,
  getWhatsAppSupportUrl,
} from "@/lib/brand";
import { buttonVariants } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { MarketingNavbar } from "@/components/marketing/navbar";
import { MarketingFooter } from "@/components/marketing/footer";
import { DashboardPreview } from "@/components/marketing/dashboard-preview";
import { MarketingMotionShell } from "@/components/marketing/marketing-motion-shell";
import { BrandLogo } from "@/components/brand/brand-logo";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: `${BRAND.name} – WhatsApp CRM & Business Automation | ${BRAND.companyName}`,
  description:
    "Manage WhatsApp conversations, automate customer interactions, organize your sales pipeline, and grow your business with WatBot by Sell Tech IND. Productions.",
  alternates: {
    canonical: "/",
  },
};

const FEATURES = [
  {
    icon: MessageSquare,
    title: "WhatsApp Shared Team Inbox",
    description:
      "Collaborate on one official WhatsApp Business number with live conversation statuses, agent assignment, media sharing, and reply-window indicators.",
  },
  {
    icon: Users,
    title: "Customer and Contact Management",
    description:
      "Organize leads and customers with deduplicated phone/BSUID profiles, custom fields, color-coded tags, internal notes, and CSV bulk imports.",
  },
  {
    icon: GitBranch,
    title: "Sales Pipeline and Deal Management",
    description:
      "Track opportunities across customizable Kanban pipeline stages, assign deal owners, configure workspace currencies, and monitor won/lost outcomes.",
  },
  {
    icon: Radio,
    title: "WhatsApp Broadcast Campaigns",
    description:
      "Send approved WhatsApp template campaigns to segmented audiences with per-recipient variable substitution and live sent, delivered, read, and reply tracking.",
  },
  {
    icon: Workflow,
    title: "Workflow Automation & Visual Flows",
    description:
      "Build event-driven automations and interactive node-based flows with keyword matching, conditional branches, delays, tags, and deal creation.",
  },
  {
    icon: Bot,
    title: "AI-Powered Customer Support",
    description:
      "Connect your OpenAI, Anthropic, or OpenAI-compatible API key for one-click AI reply drafts, bounded auto-reply bots, and seamless human handoffs.",
  },
  {
    icon: BookOpen,
    title: "Knowledge Base Management",
    description:
      "Upload FAQs, policies, and product guides so the AI assistant grounds answers in your real business knowledge using full-text and semantic retrieval.",
  },
  {
    icon: UsersRound,
    title: "Team Collaboration",
    description:
      "Invite teammates via secure one-time links with four role tiers (Owner, Admin, Agent, Viewer), presence tracking, and assignment notifications.",
  },
  {
    icon: Code2,
    title: "API and Webhook Integration",
    description:
      "Automate external systems using scoped REST API keys (/api/v1) and HMAC-SHA256 signed outbound webhooks for real-time CRM events.",
  },
  {
    icon: BarChart3,
    title: "Business Analytics and Reporting",
    description:
      "Monitor response times, hourly message volume, pipeline velocity, broadcast read rates, and receive automated monthly email reports via Resend.",
  },
] as const;

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Connect your WhatsApp Business Account",
    description:
      "Connect your official WhatsApp Business number inside WatBot Settings, with guided onboarding from our support team whenever you need it.",
  },
  {
    step: "02",
    title: "Organize customer conversations",
    description:
      "Receive customer messages in a shared team inbox, assign conversations to agents, apply tags, and link threads directly to sales pipeline deals.",
  },
  {
    step: "03",
    title: "Automate customer communication",
    description:
      "Launch interactive button/list flows, schedule template broadcasts, and enable knowledge-grounded AI drafts or auto-replies with human handoff.",
  },
  {
    step: "04",
    title: "Track business performance",
    description:
      "Watch live KPIs on your workspace dashboard and receive automated monthly performance summaries in your inbox on the 1st of each month.",
  },
] as const;

const SOLUTIONS = [
  {
    icon: Sparkles,
    industry: "Digital Marketing Agencies",
    benefit:
      "Run segmented WhatsApp template broadcasts, track read and reply rates, and manage client lead pipelines cleanly in shared team workspaces.",
  },
  {
    icon: Code2,
    industry: "Software Development Companies",
    benefit:
      "Connect product onboarding and support notifications through the scoped REST API and HMAC-signed webhooks while keeping support teams aligned.",
  },
  {
    icon: ShoppingBag,
    industry: "E-commerce Businesses",
    benefit:
      "Answer product inquiries faster with knowledge-base-grounded AI drafts, trigger order follow-up automations, and convert chats into repeat sales.",
  },
  {
    icon: Store,
    industry: "Retail Businesses",
    benefit:
      "Centralize walk-in and online store inquiries in one shared inbox, tag VIP buyers, and broadcast approved store promotions.",
  },
  {
    icon: GraduationCap,
    industry: "Educational Institutions",
    benefit:
      "Guide prospective students through admissions using interactive WhatsApp flows, assign counselors automatically, and track enrollment deals.",
  },
  {
    icon: Home,
    industry: "Real Estate Companies",
    benefit:
      "Capture property leads from inbound chats, store custom property preferences, and move prospects across site-visit and closing stages.",
  },
  {
    icon: Headphones,
    industry: "Customer Support Teams",
    benefit:
      "Track median first-reply times, monitor 24-hour WhatsApp reply windows, and route escalated AI conversations to agents with summary notes.",
  },
  {
    icon: Building2,
    industry: "Service-Based Businesses",
    benefit:
      "Respond promptly to appointment inquiries, automate intake questions, and keep every customer interaction logged with internal team notes.",
  },
] as const;

const SECURITY_PILLARS = [
  {
    icon: UserCheck,
    title: "Role-Based Permissions",
    description:
      "Granular workspace roles (Owner, Admin, Agent, Viewer) ensure team members only see and modify what their role permits.",
  },
  {
    icon: Lock,
    title: "Secure Account Authentication",
    description:
      "Powered by Supabase Auth with server-validated sessions, secure password reset flows, and invitation link token hashing.",
  },
  {
    icon: Database,
    title: "Account-Level Data Isolation",
    description:
      "Row-Level Security (RLS) policies isolate contacts, messages, deals, templates, and AI settings strictly per workspace account.",
  },
  {
    icon: ShieldCheck,
    title: "Secure API & Webhook Verification",
    description:
      "Inbound WhatsApp webhooks verify cryptographic X-Hub-Signature-256 HMAC digests, while outbound webhooks sign payloads and guard against SSRF targets.",
  },
  {
    icon: KeyRound,
    title: "Protected Business Credentials",
    description:
      "WhatsApp access tokens, webhook secrets, and BYOK AI keys are encrypted at rest with AES-256-GCM and never returned in plaintext.",
  },
] as const;

const FAQS = [
  {
    question: "What is WatBot?",
    answer:
      "WatBot is a WhatsApp CRM and business automation platform developed by Sell Tech IND. Productions. It brings together a shared WhatsApp team inbox, contact CRM, Kanban sales pipelines, template broadcasts, workflow automations, visual flows, AI reply assistance, and automated monthly reporting.",
  },
  {
    question: "How does WatBot work?",
    answer:
      "After activating your annual workspace subscription on signup, you connect your official WhatsApp Business API credentials inside WatBot Settings. Inbound customer messages arrive via secure webhooks into your shared team inbox, where agents, automations, flows, or your AI assistant can respond, tag contacts, and update pipeline deals.",
  },
  {
    question: "Do I need a WhatsApp Business Account?",
    answer:
      "Yes. WatBot connects with an official WhatsApp Business Account to send and receive live customer messages. Our support team assists with WhatsApp Business onboarding whenever required.",
  },
  {
    question: "How does WatBot pricing and subscription work?",
    answer:
      "WatBot offers a straightforward Annual Plan at ₹14,999/year (INR) billed once per year via Razorpay during workspace signup, giving your business full access to the shared inbox, pipelines, broadcasts, workflows, AI replies, and monthly reports.",
  },
  {
    question: "Can multiple team members manage conversations?",
    answer:
      "Yes. Workspace owners and admins can generate one-time invite links to add teammates with Owner, Admin, Agent, or Viewer roles, assign conversations to specific agents or via round-robin, and see live team online/away status.",
  },
  {
    question: "Can I automate customer replies?",
    answer:
      "Yes. WatBot includes both rule-based Automations (triggers like new message, first inbound message, keyword match, tag added, or schedule) and a visual node-based Flow builder supporting interactive reply buttons, lists, conditions, wait steps, and webhooks.",
  },
  {
    question: "Can I manage sales leads?",
    answer:
      "Yes. You can create multiple sales pipelines, customize stages, link deals directly to contacts and WhatsApp conversations, assign deal owners, track monetary value in your workspace currency, and monitor won/lost outcomes.",
  },
  {
    question: "Does WatBot support AI-powered replies?",
    answer:
      "Yes. WatBot lets you connect your own OpenAI, Anthropic, or OpenAI-compatible API key to draft replies in the inbox, run a knowledge-base-grounded auto-reply bot with per-conversation reply caps, and hand off conversations to human agents with an automatic summary.",
  },
  {
    question: "How can I contact customer support?",
    answer: `You can chat directly with WatBot Support on WhatsApp at ${BRAND.phoneDisplay}, email ${BRAND.email}, call ${BRAND.phoneDisplay}, or visit our Customer Support page.`,
  },
] as const;

export default async function HomePage() {
  let isAuthenticated = false;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isAuthenticated = !!user;
  } catch {
    isAuthenticated = false;
  }

  const canonicalAppUrl = getCanonicalUrl("/");
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: BRAND.companyName,
        url: BRAND.website,
        email: BRAND.email,
        telephone: BRAND.phoneDisplay,
      },
      {
        "@type": "SoftwareApplication",
        name: BRAND.name,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        url: canonicalAppUrl,
        description:
          "WhatsApp CRM & Business Automation Platform by Sell Tech IND. Productions featuring shared team inbox, contacts, sales pipelines, broadcasts, automations, and AI-assisted replies.",
        creator: {
          "@type": "Organization",
          name: BRAND.companyName,
          url: BRAND.website,
        },
      },
    ],
  };

  return (
    <MarketingMotionShell>
      <div id="home" className="flex min-h-screen flex-col text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <MarketingNavbar isAuthenticated={isAuthenticated} />

      <main className="flex-1">
        {/* Hero */}
        <section
          data-wb-section
          className="border-b border-border/50 bg-transparent"
        >
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <div data-wb-hero-badge className="mb-5 flex justify-center">
                <BrandLogo size="lg" variant="full" />
              </div>
              <div
                data-wb-hero-badge
                className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary backdrop-blur-sm"
              >
                <span className="size-2 rounded-full bg-primary" />
                {BRAND.fullName}
              </div>

              <h1
                data-wb-hero-title
                className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl lg:text-6xl"
              >
                Turn WhatsApp Conversations Into Business Growth.
              </h1>

              <p
                data-wb-hero-sub
                className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg"
              >
                Manage customer conversations, automate workflows, organize your
                sales pipeline, and build stronger customer relationships — all
                from one powerful WhatsApp CRM platform.
              </p>

              <div
                data-wb-hero-cta
                className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row"
              >
                <Link
                  href={isAuthenticated ? "/dashboard" : "/signup"}
                  className={cn(
                    buttonVariants({ variant: "default", size: "lg" }),
                    "h-11 w-full px-6 text-sm font-semibold sm:w-auto",
                  )}
                >
                  {isAuthenticated ? "Open Dashboard" : "Get Started"}
                  <ArrowRight className="size-4" />
                </Link>
                <Link
                  href="#features"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "h-11 w-full px-6 text-sm font-semibold backdrop-blur-sm sm:w-auto",
                  )}
                >
                  Explore Features
                </Link>
              </div>
            </div>

            <div data-wb-hero-preview className="mt-12 sm:mt-16">
              <DashboardPreview />
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" data-wb-section className="scroll-mt-20 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="wb-reveal mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Platform Capabilities
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Everything your team needs on WhatsApp
              </h2>
              <p className="mt-3 text-base text-muted-foreground">
                Every module in WatBot is built around the official WhatsApp
                Business Cloud API so your sales, marketing, and support teams
                operate from one workspace.
              </p>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <article
                  key={feature.title}
                  className="wb-glass-card wb-reveal flex flex-col rounded-xl border p-6"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <feature.icon className="size-5" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-foreground">
                    {feature.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section
          id="how-it-works"
          data-wb-section
          className="scroll-mt-20 border-y border-border/50 bg-card/15 py-16 sm:py-24"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="wb-reveal mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                How It Works
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                From Meta setup to automated growth in four steps
              </h2>
            </div>

            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {HOW_IT_WORKS.map((item) => (
                <div
                  key={item.step}
                  className="wb-glass-card wb-reveal relative flex flex-col rounded-xl border p-6"
                >
                  <span className="inline-flex w-fit rounded-md bg-primary/10 px-2.5 py-1 font-mono text-xs font-bold text-primary">
                    Step {item.step}
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Business Solutions */}
        <section id="solutions" data-wb-section className="scroll-mt-20 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="wb-reveal mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Business Solutions
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Built for teams across industries
              </h2>
              <p className="mt-3 text-base text-muted-foreground">
                Adapt pipelines, tags, custom fields, templates, and workflows to
                match how your organization communicates with customers.
              </p>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {SOLUTIONS.map((item) => (
                <div
                  key={item.industry}
                  className="wb-glass-card wb-reveal rounded-xl border p-5"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <item.icon className="size-4" />
                  </div>
                  <h3 className="mt-3.5 text-sm font-semibold text-foreground">
                    {item.industry}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {item.benefit}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* AI & Automation */}
        <section
          data-wb-section
          className="border-y border-border/50 bg-card/15 py-16 sm:py-24"
        >
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
            <div className="wb-reveal">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Bot className="size-3.5" />
                AI &amp; Automation Engine
              </div>
              <h2 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Smart replies grounded in your business knowledge
              </h2>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                Bring your own OpenAI, Anthropic, or OpenAI-compatible key with
                zero per-seat AI markups. Pair AI assistance with deterministic
                workflow rules and interactive visual flows.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-foreground">
                {[
                  "AI-assisted reply drafts directly inside the Shared Inbox composer",
                  "Knowledge-base-powered answers using Postgres full-text and pgvector retrieval",
                  "Automated customer workflows triggered by inbound messages, keywords, tags, or schedules",
                  "Clean human handoff that pauses the bot and writes an internal summary for agents",
                  "Lead management automation to tag contacts, assign agents, and create pipeline deals",
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="wb-glass-card wb-reveal rounded-xl border p-5">
                <Sparkles className="size-5 text-primary" />
                <h3 className="mt-3 text-sm font-semibold text-foreground">
                  AI Reply Drafts &amp; Playground
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Test prompts against your knowledge base in the Playground
                  before enabling live inbox drafts or bounded auto-replies.
                </p>
              </div>
              <div className="wb-glass-card wb-reveal rounded-xl border p-5">
                <BookOpen className="size-5 text-primary" />
                <h3 className="mt-3 text-sm font-semibold text-foreground">
                  Knowledge Base Grounding
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Store FAQs, return policies, and product docs per workspace
                  with instant re-indexing and usage tracking.
                </p>
              </div>
              <div className="wb-glass-card wb-reveal rounded-xl border p-5">
                <Zap className="size-5 text-primary" />
                <h3 className="mt-3 text-sm font-semibold text-foreground">
                  Multi-Step Automations
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Branch on contact fields, tags, or time of day, wait for
                  customer replies, send templates, or trigger webhooks.
                </p>
              </div>
              <div className="wb-glass-card wb-reveal rounded-xl border p-5">
                <Layers className="size-5 text-primary" />
                <h3 className="mt-3 text-sm font-semibold text-foreground">
                  Visual Flow Builder
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Design interactive button and list menus on a visual canvas
                  with per-run execution logs.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Security */}
        <section id="security" data-wb-section className="scroll-mt-20 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="wb-reveal mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Platform Security
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Built with multi-tenant isolation from the database up
              </h2>
              <p className="mt-3 text-base text-muted-foreground">
                Every workspace is isolated at both the server and PostgreSQL
                Row-Level Security layers.
              </p>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {SECURITY_PILLARS.map((item) => (
                <div
                  key={item.title}
                  className="wb-glass-card wb-reveal rounded-xl border p-6"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <item.icon className="size-5" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section
          id="pricing"
          data-wb-section
          className="scroll-mt-20 border-t border-border/50 py-16 sm:py-24"
        >
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="wb-reveal mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Simple Annual Pricing
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                One plan. Everything your WhatsApp team needs.
              </h2>
              <p className="mt-3 text-base text-muted-foreground">
                Transparent annual billing powered by Razorpay with instant
                workspace activation on signup.
              </p>
            </div>

            <div className="wb-glass-card wb-reveal mx-auto mt-10 max-w-xl rounded-2xl border p-8">
              <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-border pb-6">
                <div>
                  <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                    WatBot Annual Plan
                  </span>
                  <h3 className="mt-2 text-xl font-bold text-foreground">
                    Full CRM &amp; Automation Suite
                  </h3>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-bold tracking-tight text-foreground">
                    ₹14,999
                  </div>
                  <div className="text-xs font-medium text-muted-foreground">
                    per year (INR · billed annually)
                  </div>
                </div>
              </div>

              <ul className="mt-6 grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
                {[
                  "Shared WhatsApp Team Inbox",
                  "Contacts, Tags & Custom Fields",
                  "Kanban Sales Pipelines",
                  "Approved Template Broadcasts",
                  "Workflow Automations & Flows",
                  "AI Replies & Knowledge Base",
                  "REST API Keys & Webhooks",
                  "Monthly Automated Email Reports",
                ].map((feature) => (
                  <li key={feature} className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-primary" />
                    <span className="text-foreground">{feature}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Link
                  href={isAuthenticated ? "/dashboard" : "/signup"}
                  className={cn(
                    buttonVariants({ variant: "default", size: "lg" }),
                    "h-11 px-6 text-sm font-semibold",
                  )}
                >
                  {isAuthenticated
                    ? "Open Dashboard"
                    : "Subscribe & Create Account"}
                  <ArrowRight className="size-4" />
                </Link>
                <span className="text-xs text-muted-foreground">
                  UPI, Cards &amp; Netbanking via Razorpay
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section
          id="faq"
          data-wb-section
          className="scroll-mt-20 border-y border-border/50 bg-card/15 py-16 sm:py-24"
        >
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <div className="wb-reveal text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Frequently Asked Questions
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Answers about WatBot
              </h2>
            </div>

            <div className="wb-glass-card wb-reveal mt-10 rounded-xl border px-6 py-2">
              <Accordion>
                {FAQS.map((faq, idx) => (
                  <AccordionItem key={faq.question} value={`faq-${idx}`}>
                    <AccordionTrigger className="py-4 text-left text-sm font-semibold text-foreground sm:text-base">
                      {faq.question}
                    </AccordionTrigger>
                    <AccordionContent className="pb-4 text-sm leading-relaxed text-muted-foreground">
                      {faq.answer}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </div>
        </section>

        {/* Contact & Official Developer Info */}
        <section id="contact" data-wb-section className="scroll-mt-20 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="wb-reveal mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Contact &amp; Support
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Connect with {BRAND.companyName}
              </h2>
              <p className="mt-3 text-base text-muted-foreground">
                Have questions about onboarding, WhatsApp Business setup, or
                enterprise workspaces? Reach our official support team directly.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <a
                href={BRAND.website}
                target="_blank"
                rel="noopener noreferrer"
                className="wb-glass-card wb-reveal flex flex-col rounded-xl border p-5"
              >
                <Globe className="size-5 text-primary" />
                <span className="mt-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Official Website
                </span>
                <span className="mt-1 text-sm font-semibold text-foreground">
                  selltechindproductions.in
                </span>
              </a>

              <a
                href={BRAND.emailHref}
                className="wb-glass-card wb-reveal flex flex-col rounded-xl border p-5"
              >
                <Mail className="size-5 text-primary" />
                <span className="mt-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Support Email
                </span>
                <span className="mt-1 break-all text-sm font-semibold text-foreground">
                  {BRAND.email}
                </span>
              </a>

              <a
                href={BRAND.phoneHref}
                className="wb-glass-card wb-reveal flex flex-col rounded-xl border p-5"
              >
                <Phone className="size-5 text-primary" />
                <span className="mt-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Phone Number
                </span>
                <span className="mt-1 text-sm font-semibold text-foreground">
                  {BRAND.phoneDisplay}
                </span>
              </a>

              <a
                href={getWhatsAppSupportUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="wb-glass-card wb-reveal flex flex-col rounded-xl border border-emerald-500/30 p-5"
              >
                <MessageCircle className="size-5 text-emerald-500" />
                <span className="mt-3 text-xs font-medium uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  WhatsApp Support
                </span>
                <span className="mt-1 text-sm font-semibold text-foreground">
                  Chat on WhatsApp →
                </span>
              </a>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section
          data-wb-section
          data-wb-end
          className="border-t border-border/50 bg-primary/5 py-16 backdrop-blur-xs sm:py-20"
        >
          <div className="wb-reveal mx-auto max-w-3xl px-4 text-center sm:px-6 lg:px-8">
            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Ready to Make Your WhatsApp Communication Smarter?
            </h2>
            <p className="mt-3 text-base text-muted-foreground">
              Bring your customer conversations, team collaboration, and
              business automation together with WatBot.
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href={isAuthenticated ? "/dashboard" : "/signup"}
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  "h-11 px-7 text-sm font-semibold",
                )}
              >
                Start Using WatBot
                <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/support"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-11 px-6 text-sm font-semibold backdrop-blur-sm",
                )}
              >
                Visit Customer Support
              </Link>
            </div>
          </div>
        </section>
      </main>

      <MarketingFooter />
      </div>
    </MarketingMotionShell>
  );
}
