import { Sparkles, Users, Workflow, Bot, CheckCheck, GitBranch, Inbox, Radio } from "lucide-react";
import { AiDraftTypewriter } from "./ai-draft-typewriter";

/**
 * Interactive-looking static SaaS preview of actual WatBot workspace modules:
 * Shared Team Inbox, AI Draft & Knowledge Base Grounding, Sales Pipeline,
 * and Visual Automation Flows.
 */
export function DashboardPreview() {
  return (
    <div
      aria-label="WatBot platform workspace preview"
      className="wb-glass-card relative overflow-hidden rounded-2xl border shadow-xl"
    >
      {/* Window chrome */}
      <div className="flex items-center justify-between border-b border-border bg-muted/50 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-rose-500/80" />
          <span className="size-2.5 rounded-full bg-amber-400/80" />
          <span className="size-2.5 rounded-full bg-emerald-500/80" />
          <span className="ml-2 text-xs font-medium text-muted-foreground">
            WatBot Workspace — Shared Team Inbox &amp; Pipeline
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-500">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          WhatsApp Cloud API Connected
        </span>
      </div>

      {/* Main split */}
      <div className="grid divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left mini-sidebar */}
        <div className="hidden flex-col gap-1 bg-card-2 p-3 lg:col-span-3 lg:flex">
          <div className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            CRM Modules
          </div>
          {[
            { icon: Inbox, label: "Shared Inbox", badge: "4", active: true },
            { icon: Users, label: "Contacts", badge: null, active: false },
            { icon: GitBranch, label: "Sales Pipeline", badge: null, active: false },
            { icon: Radio, label: "Broadcasts", badge: null, active: false },
            { icon: Workflow, label: "Flows & Rules", badge: null, active: false },
            { icon: Bot, label: "AI Assistant", badge: "KB", active: false },
          ].map((item) => (
            <div
              key={item.label}
              className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium ${
                item.active
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground"
              }`}
            >
              <span className="flex items-center gap-2">
                <item.icon className="size-3.5" />
                {item.label}
              </span>
              {item.badge ? (
                <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                  {item.badge}
                </span>
              ) : null}
            </div>
          ))}

          <div className="mt-auto rounded-xl border border-border bg-card p-3">
            <div className="text-[11px] font-semibold text-foreground">
              Pipeline Overview
            </div>
            <div className="mt-2 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Qualified</span>
                <span className="font-medium text-foreground">14 deals</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Proposal Sent</span>
                <span className="font-medium text-foreground">8 deals</span>
              </div>
              <div className="flex items-center justify-between text-emerald-500">
                <span>Won</span>
                <span className="font-semibold">6 deals</span>
              </div>
            </div>
          </div>
        </div>

        {/* Center shared inbox preview */}
        <div className="flex flex-col justify-between p-4 sm:p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Ananya Sharma
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Assigned to Sales Team · Tag: Enterprise
                </p>
              </div>
              <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-foreground">
                24h Window Open
              </span>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="max-w-[85%] rounded-xl rounded-tl-sm border border-border bg-muted/60 px-3 py-2 text-foreground">
                Hi! Can we connect our WhatsApp Business number and share the
                inbox with 5 agents?
              </div>
              <div className="ml-auto max-w-[88%] rounded-xl rounded-tr-sm bg-primary px-3 py-2 text-primary-foreground">
                <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold opacity-90">
                  <Sparkles className="size-3" />
                  AI Draft · Grounded in Knowledge Base
                </div>
                <AiDraftTypewriter text="Yes! WatBot supports shared team workspaces with role-based access (Owner, Admin, Agent, Viewer) and official WhatsApp Business API routing." />
                <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-80">
                  <span>09:42</span>
                  <CheckCheck className="size-3" />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between rounded-xl border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
            <span>Type a WhatsApp reply or /quick-reply…</span>
            <span className="rounded-md bg-primary px-2 py-1 font-medium text-primary-foreground">
              Send
            </span>
          </div>
        </div>

        {/* Right automation + analytics column */}
        <div className="flex flex-col gap-3 bg-card-2 p-4 sm:p-5 lg:col-span-4">
          <div className="rounded-xl border border-border bg-card p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                Active Automation Flow
              </span>
              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-500">
                Running
              </span>
            </div>
            <div className="mt-3 space-y-2 text-[11px]">
              <div className="rounded-lg border border-border bg-muted/40 px-2.5 py-1.5">
                1. Trigger: First Inbound Message
              </div>
              <div className="rounded-lg border border-border bg-muted/40 px-2.5 py-1.5">
                2. Action: Send Interactive Menu Buttons
              </div>
              <div className="rounded-lg border border-border bg-muted/40 px-2.5 py-1.5">
                3. Route: Assign Agent &amp; Create Deal
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="text-[11px] text-muted-foreground">Broadcasts</p>
              <p className="mt-1 text-sm font-bold text-foreground">
                WhatsApp Templates
              </p>
              <p className="mt-0.5 text-[10px] text-emerald-500">
                Delivery &amp; Read Tracking
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="text-[11px] text-muted-foreground">Monthly Reports</p>
              <p className="mt-1 text-sm font-bold text-foreground">
                Automated
              </p>
              <p className="mt-0.5 text-[10px] text-primary">
                Delivered via Resend
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
