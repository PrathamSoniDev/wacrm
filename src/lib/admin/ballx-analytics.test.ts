import { describe, expect, it } from 'vitest'
import {
  buildBallxAnalyticsSummary,
  estimateGeminiCostUsd,
} from './ballx-analytics'

describe('BALLX partner analytics calculations', () => {
  it('computes merchant health, 35%/65% split, AI quotas, and webhook reliability', () => {
    const summary = buildBallxAnalyticsSummary({
      rangeDays: 30,
      accounts: [
        {
          id: 'acct-1',
          name: 'Loja Alpha',
          external_merchant_id: 'dokan-1',
          partner_plan: 'founders',
          partner_status: 'active',
          ai_monthly_reply_limit: 1000,
          ai_monthly_replies_used: 950,
          ai_extra_credits: 0,
          created_at: '2026-12-01T00:00:00Z',
        },
        {
          id: 'acct-2',
          name: 'Loja Beta',
          external_merchant_id: 'dokan-2',
          partner_plan: 'standard',
          partner_status: 'active',
          ai_monthly_reply_limit: 1000,
          ai_monthly_replies_used: 1500,
          ai_extra_credits: 500,
          created_at: '2026-12-02T00:00:00Z',
        },
        {
          id: 'acct-3',
          name: 'Loja Gamma',
          external_merchant_id: 'dokan-3',
          partner_plan: 'founders',
          partner_status: 'suspended',
          ai_monthly_reply_limit: 1000,
          ai_monthly_replies_used: 100,
          ai_extra_credits: 0,
          created_at: '2026-12-03T00:00:00Z',
        },
      ],
      whatsappConfigs: [
        {
          account_id: 'acct-1',
          status: 'connected',
          connection_method: 'embedded_signup',
          coexistence_enabled: true,
          display_phone_number: '+55 11 99999-0001',
        },
        {
          account_id: 'acct-2',
          status: 'connected',
          connection_method: 'embedded_signup',
          coexistence_enabled: false,
          display_phone_number: '+55 11 99999-0002',
        },
      ],
      creditGrants: [
        {
          id: 'g-1',
          account_id: 'acct-2',
          order_id: 'ord-1',
          credits: 2000,
          pack_type: 'welcome',
          expires_at: '2027-01-01T00:00:00Z',
          created_at: '2026-12-05T00:00:00Z',
        },
      ],
      webhookDeliveries: [
        {
          id: 'w-1',
          delivery_id: 'wh_1',
          account_id: 'acct-1',
          event_type: 'usage.threshold_90',
          status_code: 200,
          success: true,
          error_message: null,
          created_at: '2026-12-10T00:00:00Z',
        },
        {
          id: 'w-2',
          delivery_id: 'wh_2',
          account_id: 'acct-2',
          event_type: 'usage.exhausted',
          status_code: 500,
          success: false,
          error_message: 'HTTP 500',
          created_at: '2026-12-11T00:00:00Z',
        },
      ],
      leadCountsByAccount: new Map([
        ['acct-1', 12],
        ['acct-2', 8],
      ]),
      convCountsByAccount: new Map([
        ['acct-1', 10],
        ['acct-2', 5],
      ]),
      msgCountsByAccount: new Map([
        ['acct-1', 140],
        ['acct-2', 60],
      ]),
      aiTokensWindow: 1_000_000,
    })

    expect(summary.totalMerchants).toBe(3)
    expect(summary.activeMerchants).toBe(2)
    expect(summary.suspendedMerchants).toBe(1)
    expect(summary.connectedWhatsapp).toBe(2)
    expect(summary.embeddedSignupConnected).toBe(2)
    expect(summary.coexistenceEnabled).toBe(1)
    expect(summary.merchantsAt90Pct).toBe(1)
    expect(summary.merchantsExhausted).toBe(1)
    // founders (149) + standard (299) = 448 MRR; 2000 credits pack = 69 -> gross 517 BRL
    expect(summary.estimatedPlanMrrBrl).toBe(448)
    expect(summary.estimatedAddonBrl).toBe(69)
    expect(summary.estimatedGrossBrl).toBe(517)
    expect(summary.sellTechShare35Brl).toBe(180.95)
    expect(summary.ballxShare65Brl).toBe(336.05)
    expect(summary.webhookSuccessRatePct).toBe(50)
    expect(summary.totalLeads).toBe(20)
    expect(summary.messagesWindow).toBe(200)
    expect(summary.estimatedAiCostUsd).toBe(0.2)
  })

  it('estimates Gemini token cost safely', () => {
    expect(estimateGeminiCostUsd(0)).toBe(0)
    expect(estimateGeminiCostUsd(500_000)).toBe(0.1)
  })

  it('tracks internal_ballx at R$0 MRR with exact pass-through AI cost', () => {
    const summary = buildBallxAnalyticsSummary({
      rangeDays: 30,
      accounts: [
        {
          id: 'acct-internal',
          name: 'Assistente BALLX',
          external_merchant_id: 'ballx-store',
          partner_plan: 'internal_ballx',
          partner_status: 'active',
          ai_monthly_reply_limit: null,
          ai_monthly_replies_used: 0,
          ai_extra_credits: 0,
          created_at: '2026-12-18T00:00:00Z',
        },
      ],
      whatsappConfigs: [],
      creditGrants: [],
      webhookDeliveries: [],
      leadCountsByAccount: new Map(),
      convCountsByAccount: new Map(),
      msgCountsByAccount: new Map(),
      aiTokensWindow: 250_000,
      internalBallxAiTokensWindow: 250_000,
    })

    expect(summary.internalBallxAccounts).toBe(1)
    expect(summary.estimatedPlanMrrBrl).toBe(0)
    expect(summary.estimatedGrossBrl).toBe(0)
    expect(summary.internalBallxAiTokensWindow).toBe(250_000)
    expect(summary.internalBallxActualAiCostUsd).toBe(0.05)
  })
})
