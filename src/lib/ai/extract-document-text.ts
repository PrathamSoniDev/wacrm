import { inflateRawSync, inflateSync } from 'node:zlib'

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024 // 10 MB
export const MAX_DOCX_XML_BYTES = 20 * 1024 * 1024 // 20 MB zip-bomb cap
export const MAX_EXTRACTED_CHARS = 250_000

export type SupportedDocExt = 'pdf' | 'docx' | 'txt' | 'md'

export interface ExtractedDocument {
  extension: SupportedDocExt
  text: string
  method: 'plain' | 'docx_xml' | 'pdf_stream' | 'gemini_pdf'
}

export function getSupportedExtension(filename: string): SupportedDocExt | null {
  const lower = filename.trim().toLowerCase()
  if (lower.endsWith('.pdf')) return 'pdf'
  if (lower.endsWith('.docx')) return 'docx'
  if (lower.endsWith('.txt')) return 'txt'
  if (lower.endsWith('.md')) return 'md'
  return null
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number.parseInt(n, 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : ''
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : ''
    })
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\0/g, '')
    .trim()
    .slice(0, MAX_EXTRACTED_CHARS)
}

/**
 * Minimal zip reader targeting a single entry (`word/document.xml`) inside
 * a DOCX archive using only Node built-in zlib, with strict size limits.
 */
function readZipEntryText(zipBuffer: Buffer, targetName: string): string | null {
  let offset = 0
  const maxEntries = 2048
  let seen = 0

  while (offset + 30 <= zipBuffer.length && seen < maxEntries) {
    const sig = zipBuffer.readUInt32LE(offset)
    if (sig !== 0x04034b50) break // End of local file headers
    seen++

    const compressionMethod = zipBuffer.readUInt16LE(offset + 8)
    const compressedSize = zipBuffer.readUInt32LE(offset + 18)
    const uncompressedSize = zipBuffer.readUInt32LE(offset + 22)
    const nameLen = zipBuffer.readUInt16LE(offset + 26)
    const extraLen = zipBuffer.readUInt16LE(offset + 28)

    const nameStart = offset + 30
    const dataStart = nameStart + nameLen + extraLen
    if (dataStart > zipBuffer.length) break

    const entryName = zipBuffer.subarray(nameStart, nameStart + nameLen).toString('utf8')
    const dataEnd = dataStart + compressedSize
    if (compressedSize > 0 && dataEnd > zipBuffer.length) break

    if (entryName === targetName) {
      if (uncompressedSize > MAX_DOCX_XML_BYTES) {
        throw new Error('DOCX content exceeds safe size limit.')
      }
      const slice = zipBuffer.subarray(dataStart, dataEnd)
      if (compressionMethod === 0) {
        return slice.toString('utf8')
      }
      if (compressionMethod === 8) {
        const inflated = inflateRawSync(slice, { maxOutputLength: MAX_DOCX_XML_BYTES })
        return inflated.toString('utf8')
      }
      throw new Error(`Unsupported DOCX compression method: ${compressionMethod}`)
    }

    offset = dataEnd
  }

  return null
}

function extractDocxText(buffer: Buffer): string {
  const xml = readZipEntryText(buffer, 'word/document.xml')
  if (!xml) {
    throw new Error('Invalid .docx file: word/document.xml not found.')
  }

  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/?>/gi, '\t')
    .replace(/<w:br\b[^>]*\/?>/gi, '\n')
    .replace(/<\/w:p>/gi, '\n')
    .replace(/<\/w:tr>/gi, '\n')
    .replace(/<\/w:tc>/gi, ' | ')
    .replace(/<[^>]+>/g, '')

  return normalizeExtractedText(decodeXmlEntities(withBreaks))
}

function unescapePdfString(s: string): string {
  return s
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_m, oct) => String.fromCharCode(Number.parseInt(oct, 8)))
}

function extractTextFromPdfStreamContent(content: string): string {
  const chunks: string[] = []
  // Match text-showing operators inside PDF BT...ET blocks
  const btBlocks = content.match(/BT[\s\S]*?ET/g) ?? []
  for (const block of btBlocks) {
    const tjMatches = block.match(/\((?:\\.|[^\\)])*\)\s*Tj/g) ?? []
    for (const m of tjMatches) {
      const inner = m.slice(1, m.lastIndexOf(')'))
      chunks.push(unescapePdfString(inner))
    }

    const arrayMatches = block.match(/\[[\s\S]*?\]\s*TJ/g) ?? []
    for (const arr of arrayMatches) {
      const parts = arr.match(/\((?:\\.|[^\\)])*\)/g) ?? []
      const joined = parts.map((p) => unescapePdfString(p.slice(1, -1))).join('')
      if (joined) chunks.push(joined)
    }

    chunks.push('\n')
  }
  return chunks.join(' ')
}

function extractPdfTextLocally(buffer: Buffer): string {
  const latin = buffer.toString('latin1')
  const parts: string[] = []

  const streamRe = /stream\r?\n/g
  let match: RegExpExecArray | null
  while ((match = streamRe.exec(latin)) !== null) {
    const start = match.index + match[0].length
    const end = latin.indexOf('endstream', start)
    if (end === -1) break

    const headerSnippet = latin.slice(Math.max(0, match.index - 220), match.index)
    const slice = buffer.subarray(start, end)
    let textContent = ''

    if (/\/FlateDecode/.test(headerSnippet)) {
      try {
        const inflated = inflateSync(slice, { maxOutputLength: MAX_DOCX_XML_BYTES })
        textContent = inflated.toString('latin1')
      } catch {
        continue
      }
    } else {
      textContent = slice.toString('latin1')
    }

    if (textContent.includes('BT') && textContent.includes('ET')) {
      const extracted = extractTextFromPdfStreamContent(textContent)
      if (extracted.trim()) parts.push(extracted)
    }
  }

  return normalizeExtractedText(parts.join('\n'))
}

async function extractPdfViaGemini(buffer: Buffer, apiKey: string): Promise<string> {
  const endpoint =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
  const res = await fetch(`${endpoint}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: 'Extract ALL readable text from this PDF document verbatim in its original language. Preserve headings, lists, FAQ pairs, and table data clearly. Output only the extracted text with no commentary.',
            },
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: buffer.toString('base64'),
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
      },
    }),
  })

  if (!res.ok) {
    throw new Error(`Gemini PDF extraction failed (${res.status}).`)
  }

  const json = (await res.json().catch(() => null)) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  } | null
  const text = json?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('\n') ?? ''

  return normalizeExtractedText(text)
}

/**
 * Extracts clean plain text from `.txt`, `.md`, `.docx`, or `.pdf` uploads
 * for Gemini RAG knowledge base indexing.
 */
export async function extractDocumentText(
  filename: string,
  buffer: Buffer,
  options?: { geminiApiKey?: string | null },
): Promise<ExtractedDocument> {
  const ext = getSupportedExtension(filename)
  if (!ext) {
    throw new Error('Unsupported file type. Allowed formats: PDF (.pdf), Word (.docx), Text (.txt), Markdown (.md).')
  }
  if (buffer.length === 0) {
    throw new Error('Uploaded file is empty.')
  }
  if (buffer.length > MAX_DOCUMENT_BYTES) {
    throw new Error('File exceeds the 10 MB maximum upload limit.')
  }

  if (ext === 'txt' || ext === 'md') {
    const text = normalizeExtractedText(buffer.toString('utf8'))
    if (!text) throw new Error('No readable text found in file.')
    return { extension: ext, text, method: 'plain' }
  }

  if (ext === 'docx') {
    const text = extractDocxText(buffer)
    if (!text) throw new Error('No readable text found in Word document.')
    return { extension: ext, text, method: 'docx_xml' }
  }

  // PDF: try fast local extraction first, fall back to Gemini multimodal for scanned/CID PDFs
  const localText = extractPdfTextLocally(buffer)
  if (localText.length >= 40) {
    return { extension: 'pdf', text: localText, method: 'pdf_stream' }
  }

  const geminiKey =
    options?.geminiApiKey?.trim() ||
    process.env.PLATFORM_GEMINI_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    ''
  if (geminiKey) {
    const aiText = await extractPdfViaGemini(buffer, geminiKey)
    if (aiText.length > 0) {
      return { extension: 'pdf', text: aiText, method: 'gemini_pdf' }
    }
  }

  if (localText.length > 0) {
    return { extension: 'pdf', text: localText, method: 'pdf_stream' }
  }

  throw new Error(
    'Could not extract readable text from this PDF. Please upload a text-based PDF, a Word (.docx) file, or ensure PLATFORM_GEMINI_API_KEY is configured for scanned PDFs.',
  )
}
