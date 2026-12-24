import { describe, expect, it } from 'vitest'
import { BALLX_BILLING_TEMPLATES } from './ballx-billing-templates'

describe('BALLX_BILLING_TEMPLATES', () => {
  it('defines the exact 6 approved pt_BR UTILITY templates', () => {
    expect(BALLX_BILLING_TEMPLATES).toHaveLength(6)
    expect(BALLX_BILLING_TEMPLATES.map((t) => t.name)).toEqual([
      'ballx_cobranca_aviso',
      'ballx_cobranca_renovacao',
      'ballx_cobranca_vencido',
      'ballx_cobranca_reativacao',
      'ballx_cobranca_cancelado',
      'ballx_cobranca_confirmada',
    ])
  })

  it('uses UTILITY / pt_BR, 4 variables, and ends with Equipe BALLX on its own line', () => {
    for (const tpl of BALLX_BILLING_TEMPLATES) {
      expect(tpl.category).toBe('UTILITY')
      expect(tpl.language).toBe('pt_BR')
      expect(tpl.sampleValues).toHaveLength(4)
      expect(tpl.bodyText).toContain('{{1}}')
      expect(tpl.bodyText).toContain('{{2}}')
      expect(tpl.bodyText).toContain('{{3}}')
      expect(tpl.bodyText).toContain('{{4}}')
      expect(tpl.bodyText.endsWith('\nEquipe BALLX')).toBe(true)
    }
  })
})
