import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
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
import { BRAND, getWhatsAppSupportUrl } from "@/lib/brand";
import {
  HOME_FAQS,
  HOME_HOW_IT_WORKS,
  WHATSAPP_CAPABILITIES_COMPARISON,
  buildRouteMetadata,
} from "@/config/seo.config";
import { buildHomeSchemaGraph } from "@/lib/seo/schema";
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

export const metadata: Metadata = buildRouteMetadata("home");

const FEATURE_ICONS = [
  MessageSquare,
  Users,
  GitBranch,
  Radio,
  Workflow,
  Bot,
  Code2,
  BookOpen,
  UsersRound,
  Code2,
  BarChart3,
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

interface TranslatedFeature {
  title: string;
  description: string;
}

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

  const t = await getTranslations("Marketing");
  const featureItems = (t.raw("features.items") as TranslatedFeature[]) ?? [];
  const aiBullets = (t.raw("ai.bullets") as string[]) ?? [];

  const jsonLd = buildHomeSchemaGraph();

  return (
    <MarketingMotionShell>
      <div id="home" className="flex min-h-dvh-safe flex-col text-foreground">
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
                  <BrandLogo size="lg" variant="full" priority />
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
                  className="mt-6 text-[clamp(2rem,5vw,3.75rem)] font-bold leading-[1.08] tracking-tight text-foreground"
                >
                  {t("hero.title")}
                </h1>

                <p
                  data-wb-hero-sub
                  data-speakable="true"
                  className="wb-prose-measure mx-auto mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg"
                >
                  {t("hero.subtitle")}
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
                    {isAuthenticated
                      ? t("hero.openDashboard")
                      : t("hero.primaryCta")}
                    <ArrowRight className="size-4" />
                  </Link>
                  <Link
                    href="#features"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "lg" }),
                      "h-11 w-full px-6 text-sm font-semibold backdrop-blur-sm sm:w-auto",
                    )}
                  >
                    {t("hero.secondaryCta")}
                  </Link>
                </div>

                <p className="mt-4 text-xs font-medium text-muted-foreground">
                  {t("hero.trialNote")}
                </p>
              </div>

              <div data-wb-hero-preview className="mt-12 sm:mt-16">
                <DashboardPreview />
              </div>
            </div>
          </section>

          {/* Features */}
          <section
            id="features"
            data-wb-section
            className="scroll-mt-20 py-16 sm:py-24"
          >
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="wb-reveal mx-auto max-w-2xl text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {t("features.eyebrow")}
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  {t("features.title")}
                </h2>
                <p
                  data-speakable="true"
                  className="wb-prose-measure mx-auto mt-3 text-base text-muted-foreground"
                >
                  {t("features.subtitle")}
                </p>
              </div>

              <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {featureItems.map((feature, idx) => {
                  const Icon = FEATURE_ICONS[idx % FEATURE_ICONS.length];
                  return (
                    <article
                      key={feature.title}
                      className="wb-glass-card wb-reveal flex flex-col rounded-xl border p-6"
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="size-5" />
                      </div>
                      <h3 className="mt-4 text-base font-semibold text-foreground">
                        {feature.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {feature.description}
                      </p>
                    </article>
                  );
                })}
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
                  {t("howItWorks.eyebrow")}
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  {t("howItWorks.title")}
                </h2>
                <p
                  data-speakable="true"
                  className="wb-prose-measure mx-auto mt-3 text-base text-muted-foreground"
                >
                  {t("howItWorks.subtitle")}
                </p>
              </div>

              <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {HOME_HOW_IT_WORKS.map((item) => (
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
          <section
            id="solutions"
            data-wb-section
            className="scroll-mt-20 py-16 sm:py-24"
          >
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="wb-reveal mx-auto max-w-2xl text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {t("solutions.eyebrow")}
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  {t("solutions.title")}
                </h2>
                <p className="mt-3 text-base text-muted-foreground">
                  {t("solutions.subtitle")}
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
                  {t("ai.badge")}
                </div>
                <h2 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  {t("ai.title")}
                </h2>
                <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                  {t("ai.subtitle")}
                </p>

                <ul className="mt-6 space-y-3 text-sm text-foreground">
                  {aiBullets.map((point) => (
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
                    Store FAQs, return policies, PDFs, and product docs per
                    workspace with instant re-indexing and usage tracking.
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
          <section
            id="security"
            data-wb-section
            className="scroll-mt-20 py-16 sm:py-24"
          >
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="wb-reveal mx-auto max-w-2xl text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {t("security.eyebrow")}
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  {t("security.title")}
                </h2>
                <p className="mt-3 text-base text-muted-foreground">
                  {t("security.subtitle")}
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

          {/* Platform Comparison */}
          <section
            id="comparison"
            data-wb-section
            className="scroll-mt-20 border-t border-border/50 py-16 sm:py-24"
          >
            <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
              <div className="wb-reveal mx-auto max-w-2xl text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {t("comparison.eyebrow")}
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  {t("comparison.title")}
                </h2>
                <p
                  data-speakable="true"
                  className="wb-prose-measure mx-auto mt-3 text-base text-muted-foreground"
                >
                  {t("comparison.subtitle")}
                </p>
              </div>

              <div className="wb-glass-card wb-reveal mt-10 overflow-hidden rounded-2xl border">
                <div className="wb-table-scroll">
                  <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th
                          scope="col"
                          className="px-5 py-3.5 font-semibold text-foreground"
                        >
                          {t("comparison.colCapability")}
                        </th>
                        <th
                          scope="col"
                          className="px-5 py-3.5 font-semibold text-primary"
                        >
                          {t("comparison.colWatbot")}
                        </th>
                        <th
                          scope="col"
                          className="px-5 py-3.5 font-semibold text-muted-foreground"
                        >
                          {t("comparison.colStandard")}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {WHATSAPP_CAPABILITIES_COMPARISON.map((row) => (
                        <tr key={row.capability} className="align-top">
                          <th
                            scope="row"
                            className="px-5 py-4 font-semibold text-foreground"
                          >
                            {row.capability}
                          </th>
                          <td className="px-5 py-4 text-foreground">
                            {row.watbot}
                          </td>
                          <td className="px-5 py-4 text-muted-foreground">
                            {row.standardApp}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>

          {/* Pricing */}
          <section
            id="pricing"
            data-wb-section
            className="scroll-mt-20 border-t border-border/50 py-16 sm:py-24"
          >
            <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
              <div className="wb-reveal mx-auto max-w-2xl text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {t("pricing.eyebrow")}
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  {t("pricing.title")}
                </h2>
                <p className="mt-3 text-base text-muted-foreground">
                  {t("pricing.subtitle")}
                </p>
              </div>

              <div className="mt-10 grid gap-6 md:grid-cols-2">
                {/* Starter Plan — ₹499/month */}
                <div className="wb-glass-card wb-reveal flex flex-col rounded-2xl border p-7">
                  <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-border pb-5">
                    <div>
                      <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {t("pricing.trialPill")}
                      </span>
                      <h3 className="mt-2 text-xl font-bold text-foreground">
                        Starter Plan
                      </h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Essential WhatsApp CRM for growing teams
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-3xl font-bold tracking-tight text-foreground">
                        ₹499
                      </div>
                      <div className="text-xs font-medium text-muted-foreground">
                        /month
                      </div>
                    </div>
                  </div>

                  <ul className="mt-6 flex-1 space-y-3 text-sm">
                    {[
                      "Official WhatsApp Cloud API & Shared Inbox",
                      "Contacts & Lead CRM with Tags & Notes",
                      "Sales Pipelines & Deal Tracking",
                      "Approved Template Broadcasts & Quick Replies",
                      "Monthly Automated Email Reports",
                    ].map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                        <span className="text-foreground">{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-8 flex flex-col gap-2">
                    <Link
                      href={isAuthenticated ? "/dashboard" : "/signup?plan=starter"}
                      className={cn(
                        buttonVariants({ variant: "outline", size: "lg" }),
                        "h-11 w-full px-6 text-sm font-semibold",
                      )}
                    >
                      {isAuthenticated
                        ? t("pricing.ctaDashboard")
                        : "Start 7-Day Free Trial — Starter"}
                      <ArrowRight className="size-4" />
                    </Link>
                    <span className="text-center text-xs text-muted-foreground">
                      Billed monthly via Razorpay · Cancel anytime
                    </span>
                  </div>
                </div>

                {/* Pro Plan — ₹899/month */}
                <div className="wb-glass-card wb-reveal relative flex flex-col rounded-2xl border-2 border-primary/60 p-7 shadow-lg">
                  <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-border pb-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
                          Most Popular
                        </span>
                        <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {t("pricing.trialPill")}
                        </span>
                      </div>
                      <h3 className="mt-2 text-xl font-bold text-foreground">
                        Pro Plan
                      </h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Full AI automation, flows, API &amp; website widget
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-3xl font-bold tracking-tight text-foreground">
                        ₹899
                      </div>
                      <div className="text-xs font-medium text-muted-foreground">
                        /month
                      </div>
                    </div>
                  </div>

                  <ul className="mt-6 flex-1 space-y-3 text-sm">
                    {[
                      "Everything in Starter Plan",
                      "AI Reply Drafts & Bounded Auto-Replies (Knowledge Base RAG)",
                      "Visual Interactive Flow Builder & Multi-Step Automations",
                      "Embeddable Branded Website Chat & AI Widget",
                      "Scoped REST API, Signed Webhooks & Team Roles",
                      "Priority WhatsApp Support",
                    ].map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                        <span className="text-foreground">{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-8 flex flex-col gap-2">
                    <Link
                      href={isAuthenticated ? "/dashboard" : "/signup?plan=pro"}
                      className={cn(
                        buttonVariants({ variant: "default", size: "lg" }),
                        "h-11 w-full px-6 text-sm font-semibold",
                      )}
                    >
                      {isAuthenticated
                        ? t("pricing.ctaDashboard")
                        : "Start 7-Day Free Trial — Pro"}
                      <ArrowRight className="size-4" />
                    </Link>
                    <span className="text-center text-xs text-muted-foreground">
                      Billed monthly via Razorpay · Cancel anytime
                    </span>
                  </div>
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
                  {t("faq.eyebrow")}
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  {t("faq.title")}
                </h2>
              </div>

              <div className="wb-glass-card wb-reveal mt-10 rounded-xl border px-6 py-2">
                <Accordion>
                  {HOME_FAQS.map((faq, idx) => (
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
          <section
            id="contact"
            data-wb-section
            className="scroll-mt-20 py-16 sm:py-24"
          >
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="wb-reveal mx-auto max-w-2xl text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {t("contact.eyebrow")}
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  {t("contact.title", { company: BRAND.companyName })}
                </h2>
                <p className="mt-3 text-base text-muted-foreground">
                  {t("contact.subtitle")}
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
                    {t("contact.website")}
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
                    {t("contact.email")}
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
                    {t("contact.phone")}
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
                    {t("contact.whatsapp")}
                  </span>
                  <span className="mt-1 text-sm font-semibold text-foreground">
                    {t("contact.chatCta")}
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
                {t("cta.title")}
              </h2>
              <p className="mt-3 text-base text-muted-foreground">
                {t("cta.subtitle")}
              </p>
              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link
                  href={isAuthenticated ? "/dashboard" : "/signup"}
                  className={cn(
                    buttonVariants({ variant: "default", size: "lg" }),
                    "h-11 px-7 text-sm font-semibold",
                  )}
                >
                  {t("cta.primary")}
                  <ArrowRight className="size-4" />
                </Link>
                <Link
                  href="/support"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "h-11 px-6 text-sm font-semibold backdrop-blur-sm",
                  )}
                >
                  {t("cta.secondary")}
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
