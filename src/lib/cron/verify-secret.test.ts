import { describe, expect, it } from 'vitest'
import { verifyCronRequest } from './verify-secret'

describe('verifyCronRequest', () => {
  it('returns 503 when no candidate secrets are configured', async () => {
    const req = new Request('https://watbot.example.com/api/reports/cron')
    const res = verifyCronRequest(req, [undefined, '', '   '])
    expect(res?.status).toBe(503)
    expect(await res?.json()).toEqual({ error: 'cron not configured' })
  })

  it('returns 401 when auth headers are missing or incorrect', async () => {
    const missingReq = new Request('https://watbot.example.com/api/reports/cron')
    const missingRes = verifyCronRequest(missingReq, ['secret-a', 'secret-b'])
    expect(missingRes?.status).toBe(401)
    expect(await missingRes?.json()).toEqual({ error: 'Unauthorized' })

    const wrongReq = new Request('https://watbot.example.com/api/reports/cron', {
      headers: { authorization: 'Bearer wrong-secret' },
    })
    const wrongRes = verifyCronRequest(wrongReq, ['secret-a', 'secret-b'])
    expect(wrongRes?.status).toBe(401)
  })

  it('authorizes matching x-cron-secret header', () => {
    const req = new Request('https://watbot.example.com/api/automations/cron', {
      headers: { 'x-cron-secret': 'automation-secret' },
    })
    const res = verifyCronRequest(req, ['automation-secret', 'vercel-cron-secret'])
    expect(res).toBeNull()
  })

  it('authorizes matching Bearer CRON_SECRET even when a distinct primary secret is configured', () => {
    const req = new Request('https://watbot.example.com/api/reports/cron', {
      headers: { authorization: 'Bearer vercel-cron-secret' },
    })
    const res = verifyCronRequest(req, ['monthly-report-secret', 'vercel-cron-secret'])
    expect(res).toBeNull()
  })
})
