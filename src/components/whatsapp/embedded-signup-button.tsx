'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  Loader2,
  MessageSquare,
  ShieldCheck,
  AlertCircle,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import {
  buildEmbeddedSignupExtras,
  buildMetaHostedEmbeddedSignupUrl,
  META_JS_SDK_VERSION,
  resolveMetaEmbeddedSignupConfig,
  type EmbeddedSignupPrefill,
} from '@/lib/whatsapp/embedded-signup-config'

interface FacebookSdk {
  init: (params: {
    appId: string
    autoLogAppEvents?: boolean
    xfbml?: boolean
    version: string
  }) => void
  login: (
    callback: (response: {
      authResponse?: { code?: string } | null
      status?: string
    }) => void,
    options: {
      config_id: string
      response_type: 'code'
      override_default_response_type: boolean
      extras: Record<string, unknown>
    },
  ) => void
}

declare global {
  interface Window {
    FB?: FacebookSdk
    fbAsyncInit?: () => void
  }
}

export interface EmbeddedSignupSuccessPayload {
  success: boolean
  saved: boolean
  registered: boolean
  registration_skipped: boolean
  coexistence_enabled: boolean
  phone_number_id: string
  waba_id: string
  phone_info?: {
    id: string
    display_phone_number?: string
    verified_name?: string
  }
  return_url?: string | null
  registration_error?: string | null
}

interface WhatsAppEmbeddedSignupButtonProps {
  mode: 'core' | 'partner'
  partnerToken?: string
  appId?: string | null
  configId?: string | null
  defaultCoexistence?: boolean
  prefill?: EmbeddedSignupPrefill
  disabled?: boolean
  labels?: {
    button?: string
    hostedButton?: string
    connecting?: string
    coexistenceLabel?: string
    coexistenceHint?: string
    notConfigured?: string
    popupCanceled?: string
  }
  onSuccess?: (result: EmbeddedSignupSuccessPayload) => void
  onError?: (message: string) => void
}

interface SessionInfoRef {
  wabaId: string | null
  phoneNumberId: string | null
  eventStatus: string | null
  errorMessage: string | null
}

const META_MESSAGE_ORIGINS = new Set([
  'https://www.facebook.com',
  'https://web.facebook.com',
  'https://business.facebook.com',
])

const FINISH_EVENTS = new Set([
  'FINISH',
  'FINISH_ONLY_WABA',
  'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING',
])

function loadMetaSdk(appId: string): Promise<FacebookSdk> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Meta SDK can only run in the browser.'))
      return
    }

    if (window.FB) {
      window.FB.init({
        appId,
        autoLogAppEvents: true,
        xfbml: true,
        version: META_JS_SDK_VERSION,
      })
      resolve(window.FB)
      return
    }

    const previousAsyncInit = window.fbAsyncInit
    window.fbAsyncInit = () => {
      try {
        previousAsyncInit?.()
      } catch {
        // Ignore errors from earlier boot listeners
      }
      if (!window.FB) {
        reject(new Error('Facebook SDK failed to initialize.'))
        return
      }
      window.FB.init({
        appId,
        autoLogAppEvents: true,
        xfbml: true,
        version: META_JS_SDK_VERSION,
      })
      resolve(window.FB)
    }

    const existingScript = document.getElementById('facebook-jssdk')
    if (existingScript) return

    const script = document.createElement('script')
    script.id = 'facebook-jssdk'
    script.src = 'https://connect.facebook.net/en_US/sdk.js'
    script.async = true
    script.defer = true
    script.crossOrigin = 'anonymous'
    script.onerror = () =>
      reject(
        new Error(
          'Could not load Meta SDK script (connect.facebook.net). Check your network or content blocker.',
        ),
      )
    document.body.appendChild(script)
  })
}

export function WhatsAppEmbeddedSignupButton({
  mode,
  partnerToken,
  appId: propAppId,
  configId: propConfigId,
  defaultCoexistence = false,
  prefill,
  disabled = false,
  labels,
  onSuccess,
  onError,
}: WhatsAppEmbeddedSignupButtonProps) {
  const [coexistenceOverride, setCoexistenceOverride] = useState<boolean | null>(
    null,
  )
  const coexistence = coexistenceOverride ?? defaultCoexistence
  const [connecting, setConnecting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isInsecureHttp, setIsInsecureHttp] = useState(false)
  const [currentOrigin, setCurrentOrigin] = useState('')

  const sessionInfoRef = useRef<SessionInfoRef>({
    wabaId: null,
    phoneNumberId: null,
    eventStatus: null,
    errorMessage: null,
  })
  const settleWaiterRef = useRef<(() => void) | null>(null)
  const popupWatchTimerRef = useRef<number | null>(null)
  const autoSubmittedCodeRef = useRef<string | null>(null)

  const resolvedCfg = useMemo(
    () =>
      resolveMetaEmbeddedSignupConfig({
        appId: propAppId,
        configId: propConfigId,
      }),
    [propAppId, propConfigId],
  )
  const { appId, configId, enabled: isConfigured } = resolvedCfg

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (typeof window === 'undefined') return
      setIsInsecureHttp(window.location.protocol !== 'https:')
      setCurrentOrigin(`${window.location.origin}${window.location.pathname}`)
    })
  }, [])

  useEffect(() => {
    return () => {
      if (popupWatchTimerRef.current !== null) {
        window.clearInterval(popupWatchTimerRef.current)
      }
    }
  }, [])

  const hostedOnboardUrl = useMemo(
    () =>
      buildMetaHostedEmbeddedSignupUrl({
        appId,
        configId,
        coexistence,
        prefill,
        redirectUri: currentOrigin || undefined,
      }),
    [appId, configId, coexistence, prefill, currentOrigin],
  )

  const submitAuthorizationCode = useCallback(
    async (code: string, redirectUri?: string) => {
      const endpoint =
        mode === 'partner'
          ? '/api/partner/embedded-signup'
          : '/api/whatsapp/embedded-signup'

      const payload: Record<string, unknown> = {
        code,
        waba_id: sessionInfoRef.current.wabaId,
        phone_number_id: sessionInfoRef.current.phoneNumberId,
        coexistence,
      }
      if (redirectUri) {
        payload.redirect_uri = redirectUri
      }
      if (mode === 'partner') {
        payload.token = partnerToken ?? ''
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const json = (await response.json().catch(() => ({}))) as Record<
        string,
        unknown
      >
      if (!response.ok) {
        const message =
          (typeof json.error === 'string' && json.error) ||
          'Failed to complete WhatsApp Embedded Signup.'
        throw new Error(message)
      }

      return json as unknown as EmbeddedSignupSuccessPayload
    },
    [coexistence, mode, partnerToken],
  )

  /**
   * Wait briefly (up to 1500ms) for `WA_EMBEDDED_SIGNUP` session-info
   * postMessage when `FB.login` returns `authResponse.code` slightly earlier.
   */
  const waitForSessionInfo = () =>
    new Promise<void>((resolve) => {
      if (sessionInfoRef.current.wabaId && sessionInfoRef.current.phoneNumberId) {
        resolve()
        return
      }
      const timeout = window.setTimeout(() => {
        settleWaiterRef.current = null
        resolve()
      }, 1500)
      settleWaiterRef.current = () => {
        window.clearTimeout(timeout)
        settleWaiterRef.current = null
        resolve()
      }
    })

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!META_MESSAGE_ORIGINS.has(event.origin)) {
        return
      }
      try {
        const parsed =
          typeof event.data === 'string'
            ? (JSON.parse(event.data) as Record<string, unknown>)
            : (event.data as Record<string, unknown> | null)
        if (!parsed || parsed.type !== 'WA_EMBEDDED_SIGNUP') return

        const eventName =
          typeof parsed.event === 'string' ? parsed.event.trim() : ''
        const data = (parsed.data as Record<string, unknown> | undefined) ?? {}

        if (FINISH_EVENTS.has(eventName)) {
          const wabaId =
            typeof data.waba_id === 'string' ? data.waba_id.trim() : null
          const phoneId =
            typeof data.phone_number_id === 'string'
              ? data.phone_number_id.trim()
              : null
          const code =
            typeof data.code === 'string' ? data.code.trim() : null

          if (wabaId) sessionInfoRef.current.wabaId = wabaId
          if (phoneId) sessionInfoRef.current.phoneNumberId = phoneId
          sessionInfoRef.current.eventStatus = eventName
          settleWaiterRef.current?.()

          if (code && autoSubmittedCodeRef.current !== code) {
            autoSubmittedCodeRef.current = code
            setConnecting(true)
            void submitAuthorizationCode(code, currentOrigin || undefined)
              .then((result) => {
                setConnecting(false)
                onSuccess?.(result)
              })
              .catch((err: unknown) => {
                const message =
                  err instanceof Error ? err.message : 'Embedded Signup failed.'
                setConnecting(false)
                setErrorMsg(message)
                onError?.(message)
              })
          }
        } else if (eventName === 'CANCEL') {
          const step =
            typeof data.current_step === 'string' ? data.current_step : ''
          sessionInfoRef.current.eventStatus = 'CANCEL'
          sessionInfoRef.current.errorMessage = step
            ? `WhatsApp setup was canceled at step: ${step}.`
            : (labels?.popupCanceled ??
              'WhatsApp signup window was closed before completing authorization.')
          settleWaiterRef.current?.()
        } else if (eventName === 'ERROR') {
          const metaErr =
            typeof data.error_message === 'string'
              ? data.error_message
              : 'Meta Embedded Signup reported an error.'
          sessionInfoRef.current.eventStatus = 'ERROR'
          sessionInfoRef.current.errorMessage = metaErr
          settleWaiterRef.current?.()
        }
      } catch {
        // Non-JSON Meta postMessage events are ignored cleanly.
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [
    currentOrigin,
    labels?.popupCanceled,
    onError,
    onSuccess,
    submitAuthorizationCode,
  ])

  // Complete Meta-hosted Embedded Signup redirect flow (`?code=...&waba_id=...`)
  useEffect(() => {
    if (typeof window === 'undefined' || !isConfigured) return
    const url = new URL(window.location.href)
    const code = url.searchParams.get('code')?.trim()
    if (!code || autoSubmittedCodeRef.current === code) return

    const wabaParam = url.searchParams.get('waba_id')?.trim()
    const phoneParam = url.searchParams.get('phone_number_id')?.trim()
    if (wabaParam) sessionInfoRef.current.wabaId = wabaParam
    if (phoneParam) sessionInfoRef.current.phoneNumberId = phoneParam

    const redirectUri = `${window.location.origin}${window.location.pathname}`
    autoSubmittedCodeRef.current = code

    // Clean OAuth parameters from the visible URL while preserving non-OAuth params (e.g. ?token=)
    url.searchParams.delete('code')
    url.searchParams.delete('waba_id')
    url.searchParams.delete('phone_number_id')
    url.searchParams.delete('state')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)

    void Promise.resolve()
      .then(() => {
        setConnecting(true)
        return submitAuthorizationCode(code, redirectUri)
      })
      .then((result) => {
        setConnecting(false)
        onSuccess?.(result)
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error ? err.message : 'Embedded Signup failed.'
        setConnecting(false)
        setErrorMsg(message)
        onError?.(message)
      })
  }, [isConfigured, onError, onSuccess, submitAuthorizationCode])

  const handleSdkConnect = async () => {
    if (!isConfigured || connecting || disabled) return
    setErrorMsg(null)

    if (window.location.protocol !== 'https:') {
      const httpsError =
        'Meta Facebook JS SDK requires an HTTPS domain (http://localhost is blocked by Meta). Open WatBot over an HTTPS tunnel (e.g. ngrok http 3000) or your deployed HTTPS domain.'
      setErrorMsg(httpsError)
      onError?.(httpsError)
      return
    }

    setConnecting(true)
    sessionInfoRef.current = {
      wabaId: null,
      phoneNumberId: null,
      eventStatus: null,
      errorMessage: null,
    }

    try {
      const fb = await loadMetaSdk(appId)
      const extras = buildEmbeddedSignupExtras({ coexistence, prefill })

      fb.login(
        (response) => {
          const code = response.authResponse?.code
          if (!code) {
            const canceledMsg =
              sessionInfoRef.current.errorMessage ??
              labels?.popupCanceled ??
              'WhatsApp signup window was closed before completing authorization.'
            setConnecting(false)
            setErrorMsg(canceledMsg)
            onError?.(canceledMsg)
            return
          }

          void waitForSessionInfo()
            .then(() => submitAuthorizationCode(code))
            .then((result) => {
              setConnecting(false)
              onSuccess?.(result)
            })
            .catch((err: unknown) => {
              const message =
                err instanceof Error ? err.message : 'Embedded Signup failed.'
              setConnecting(false)
              setErrorMsg(message)
              onError?.(message)
            })
        },
        {
          config_id: configId,
          response_type: 'code',
          override_default_response_type: true,
          extras,
        },
      )
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not initialize Meta SDK.'
      setConnecting(false)
      setErrorMsg(message)
      onError?.(message)
    }
  }

  const handleOpenHostedOnboarding = () => {
    if (!isConfigured || connecting || disabled) return
    setErrorMsg(null)
    sessionInfoRef.current = {
      wabaId: null,
      phoneNumberId: null,
      eventStatus: null,
      errorMessage: null,
    }

    const width = 620
    const height = 760
    const left = Math.max(
      0,
      Math.round(window.screenX + (window.outerWidth - width) / 2),
    )
    const top = Math.max(
      0,
      Math.round(window.screenY + (window.outerHeight - height) / 2),
    )
    const popup = window.open(
      hostedOnboardUrl,
      'watbot_meta_embedded_signup',
      `popup=yes,width=${width},height=${height},left=${left},top=${top},noopener=no`,
    )

    if (!popup) {
      window.open(hostedOnboardUrl, '_blank', 'noopener,noreferrer')
      return
    }

    setConnecting(true)
    if (popupWatchTimerRef.current !== null) {
      window.clearInterval(popupWatchTimerRef.current)
    }
    popupWatchTimerRef.current = window.setInterval(() => {
      if (popup.closed) {
        if (popupWatchTimerRef.current !== null) {
          window.clearInterval(popupWatchTimerRef.current)
          popupWatchTimerRef.current = null
        }
        setConnecting(
          (stillConnecting) =>
            stillConnecting && Boolean(autoSubmittedCodeRef.current),
        )
      }
    }, 500)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-muted/40 p-3.5">
        <div className="space-y-1">
          <Label
            htmlFor={`wa-coexistence-${mode}`}
            className="text-sm font-medium text-foreground cursor-pointer"
          >
            {labels?.coexistenceLabel ??
              'Keep WhatsApp Business mobile app active (Coexistence)'}
          </Label>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {labels?.coexistenceHint ??
              'Enable this if you want to continue using the WhatsApp Business app on your phone alongside WatBot automation.'}
          </p>
        </div>
        <Switch
          id={`wa-coexistence-${mode}`}
          checked={coexistence}
          onCheckedChange={setCoexistenceOverride}
          disabled={disabled || connecting || !isConfigured}
        />
      </div>

      {isInsecureHttp && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <AlertTriangle className="size-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Meta Embedded Signup JS SDK requires <strong>HTTPS</strong> and an allowlisted domain in Meta Portal. When testing locally, expose WatBot over an HTTPS tunnel (e.g. <code className="font-mono">ngrok http 3000</code>) or use <code className="font-mono">https://watbot.selltechindproductions.in</code>.
          </span>
        </div>
      )}

      {!isConfigured ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <AlertCircle className="size-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            {labels?.notConfigured ??
              'One-click Embedded Signup requires Meta App ID and Embedded Signup Config ID.'}
          </span>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
          <AlertCircle className="size-4 text-red-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={handleSdkConnect}
            disabled={!isConfigured || disabled || connecting}
            className="bg-[#00A859] hover:bg-[#008f4c] text-white font-medium"
          >
            {connecting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {labels?.connecting ?? 'Connecting WhatsApp...'}
              </>
            ) : (
              <>
                <MessageSquare className="size-4" />
                {labels?.button ?? 'Connect with WhatsApp'}
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleOpenHostedOnboarding}
            disabled={!isConfigured || disabled || connecting}
            className="border-border"
          >
            {labels?.hostedButton ?? 'Meta Hosted Page'}
            <ExternalLink className="size-3.5 opacity-80" />
          </Button>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5 text-emerald-500" />
          Meta SDK {META_JS_SDK_VERSION} · OAuth v4
        </span>
      </div>

      {coexistence && isConfigured ? (
        <p className="flex items-center gap-1.5 text-[11px] text-emerald-400/90">
          <CheckCircle2 className="size-3.5 shrink-0" />
          Coexistence mode selected — scan the QR inside Meta Business onboarding to link your phone.
        </p>
      ) : null}
    </div>
  )
}
