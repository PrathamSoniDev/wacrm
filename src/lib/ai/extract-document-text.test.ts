import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  extractDocumentText,
  getSupportedExtension,
} from './extract-document-text'

function buildMinimalZip(entryName: string, content: Buffer): Buffer {
  const nameBuf = Buffer.from(entryName, 'utf8')
  const compressed = deflateRawSync(content)
  const local = Buffer.alloc(30 + nameBuf.length + compressed.length)
  local.writeUInt32LE(0x04034b50, 0) // signature
  local.writeUInt16LE(20, 4) // version
  local.writeUInt16LE(0, 6) // flags
  local.writeUInt16LE(8, 8) // deflate
  local.writeUInt32LE(compressed.length, 18)
  local.writeUInt32LE(content.length, 22)
  local.writeUInt16LE(nameBuf.length, 26)
  local.writeUInt16LE(0, 28)
  nameBuf.copy(local, 30)
  compressed.copy(local, 30 + nameBuf.length)
  return local
}

describe('extractDocumentText', () => {
  it('validates supported extensions accurately', () => {
    expect(getSupportedExtension('FAQ.PDF')).toBe('pdf')
    expect(getSupportedExtension('manual.docx')).toBe('docx')
    expect(getSupportedExtension('notes.txt')).toBe('txt')
    expect(getSupportedExtension('guide.md')).toBe('md')
    expect(getSupportedExtension('shell.php')).toBeNull()
    expect(getSupportedExtension('script.exe')).toBeNull()
  })

  it('extracts plain UTF-8 text and markdown', async () => {
    const res = await extractDocumentText(
      'faq.txt',
      Buffer.from('Pergunta: Como pagar?\r\n\r\n\r\nResposta: Via PIX ou cartão.', 'utf8'),
    )
    expect(res.method).toBe('plain')
    expect(res.text).toBe('Pergunta: Como pagar?\n\nResposta: Via PIX ou cartão.')
  })

  it('extracts readable text from .docx ZIP archives', async () => {
    const xml =
      '<?xml version="1.0"?><w:document><w:body>' +
      '<w:p><w:r><w:t>BALLX Cashback &amp; Benefits</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t>Earn cashback on every order.</w:t></w:r></w:p>' +
      '</w:body></w:document>'
    const docx = buildMinimalZip('word/document.xml', Buffer.from(xml, 'utf8'))
    const res = await extractDocumentText('ballx-faq.docx', docx)
    expect(res.method).toBe('docx_xml')
    expect(res.text).toContain('BALLX Cashback & Benefits')
    expect(res.text).toContain('Earn cashback on every order.')
  })

  it('extracts text from uncompressed PDF BT/ET streams', async () => {
    const pdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Length 120 >>\nstream\nBT /F1 12 Tf (Hello BALLX WatBot PDF Knowledge Base document with plenty of text!) Tj ET\nendstream\nendobj\n%%EOF',
      'latin1',
    )
    const res = await extractDocumentText('catalog.pdf', pdf)
    expect(res.method).toBe('pdf_stream')
    expect(res.text).toContain('Hello BALLX WatBot PDF Knowledge Base')
  })

  it('rejects unsupported file extensions cleanly', async () => {
    await expect(
      extractDocumentText('evil.php', Buffer.from('<?php echo 1; ?>')),
    ).rejects.toThrow(/Unsupported file type/i)
  })
})
