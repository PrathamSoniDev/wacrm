import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { loadEmbeddingsKey } from '@/lib/ai/config'
import { ingestDocument, type IngestResult } from '@/lib/ai/knowledge'
import { AiError } from '@/lib/ai/types'
import {
  authenticatePartnerRequest,
  executePartnerIdempotent,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/partner/v1/merchants/[id]/knowledge
 *
 * List all Knowledge Base documents/FAQs for a BALLX merchant or `internal_ballx`
 * workspace so WordPress Admin stays synced with WatBot's Gemini RAG store.
 */
export async function GET(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { data, error } = await db
    .from('ai_knowledge_documents')
    .select('id, title, content, updated_at')
    .eq('account_id', account.id)
    .order('updated_at', { ascending: false })

  if (error) {
    return NextResponse.json(
      { error: 'Failed to load knowledge documents.' },
      { status: 500 },
    )
  }

  return NextResponse.json({ documents: data ?? [] })
}

/**
 * POST /api/partner/v1/merchants/[id]/knowledge
 *
 * Create a Knowledge Base FAQ/document for a partner workspace and run chunking
 * + optional embedding ingestion.
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const body = (await request.json().catch(() => null)) as {
    title?: unknown
    content?: unknown
  } | null

  const title = typeof body?.title === 'string' ? body.title.trim() : ''
  const content = typeof body?.content === 'string' ? body.content.trim() : ''
  if (!title || !content) {
    return NextResponse.json(
      { error: 'title and content are required.' },
      { status: 400 },
    )
  }

  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.knowledge.created',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Managed knowledge base (POST)',
  })

  const idempotencyKey = request.headers.get('idempotency-key')
  return executePartnerIdempotent(
    db,
    {
      partnerSource: auth.partnerSource,
      idempotencyKey,
      endpoint: `POST /api/partner/v1/merchants/${account.id}/knowledge`,
    },
    async () => {
      const { data: doc, error } = await db
        .from('ai_knowledge_documents')
        .insert({
          account_id: account.id,
          created_by: account.owner_user_id,
          title,
          content,
        })
        .select('id')
        .single()

      if (error || !doc) {
        return {
          status: 500,
          body: { error: 'Failed to save knowledge document.' },
        }
      }

      const { key: embeddingsApiKey, corrupt } = await loadEmbeddingsKey(
        db,
        account.id,
      )

      let ingest: IngestResult
      try {
        ingest = await ingestDocument(
          db,
          account.id,
          { embeddingsApiKey },
          doc.id as string,
          content,
        )
      } catch (err) {
        const message =
          err instanceof AiError ? err.message : 'Knowledge indexing failed.'
        return {
          status: 201,
          body: {
            id: doc.id,
            title,
            indexed: false,
            keyword_only: false,
            warning: message,
          },
        }
      }

      if (ingest.keywordOnly) {
        const message =
          ingest.embedError instanceof AiError
            ? ingest.embedError.message
            : 'Embeddings unavailable; indexed for keyword search only.'
        return {
          status: 201,
          body: {
            id: doc.id,
            title,
            indexed: true,
            keyword_only: true,
            warning: message,
          },
        }
      }

      return {
        status: 201,
        body: {
          id: doc.id,
          title,
          indexed: true,
          keyword_only: false,
          ...(corrupt
            ? { warning: 'Embeddings key unreadable; indexed for keyword search.' }
            : {}),
        },
      }
    },
  )
}
