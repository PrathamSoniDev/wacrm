import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'

/**
 * Verifies a cron HTTP request against one or more configured candidate secrets.
 * Accepts either the `x-cron-secret` header or `Authorization: Bearer <secret>`.
 * Returns `null` when authorized, or a 503/401 NextResponse when rejected.
 */
export function verifyCronRequest(
  request: Request,
  candidateSecrets: Array<string | undefined>,
): NextResponse | null {
  const configuredSecrets = candidateSecrets
    .map((secret) => secret?.trim())
    .filter((secret): secret is string => Boolean(secret && secret.length > 0))

  if (configuredSecrets.length === 0) {
    return NextResponse.json({ error: 'cron not configured' }, { status: 503 })
  }

  const headerSecret = request.headers.get('x-cron-secret')?.trim() ?? ''
  const authHeader = request.headers.get('authorization')?.trim() ?? ''
  const bearerSecret = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : ''

  const supplied = headerSecret || bearerSecret
  if (!supplied) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const suppliedBuf = Buffer.from(supplied)
  let matched = false
  for (const expected of configuredSecrets) {
    const expectedBuf = Buffer.from(expected)
    if (
      suppliedBuf.length === expectedBuf.length &&
      timingSafeEqual(suppliedBuf, expectedBuf)
    ) {
      matched = true
    }
  }

  if (!matched) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  return null
}
