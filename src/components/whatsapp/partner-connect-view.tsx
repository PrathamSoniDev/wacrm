'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, AlertTriangle, ArrowLeft } from 'lucide-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  WhatsAppEmbeddedSignupButton,
  type EmbeddedSignupSuccessPayload,
} from './embedded-signup-button'
import { BRAND } from '@/lib/brand'

interface OnboardingMeta {
  valid: boolean
  partner: string
  business_name: string
  coexistence_default: boolean
  return_url: string | null
  enabled: boolean
  app_id: string | null
  config_id: string | null
}

export function PartnerConnectWhatsAppView({ token }: { token: string }) {
  const [loading, setLoading] = useState(Boolean(token))
  const [loadError, setLoadError] = useState<string | null>(
    token ? null : 'Token de conexão ausente. Volte ao painel e tente novamente.',
  )
  const [meta, setMeta] = useState<OnboardingMeta | null>(null)
  const [connectedResult, setConnectedResult] =
    useState<EmbeddedSignupSuccessPayload | null>(null)

  useEffect(() => {
    if (!token) return

    let cancelled = false
    fetch(`/api/partner/embedded-signup?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as Record<
          string,
          unknown
        >
        if (!res.ok) {
          throw new Error(
            (typeof json.error === 'string' && json.error) ||
              'Link de conexão inválido ou expirado.',
          )
        }
        if (!cancelled) {
          setMeta(json as unknown as OnboardingMeta)
          setLoading(false)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Não foi possível validar o link de conexão.',
          )
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [token])

  return (
    <main className="min-h-dvh-safe wb-safe-x wb-safe-bottom bg-[#030806] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            WatBot × BALLX Store
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Conectar WhatsApp Business
          </h1>
          <p className="text-sm text-zinc-400">
            Autorize seu número oficial da Meta para ativar o atendimento e a IA no WatBot.
          </p>
        </div>

        <Card className="bg-zinc-950/90 border-zinc-800 text-zinc-100">
          {loading ? (
            <CardContent className="py-12 flex flex-col items-center gap-3">
              <Loader2 className="size-6 animate-spin text-emerald-400" />
              <p className="text-sm text-zinc-400">
                Validando sessão de conexão segura...
              </p>
            </CardContent>
          ) : loadError ? (
            <CardContent className="py-8 space-y-4">
              <div className="flex items-start gap-3 text-amber-300">
                <AlertTriangle className="size-5 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-medium text-sm">Link indisponível</p>
                  <p className="text-xs text-zinc-400">{loadError}</p>
                </div>
              </div>
            </CardContent>
          ) : connectedResult ? (
            <CardContent className="py-8 space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="size-6 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-white">
                    WhatsApp conectado com sucesso!
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Número:{' '}
                    <span className="text-zinc-200 font-medium">
                      {connectedResult.phone_info?.display_phone_number ||
                        connectedResult.phone_number_id}
                    </span>
                    {connectedResult.coexistence_enabled
                      ? ' • Coexistência ativa (App WhatsApp Business + WatBot)'
                      : ''}
                  </p>
                </div>
              </div>

              {(connectedResult.return_url || meta?.return_url) && (
                <Button
                  type="button"
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={() => {
                    const dest = connectedResult.return_url || meta?.return_url
                    if (dest) window.location.href = dest
                  }}
                >
                  <ArrowLeft className="size-4" />
                  Voltar ao painel BALLX
                </Button>
              )}
            </CardContent>
          ) : meta ? (
            <>
              <CardHeader>
                <CardTitle className="text-base text-white">
                  {meta.business_name}
                </CardTitle>
                <CardDescription className="text-zinc-400">
                  Clique abaixo para entrar com sua conta Meta / Facebook e selecionar o número do WhatsApp.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <WhatsAppEmbeddedSignupButton
                  mode="partner"
                  partnerToken={token}
                  appId={meta.app_id}
                  configId={meta.config_id}
                  defaultCoexistence={meta.coexistence_default}
                  prefill={{
                    businessName: meta.business_name,
                    country: 'BR',
                  }}
                  labels={{
                    button: 'Conectar WhatsApp com a Meta',
                    hostedButton: 'Página Hospedada Meta',
                    connecting: 'Conectando seu WhatsApp...',
                    coexistenceLabel:
                      'Manter o WhatsApp Business no celular ativo (Coexistência)',
                    coexistenceHint:
                      'Ative esta opção para continuar respondendo pelo aplicativo WhatsApp Business no celular junto com a automação do WatBot.',
                    notConfigured:
                      'Embedded Signup aguardando configuração das variáveis NEXT_PUBLIC_META_APP_ID e NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID.',
                    popupCanceled:
                      'A janela da Meta foi fechada antes da conclusão. Tente novamente.',
                  }}
                  onSuccess={(result) => setConnectedResult(result)}
                />
              </CardContent>
            </>
          ) : null}
        </Card>

        <p className="text-center text-xs text-zinc-500">
          {BRAND.fullName}
        </p>
      </div>
    </main>
  )
}
