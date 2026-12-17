import { describe, expect, it } from 'vitest'
import {
  buildEmbeddedSignupExtras,
  buildMetaHostedEmbeddedSignupUrl,
  DEFAULT_META_APP_ID,
  DEFAULT_META_EMBEDDED_SIGNUP_CONFIG_ID,
  META_JS_SDK_VERSION,
  META_OAUTH_GRAPH_VERSION,
  resolveMetaEmbeddedSignupConfig,
} from './embedded-signup-config'

describe('Meta Embedded Signup config & hosted URL', () => {
  it('defaults to WatBot App ID, Config ID, v27.0 JS SDK, and v25.0 OAuth exchange', () => {
    const cfg = resolveMetaEmbeddedSignupConfig()
    expect(cfg.appId).toBe(DEFAULT_META_APP_ID)
    expect(cfg.configId).toBe(DEFAULT_META_EMBEDDED_SIGNUP_CONFIG_ID)
    expect(cfg.sdkVersion).toBe('v27.0')
    expect(META_JS_SDK_VERSION).toBe('v27.0')
    expect(META_OAUTH_GRAPH_VERSION).toBe('v25.0')
    expect(cfg.enabled).toBe(true)
  })

  it('builds the exact Meta-hosted Embedded Signup landing page URL', () => {
    const url = buildMetaHostedEmbeddedSignupUrl()
    expect(url).toBe(
      'https://business.facebook.com/messaging/whatsapp/onboard/?app_id=1038661509275288&config_id=958967120633325&extras=%7B%22sessionInfoVersion%22%3A%223%22%2C%22version%22%3A%22v4%22%7D',
    )
  })

  it('includes coexistence featureType & business prefill in shared extras', () => {
    const extras = buildEmbeddedSignupExtras({
      coexistence: true,
      prefill: {
        businessName: 'Loja Teste',
        email: 'loja@ballx.store',
        country: 'BR',
      },
    })
    expect(extras).toEqual({
      sessionInfoVersion: '3',
      version: 'v4',
      featureType: 'whatsapp_business_app_onboarding',
      setup: {
        business: {
          name: 'Loja Teste',
          email: 'loja@ballx.store',
          address: 'BR',
        },
      },
    })
  })
})
