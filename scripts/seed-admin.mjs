#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return
  const raw = readFileSync(filePath, 'utf8')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    let val = trimmed.slice(eqIdx + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    if (!process.env[key]) {
      process.env[key] = val
    }
  }
}

function parseCliArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--email' && argv[i + 1]) {
      out.email = argv[++i]
    } else if (arg === '--password' && argv[i + 1]) {
      out.password = argv[++i]
    }
  }
  return out
}

async function findUserByEmail(admin, targetEmail) {
  const normalized = targetEmail.trim().toLowerCase()
  let page = 1
  const perPage = 200
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage,
    })
    if (error) throw error
    const users = data?.users ?? []
    const match = users.find(
      (u) => typeof u.email === 'string' && u.email.toLowerCase() === normalized,
    )
    if (match) return match
    if (users.length < perPage) return null
    page += 1
  }
}

async function main() {
  const cwd = process.cwd()
  loadEnvFile(join(cwd, '.env.local'))
  loadEnvFile(join(cwd, '.env'))

  const cli = parseCliArgs(process.argv.slice(2))
  const email = (
    cli.email ||
    process.env.ADMIN_SEED_EMAIL ||
    ''
  )
    .trim()
    .toLowerCase()
  const password = cli.password || process.env.ADMIN_SEED_PASSWORD || ''

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()

  if (!supabaseUrl || !serviceKey) {
    console.error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.',
    )
    process.exit(1)
  }
  if (!email || !password) {
    console.error(
      'Provide ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD (or --email / --password).',
    )
    process.exit(1)
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  let user = await findUserByEmail(admin, email)
  if (user) {
    const { data, error } = await admin.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
    })
    if (error) throw error
    user = data.user
    console.log(`[seed-admin] Updated existing auth user: ${user.id} (${email})`)
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'WatBot Super Admin' },
    })
    if (error) throw error
    user = data.user
    console.log(`[seed-admin] Created new auth user: ${user.id} (${email})`)
  }

  // Ensure profile is active (not suspended)
  await admin
    .from('profiles')
    .update({ is_suspended: false, suspended_at: null, suspension_reason: null })
    .eq('user_id', user.id)

  // Grant super_admin role in platform_admins
  const { error: roleErr } = await admin.from('platform_admins').upsert(
    {
      user_id: user.id,
      role: 'super_admin',
      is_active: true,
      notes: 'Seeded platform super admin via scripts/seed-admin.mjs',
    },
    { onConflict: 'user_id' },
  )
  if (roleErr) {
    throw new Error(`Failed to upsert platform_admins row: ${roleErr.message}`)
  }

  // Verify credentials via anon client sign-in
  let loginVerified = false
  if (anonKey) {
    const anonClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: signInData, error: signInErr } =
      await anonClient.auth.signInWithPassword({ email, password })
    if (signInErr || !signInData?.session) {
      throw new Error(
        `Credential login verification failed: ${signInErr?.message ?? 'No session returned'}`,
      )
    }
    loginVerified = true
    await anonClient.auth.signOut().catch(() => undefined)
  }

  console.log(
    `[seed-admin] Super Admin ready: email=${email}, role=super_admin, login_verified=${loginVerified}`,
  )
}

main().catch((err) => {
  console.error('[seed-admin] Error:', err instanceof Error ? err.message : err)
  process.exit(1)
})
