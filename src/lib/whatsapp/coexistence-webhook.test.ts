import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  handleCoexistenceWebhookChange,
  isCoexistenceWebhookField,
} from './coexistence-webhook'

describe('Coexistence webhook handler', () => {
  it('identifies coexistence webhook fields accurately', () => {
    expect(isCoexistenceWebhookField('smb_message_echoes')).toBe(true)
    expect(isCoexistenceWebhookField('smb_app_state_sync')).toBe(true)
    expect(isCoexistenceWebhookField('history')).toBe(true)
    expect(isCoexistenceWebhookField('messages')).toBe(false)
    expect(isCoexistenceWebhookField(null)).toBe(false)
  })

  it('mirrors smb_message_echoes as outbound agent messages and pauses AI auto-reply', async () => {
    const messageUpserts: Record<string, unknown>[] = []
    const convUpdates: Record<string, unknown>[] = []

    const db = {
      from: (table: string) => {
        if (table === 'whatsapp_config') {
          return {
            select: () => ({
              eq: () => ({
                limit: () =>
                  Promise.resolve({
                    data: [{ account_id: 'acct-1', user_id: 'user-1' }],
                    error: null,
                  }),
              }),
            }),
          }
        }
        if (table === 'contacts') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: { id: 'contact-1', name: 'Maria' },
                      error: null,
                    }),
                }),
              }),
            }),
          }
        }
        if (table === 'conversations') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: () =>
                        Promise.resolve({
                          data: { id: 'conv-1' },
                          error: null,
                        }),
                    }),
                  }),
                }),
              }),
            }),
            update: (patch: Record<string, unknown>) => {
              convUpdates.push(patch)
              return {
                eq: () => ({
                  eq: () => Promise.resolve({ error: null }),
                }),
              }
            },
          }
        }
        if (table === 'messages') {
          return {
            upsert: (row: Record<string, unknown>) => {
              messageUpserts.push(row)
              return {
                select: () =>
                  Promise.resolve({ data: [{ id: 'msg-row-1' }], error: null }),
              }
            },
          }
        }
        throw new Error(`Unexpected table: ${table}`)
      },
    } as unknown as SupabaseClient

    const result = await handleCoexistenceWebhookChange(
      {
        field: 'smb_message_echoes',
        wabaId: 'waba-1',
        value: {
          metadata: { phone_number_id: '111222333' },
          message_echoes: [
            {
              id: 'wamid.echo.1',
              from: '5511999990000',
              to: '+55 11 98888-7777',
              timestamp: '1700000100',
              type: 'text',
              text: { body: 'Olá! Já enviamos seu pedido.' },
            },
          ],
        },
      },
      db,
    )

    expect(result.processed).toBe(1)
    expect(messageUpserts).toHaveLength(1)
    expect(messageUpserts[0]).toMatchObject({
      conversation_id: 'conv-1',
      sender_type: 'agent',
      sender_id: 'user-1',
      content_type: 'text',
      content_text: 'Olá! Já enviamos seu pedido.',
      message_id: 'wamid.echo.1',
      status: 'sent',
      ai_generated: false,
    })
    expect(convUpdates).toHaveLength(1)
    expect(convUpdates[0]).toMatchObject({
      last_message_text: 'Olá! Já enviamos seu pedido.',
      ai_autoreply_disabled: true,
    })
  })

  it('syncs smb_app_state_sync contacts without deleting or ignoring valid entries', async () => {
    const contactUpserts: Record<string, unknown>[] = []
    const db = {
      from: (table: string) => {
        if (table === 'whatsapp_config') {
          return {
            select: () => ({
              eq: () => ({
                limit: () =>
                  Promise.resolve({
                    data: [{ account_id: 'acct-1', user_id: 'user-1' }],
                    error: null,
                  }),
              }),
            }),
          }
        }
        if (table === 'contacts') {
          return {
            upsert: vi.fn((row: Record<string, unknown>) => {
              contactUpserts.push(row)
              return Promise.resolve({ error: null })
            }),
          }
        }
        throw new Error(`Unexpected table: ${table}`)
      },
    } as unknown as SupabaseClient

    const res = await handleCoexistenceWebhookChange(
      {
        field: 'smb_app_state_sync',
        wabaId: 'waba-1',
        value: {
          metadata: { phone_number_id: '111222333' },
          state_sync: [
            {
              type: 'contact',
              action: 'add',
              contact: {
                full_name: 'Carlos Silva',
                phone_number: '+55 (11) 97777-6666',
              },
            },
            {
              type: 'contact',
              action: 'remove',
              contact: { phone_number: '+5511000000000' },
            },
          ],
        },
      },
      db,
    )

    expect(res.processed).toBe(1)
    expect(contactUpserts).toHaveLength(1)
    expect(contactUpserts[0]).toMatchObject({
      account_id: 'acct-1',
      phone: '5511977776666',
      name: 'Carlos Silva',
    })
  })
})
