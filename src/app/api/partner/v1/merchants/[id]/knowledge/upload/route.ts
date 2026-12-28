import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { loadEmbeddingsKey } from '@/lib/ai/config'
import {
  extractDocumentText,
  getSupportedExtension,
  MAX_DOCUMENT_BYTES,
} from '@/lib/ai/extract-document-text'
import { ingestDocument, type IngestResult } from '@/lib/ai/knowledge'
import {
  authenticatePartnerRequest,
  resolvePartnerAccount,
} from '@/lib/partner/auth'
import { logPartnerAuditEvent } from '@/lib/partner/audit'

type Params = { params: Promise<{ id: string }> }

/**
 * POST /api/partner/v1/merchants/[id]/knowledge/upload
 *
 * Accepts either:
 *   1. multipart/form-data (`file`, optional `title`)
 *   2. application/json (`{ filename, content_base64, title? }`)
 *
 * Extracts clean text from PDF (.pdf), Word (.docx), Text (.txt), or Markdown (.md),
 * persists the document into `ai_knowledge_documents`, and runs chunking/embeddings
 * for Gemini RAG indexing.
 */
export async function POST(request: Request, { params }: Params) {
  const auth = authenticatePartnerRequest(request)
  if (!auth.ok) return auth.response

  const { id } = await params
  const contentType = (request.headers.get('content-type') ?? '').toLowerCase()

  let filename = ''
  let customTitle = ''
  let buffer: Buffer | null = null

  if (contentType.includes('multipart/form-data')) {
    let formData: FormData
    try {
      formData = await request.formData()
    } catch {
      return NextResponse.json(
        { error: 'Invalid multipart form data.' },
        { status: 400 },
      )
    }

    const file = formData.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'A document file field named "file" is required.' },
        { status: 400 },
      )
    }
    filename = file.name || 'document.txt'
    const rawTitle = formData.get('title')
    customTitle = typeof rawTitle === 'string' ? rawTitle.trim() : ''

    if (file.size > MAX_DOCUMENT_BYTES) {
      return NextResponse.json(
        { error: 'File exceeds the 10 MB maximum upload limit.' },
        { status: 413 },
      )
    }
    const ab = await file.arrayBuffer()
    buffer = Buffer.from(ab)
  } else {
    const body = (await request.json().catch(() => null)) as {
      filename?: unknown
      content_base64?: unknown
      title?: unknown
    } | null
    if (!body || typeof body.filename !== 'string' || typeof body.content_base64 !== 'string') {
      return NextResponse.json(
        { error: 'filename and content_base64 are required.' },
        { status: 400 },
      )
    }
    filename = body.filename.trim()
    customTitle = typeof body.title === 'string' ? body.title.trim() : ''
    try {
      buffer = Buffer.from(body.content_base64, 'base64')
    } catch {
      return NextResponse.json(
        { error: 'Invalid base64 file content.' },
        { status: 400 },
      )
    }
    if (buffer.length > MAX_DOCUMENT_BYTES) {
      return NextResponse.json(
        { error: 'File exceeds the 10 MB maximum upload limit.' },
        { status: 413 },
      )
    }
  }

  if (!getSupportedExtension(filename)) {
    return NextResponse.json(
      {
        error:
          'Unsupported file format. Please upload a PDF (.pdf), Word (.docx), Text (.txt), or Markdown (.md) file.',
      },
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
    action: 'partner.knowledge.uploaded',
    externalMerchantId: account.external_merchant_id,
    accountId: account.id,
    method: 'POST',
    path: new URL(request.url).pathname,
    statusCode: 200,
    summary: 'Uploaded knowledge document (POST)',
  })

  let extracted
  try {
    extracted = await extractDocumentText(filename, buffer)
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Failed to extract document text.'
    return NextResponse.json({ error: msg }, { status: 422 })
  }

  const derivedTitle =
    customTitle ||
    filename
      .replace(/\.(pdf|docx|txt|md)$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() ||
    'Uploaded Document'

  const { data: doc, error: insertErr } = await db
    .from('ai_knowledge_documents')
    .insert({
      account_id: account.id,
      created_by: account.owner_user_id,
      title: derivedTitle.slice(0, 180),
      content: extracted.text,
    })
    .select('id, title, content, updated_at')
    .single()

  if (insertErr || !doc) {
    return NextResponse.json(
      { error: 'Failed to save extracted knowledge document.' },
      { status: 500 },
    )
  }

  const { key: embeddingsApiKey } = await loadEmbeddingsKey(db, account.id)
  let ingest: IngestResult | null = null
  try {
    ingest = await ingestDocument(
      db,
      account.id,
      { embeddingsApiKey },
      doc.id as string,
      extracted.text,
    )
  } catch (err) {
    console.warn('[knowledge/upload] ingest warning (text still saved):', err)
  }

  return NextResponse.json(
    {
      id: doc.id,
      title: doc.title,
      filename,
      extension: extracted.extension,
      extraction_method: extracted.method,
      chars_extracted: extracted.text.length,
      keyword_only: ingest?.keywordOnly ?? true,
      document: {
        id: doc.id,
        title: doc.title,
        content: extracted.text,
        updated_at: doc.updated_at,
      },
    },
    { status: 201 },
  )
}
