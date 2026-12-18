import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  resolveAccountMock,
  loadEmbeddingsKeyMock,
  ingestDocumentMock,
  fakeDb,
} = vi.hoisted(() => {
  const docs = [
    {
      id: 'doc-1',
      title: 'Trocas e devoluções',
      content: 'Prazo de 7 dias corridos.',
      updated_at: '2026-12-18T10:00:00Z',
    },
  ]

  const fakeDb = {
    from: vi.fn((table: string) => {
      if (table === 'partner_idempotency_keys') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  maybeSingle: vi.fn(async () => ({ data: null })),
                })),
              })),
            })),
          })),
          upsert: vi.fn(() => Promise.resolve({ error: null })),
        }
      }
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(async () => ({ data: docs, error: null })),
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: docs[0], error: null })),
            })),
          })),
        })),
        insert: vi.fn(() => ({
          select: vi.fn(() => ({
            single: vi.fn(async () => ({ data: { id: 'doc-2' }, error: null })),
          })),
        })),
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              select: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: { id: 'doc-1' },
                  error: null,
                })),
              })),
            })),
          })),
        })),
        delete: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              select: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: { id: 'doc-1' },
                  error: null,
                })),
              })),
            })),
          })),
        })),
      }
    }),
  }

  return {
    resolveAccountMock: vi.fn(),
    loadEmbeddingsKeyMock: vi.fn(),
    ingestDocumentMock: vi.fn(),
    fakeDb,
  }
})

vi.mock('@/lib/ai/admin-client', () => ({ supabaseAdmin: () => fakeDb }))
vi.mock('@/lib/partner/auth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/partner/auth')>(
    '@/lib/partner/auth',
  )
  return { ...actual, resolvePartnerAccount: resolveAccountMock }
})
vi.mock('@/lib/ai/config', () => ({ loadEmbeddingsKey: loadEmbeddingsKeyMock }))
vi.mock('@/lib/ai/knowledge', () => ({ ingestDocument: ingestDocumentMock }))

import { GET as listDocs, POST as createDoc } from './route'
import {
  DELETE as deleteDoc,
  GET as getDoc,
  PATCH as patchDoc,
} from './[docId]/route'

const TEST_KEY = 'test-partner-api-key'

describe('Partner Knowledge Base CRUD routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.BALLX_PARTNER_API_KEY = TEST_KEY
    resolveAccountMock.mockResolvedValue({
      id: 'acct-ballx',
      owner_user_id: 'owner-1',
      partner_source: 'ballx',
      external_merchant_id: 'ballx-store',
    })
    loadEmbeddingsKeyMock.mockResolvedValue({ key: null, corrupt: false })
    ingestDocumentMock.mockResolvedValue({ keywordOnly: false })
  })

  it('lists knowledge documents via GET', async () => {
    const req = new Request('http://localhost/api/partner/v1/merchants/ballx-store/knowledge', {
      headers: { 'X-Partner-Api-Key': TEST_KEY },
    })
    const res = await listDocs(req, { params: Promise.resolve({ id: 'ballx-store' }) })
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.documents).toHaveLength(1)
    expect(json.documents[0].title).toBe('Trocas e devoluções')
  })

  it('creates and indexes a knowledge document via POST (201)', async () => {
    const req = new Request('http://localhost/api/partner/v1/merchants/ballx-store/knowledge', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Partner-Api-Key': TEST_KEY,
      },
      body: JSON.stringify({
        title: 'Prazo de envio',
        content: 'Enviamos em até 24 horas úteis.',
      }),
    })
    const res = await createDoc(req, { params: Promise.resolve({ id: 'ballx-store' }) })
    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json.id).toBe('doc-2')
    expect(json.indexed).toBe(true)
    expect(ingestDocumentMock).toHaveBeenCalledWith(
      fakeDb,
      'acct-ballx',
      { embeddingsApiKey: null },
      'doc-2',
      'Enviamos em até 24 horas úteis.',
    )
  })

  it('reads, updates with reindex, and deletes a document', async () => {
    const getRes = await getDoc(
      new Request('http://localhost/api/partner/v1/merchants/ballx-store/knowledge/doc-1', {
        headers: { 'X-Partner-Api-Key': TEST_KEY },
      }),
      { params: Promise.resolve({ id: 'ballx-store', docId: 'doc-1' }) },
    )
    expect(getRes.status).toBe(200)

    const patchRes = await patchDoc(
      new Request('http://localhost/api/partner/v1/merchants/ballx-store/knowledge/doc-1', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Partner-Api-Key': TEST_KEY,
        },
        body: JSON.stringify({ content: 'Novo prazo: 14 dias corridos.' }),
      }),
      { params: Promise.resolve({ id: 'ballx-store', docId: 'doc-1' }) },
    )
    expect(patchRes.status).toBe(200)
    expect(ingestDocumentMock).toHaveBeenCalledWith(
      fakeDb,
      'acct-ballx',
      { embeddingsApiKey: null },
      'doc-1',
      'Novo prazo: 14 dias corridos.',
    )

    const delRes = await deleteDoc(
      new Request('http://localhost/api/partner/v1/merchants/ballx-store/knowledge/doc-1', {
        method: 'DELETE',
        headers: { 'X-Partner-Api-Key': TEST_KEY },
      }),
      { params: Promise.resolve({ id: 'ballx-store', docId: 'doc-1' }) },
    )
    expect(delRes.status).toBe(200)
    expect(await delRes.json()).toEqual({ deleted: true, id: 'doc-1' })
  })
})
