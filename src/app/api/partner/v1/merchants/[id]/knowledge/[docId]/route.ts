import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { loadEmbeddingsKey } from '@/lib/ai/config'
import { ingestDocument, type IngestResult } from '@/lib/ai/knowledge'
import { AiError } from '@/lib/ai/types'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string; docId: string }> }

/**
 * GET /api/partner/v1/merchants/[id]/knowledge/[docId]
 */
export async function GET(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, docId } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  const { data, error } = await db
    .from('ai_knowledge_documents')
    .select('id, title, content, updated_at')
    .eq('account_id', account.id)
    .eq('id', docId)
    .maybeSingle()

  if (error) {
    return NextResponse.json(
      { error: 'Failed to load knowledge document.' },
      { status: 500 },
    )
  }
  if (!data) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  }

  return NextResponse.json(data)
}

/**
 * PATCH /api/partner/v1/merchants/[id]/knowledge/[docId]
 */
export async function PATCH(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, docId } = await params
  const body = (await request.json().catch(() => null)) as {
    title?: unknown
    content?: unknown
  } | null

  const title = typeof body?.title === 'string' ? body.title.trim() : undefined
  const content =
    typeof body?.content === 'string' ? body.content.trim() : undefined

  if (title === undefined && content === undefined) {
    return NextResponse.json(
      { error: 'Provide title or content to update.' },
      { status: 400 },
    )
  }
  if (title !== undefined && !title) {
    return NextResponse.json(
      { error: 'title cannot be empty.' },
      { status: 400 },
    )
  }
  if (content !== undefined && !content) {
    return NextResponse.json(
      { error: 'content cannot be empty.' },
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
    action: 'partner.knowledge.item',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'PATCH',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Modified knowledge document (PATCH)',
  })

  const update: Record<string, string> = {}
  if (title !== undefined) update.title = title
  if (content !== undefined) update.content = content

  const { data: updated, error } = await db
    .from('ai_knowledge_documents')
    .update(update)
    .eq('account_id', account.id)
    .eq('id', docId)
    .select('id')
    .maybeSingle()

  if (error) {
    return NextResponse.json(
      { error: 'Failed to update knowledge document.' },
      { status: 500 },
    )
  }
  if (!updated) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  }

  if (content !== undefined) {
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
        docId,
        content,
      )
    } catch (err) {
      const message =
        err instanceof AiError ? err.message : 'Knowledge indexing failed.'
      return NextResponse.json({
        id: docId,
        updated: true,
        indexed: false,
        keyword_only: false,
        warning: message,
      })
    }

    if (ingest.keywordOnly) {
      const message =
        ingest.embedError instanceof AiError
          ? ingest.embedError.message
          : 'Embeddings unavailable; indexed for keyword search only.'
      return NextResponse.json({
        id: docId,
        updated: true,
        indexed: true,
        keyword_only: true,
        warning: message,
      })
    }

    if (corrupt) {
      return NextResponse.json({
        id: docId,
        updated: true,
        indexed: true,
        keyword_only: false,
        warning: 'Embeddings key unreadable; indexed for keyword search.',
      })
    }
  }

  return NextResponse.json({
    id: docId,
    updated: true,
    indexed: content !== undefined ? true : false,
    keyword_only: false,
  })
}

/**
 * DELETE /api/partner/v1/merchants/[id]/knowledge/[docId]
 */
export async function DELETE(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id, docId } = await params
  const db = supabaseAdmin()
  const account = await resolvePartnerAccount(db, auth.partnerSource, id)
  if (!account) {
    return NextResponse.json({ error: 'Merchant not found.' }, { status: 404 })
  }

  void logPartnerAuditEvent(db, {
    partnerSource: auth.partnerSource,
    action: 'partner.knowledge.item',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'DELETE',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Modified knowledge document (DELETE)',
  })

  const { data: deleted, error } = await db
    .from('ai_knowledge_documents')
    .delete()
    .eq('account_id', account.id)
    .eq('id', docId)
    .select('id')
    .maybeSingle()

  if (error) {
    return NextResponse.json(
      { error: 'Failed to delete knowledge document.' },
      { status: 500 },
    )
  }
  if (!deleted) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  }

  return NextResponse.json({ deleted: true, id: docId })
}
