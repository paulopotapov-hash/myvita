// External staging acceptance check using only synthetic seed identities (backend/scripts/seed_staging.py).
//
// Follows the production auth contract (docs/security/account-lifecycle.md), MFA stays mandatory:
// - login answers 200 + session (no second factor enrolled) or 202 + a path-scoped challenge
//   cookie and NO session (second factor enrolled); the session then comes from /auth/mfa/verify;
// - staff and clinic admins must have MFA; until they enrol, every endpoint except /auth/me,
//   logout, change-password and enrolment answers 403 + X-Account-Action-Required.
//
// Seeded staff start with password_change, then mfa_setup; seeded admins with mfa_setup.
// Those accounts can only pass after a one-time preparation of the SYNTHETIC identities:
//
//   STAGING_ACCEPTANCE_PREPARE=yes  change forced passwords to random values and enrol TOTP
//                                   through the real API (the account gates are checked first)
//   STAGING_MFA_STATE_FILE=<path>   0600 JSON file, outside Git, holding the synthetic accounts'
//                                   current passwords and TOTP seeds. Keep it in the staging
//                                   secret store; never commit it. Needed for every later run.
//
// Without preparation an account with a pending action is reported as BLOCKED (exit 3), never as
// PASS. Values from the state file are never printed. Recovery codes are discarded.
//
// BASE_URL=https://staging.example SEED_PASSWORD=... STAGING_MFA_STATE_FILE=... \
//   [STAGING_ACCEPTANCE_PREPARE=yes] [HTTP_BASE_URL=http://staging.example] node scripts/staging_acceptance.mjs
//
// Exit codes: 0 all checks passed, 1 a check failed, 2 configuration error, 3 blocked.
import { createHmac, randomBytes } from 'node:crypto'
import { chmodSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'

const base = (process.env.BASE_URL ?? '').replace(/\/$/, '')
const seedPassword = process.env.SEED_PASSWORD
const domain = process.env.EMAIL_DOMAIN ?? 'staging.example'
const stateFile = process.env.STAGING_MFA_STATE_FILE ?? ''
const prepare = process.env.STAGING_ACCEPTANCE_PREPARE === 'yes'
const httpBase = (process.env.HTTP_BASE_URL ?? (base.startsWith('https://') ? base.replace(/^https:\/\/([^/:]+)(:\d+)?/, 'http://$1') : '')).replace(/\/$/, '')
if (!base || !seedPassword) {
  console.error('BASE_URL and SEED_PASSWORD are required')
  process.exit(2)
}
if (prepare && !stateFile) {
  console.error('STAGING_ACCEPTANCE_PREPARE=yes needs STAGING_MFA_STATE_FILE to keep the synthetic credentials')
  process.exit(2)
}

class Blocked extends Error {}

// ---------------------------------------------------------------------------
// Synthetic credential state (0600, never printed)
// ---------------------------------------------------------------------------
let state = { version: 1, accounts: {} }
if (stateFile && existsSync(stateFile)) {
  if ((statSync(stateFile).mode & 0o077) !== 0) {
    console.error('STAGING_MFA_STATE_FILE must not be readable by group/others (chmod 600)')
    process.exit(2)
  }
  state = JSON.parse(readFileSync(stateFile, 'utf8'))
  state.accounts ??= {}
}
const saveState = () => {
  const temporary = `${stateFile}.tmp`
  writeFileSync(temporary, JSON.stringify(state, null, 2), { mode: 0o600 })
  chmodSync(temporary, 0o600)
  renameSync(temporary, stateFile)
}
const account = (email) => (state.accounts[email] ??= {})
const passwordFor = (email) => state.accounts[email]?.password ?? seedPassword

// ---------------------------------------------------------------------------
// TOTP (RFC 6238, SHA-1, 6 digits, 30 s). A step is accepted once per user.
// ---------------------------------------------------------------------------
const base32 = (secret) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const char of secret.replace(/=+$/, '').toUpperCase()) {
    const value = alphabet.indexOf(char)
    if (value < 0) throw new Error('TOTP secret is not base32')
    bits += value.toString(2).padStart(5, '0')
  }
  const bytes = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}
const totp = (secret, step) => {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', base32(secret)).update(counter).digest()
  const offset = mac[mac.length - 1] & 15
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const freshStep = async (email) => {
  const last = state.accounts[email]?.last_step ?? -1
  let step = Math.floor(Date.now() / 30_000)
  if (step <= last) {
    await sleep((last + 1) * 30_000 - Date.now() + 250)
    step = Math.floor(Date.now() / 30_000)
  }
  return step
}

// ---------------------------------------------------------------------------
// HTTP session with a cookie jar; login and MFA verification are paced to stay
// inside LOGIN_RATE_LIMIT (10/minute per client) and retried once after a 429.
// ---------------------------------------------------------------------------
const paced = { '/api/v1/auth/login': [], '/api/v1/auth/mfa/verify': [] }
const pace = async (path) => {
  const window = paced[path]
  if (!window) return
  while (window.length && Date.now() - window[0] > 60_000) window.shift()
  if (window.length >= 8) {
    await sleep(60_000 - (Date.now() - window[0]) + 500)
    window.shift()
  }
  window.push(Date.now())
}

const results = []
const runId = Date.now().toString(36)
const slot = new Date(Date.UTC(2041, 0, 1) + (Date.now() % 86_400_000) * 60_000).toISOString()
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> ${detail}`}`)
  return ok
}

class Session {
  jar = new Map()
  async request(method, path, body, { csrf = true, headers = {} } = {}) {
    for (let attempt = 0; ; attempt += 1) {
      await pace(path)
      const sent = { cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '), ...headers }
      if (body !== undefined) sent['content-type'] = 'application/json'
      if (csrf && method !== 'GET' && this.jar.has('myvita_csrf')) sent['x-csrf-token'] = this.jar.get('myvita_csrf')
      const response = await fetch(base + path, { method, headers: sent, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' })
      if (response.status === 429 && path in paced && attempt === 0) {
        const wait = Number(response.headers.get('retry-after')) || 61
        await response.text()
        await sleep(wait * 1000)
        continue
      }
      this.lastSetCookie = response.headers.getSetCookie()
      for (const line of this.lastSetCookie) {
        const [pair] = line.split(';')
        const index = pair.indexOf('=')
        const [name, value] = [pair.slice(0, index), pair.slice(index + 1)]
        if (/max-age=0/i.test(line) || value === '') this.jar.delete(name)
        else this.jar.set(name, value)
      }
      const text = await response.text()
      let json = null
      try { json = JSON.parse(text) } catch { /* non-JSON body */ }
      return { status: response.status, json, text, headers: response.headers }
    }
  }
}

let challengeChecked = false
const verifyMfa = async (session, email) => {
  const secret = state.accounts[email]?.totp_secret
  if (!secret) throw new Blocked(`${email} has MFA enrolled but STAGING_MFA_STATE_FILE holds no TOTP seed for it`)
  const step = await freshStep(email)
  const verified = await session.request('POST', '/api/v1/auth/mfa/verify', { code: totp(secret, step) }, { csrf: false })
  if (verified.status === 200) {
    account(email).last_step = step
    if (stateFile) saveState()
  }
  return verified
}

// Gate check: with a pending action, clinical endpoints must refuse with the action header.
const checkGate = async (session, label, action) => {
  const gated = await session.request('GET', '/api/v1/appointments')
  check(`${label}: account gate enforced (${action})`, gated.status === 403 && gated.headers.get('x-account-action-required') === action,
    `${gated.status} ${gated.headers.get('x-account-action-required')}`)
}

const resolvePending = async (session, email, label) => {
  for (let guard = 0; guard < 3; guard += 1) {
    const me = (await session.request('GET', '/api/v1/auth/me')).json
    const action = me?.pending_action ?? null
    if (!action) return me
    await checkGate(session, label, action)
    if (!prepare) throw new Blocked(`${label} has pending action ${action}; prepare the synthetic accounts with STAGING_ACCEPTANCE_PREPARE=yes`)
    if (action === 'password_change') {
      const next = randomBytes(24).toString('base64url')
      const changed = await session.request('POST', '/api/v1/auth/change-password', { current_password: passwordFor(email), new_password: next })
      if (!check(`${label}: forced password change`, changed.status === 204, `${changed.status} ${changed.text.slice(0, 120)}`)) return me
      account(email).password = next
      saveState()
    } else if (action === 'mfa_setup') {
      const setup = await session.request('POST', '/api/v1/auth/mfa/setup', {})
      if (!check(`${label}: MFA setup started`, setup.status === 200 && typeof setup.json?.secret === 'string', String(setup.status))) return me
      const step = await freshStep(email)
      const enabled = await session.request('POST', '/api/v1/auth/mfa/enable', { code: totp(setup.json.secret, step) })
      const codes = enabled.json?.recovery_codes
      if (!check(`${label}: TOTP enrolled, recovery codes issued once`, enabled.status === 200 && Array.isArray(codes) && codes.length > 0, String(enabled.status))) return me
      Object.assign(account(email), { totp_secret: setup.json.secret, last_step: step })
      saveState()
    } else {
      check(`${label}: unexpected pending action after a fresh login`, false, action)
      return me
    }
  }
  return (await session.request('GET', '/api/v1/auth/me')).json
}

const who = async (name) => {
  const email = `${name}@${domain}`
  const session = new Session()
  const response = await session.request('POST', '/api/v1/auth/login', { email, password: passwordFor(email) }, { csrf: false })
  session.loginCookies = session.lastSetCookie
  if (response.status === 202) {
    const cookies = session.lastSetCookie
    if (!challengeChecked) {
      challengeChecked = true
      const challenge = cookies.find((line) => line.startsWith('myvita_mfa_challenge='))
      check('MFA challenge (202) issues no session cookie', !cookies.some((line) => line.startsWith('myvita_session=')))
      check('MFA challenge cookie is HttpOnly, SameSite=Strict, scoped to /api/v1/auth/mfa',
        /;\s*httponly/i.test(challenge ?? '') && /;\s*samesite=strict/i.test(challenge ?? '') && /;\s*path=\/api\/v1\/auth\/mfa/i.test(challenge ?? '')
        && (!base.startsWith('https://') || /;\s*secure/i.test(challenge ?? '')))
    }
    const verified = await verifyMfa(session, email)
    check(`login ${name} (password + TOTP)`, verified.status === 200, `${verified.status} ${verified.text.slice(0, 80)}`)
    session.loginCookies = session.lastSetCookie
  } else {
    check(`login ${name}`, response.status === 200, `${response.status} ${response.text.slice(0, 80)}`)
  }
  session.me = await resolvePending(session, email, name)
  if (session.me && session.me.role !== 'patient') {
    check(`${name}: MFA mandatory and enrolled`, session.me.mfa_required === true && session.me.mfa_enabled === true && !session.me.pending_action,
      `required=${session.me.mfa_required} enabled=${session.me.mfa_enabled} pending=${session.me.pending_action}`)
  }
  return session
}

try {
  const home = await fetch(base + '/')
  check('frontend served over the target origin', home.status === 200 && (home.headers.get('content-type') ?? '').includes('text/html'))
  const refresh = await fetch(base + '/app/consultas')
  check('SPA deep link refresh', refresh.status === 200 && (refresh.headers.get('content-type') ?? '').includes('text/html'))
  check('API schema not exposed', !((await fetch(base + '/openapi.json')).headers.get('content-type') ?? '').includes('json'))
  check('/health', (await fetch(base + '/health')).status === 200)
  check('/ready', (await fetch(base + '/ready')).status === 200)
  if (base.startsWith('https://')) {
    const plain = await fetch(httpBase + '/', { redirect: 'manual' })
    check('HTTP redirects to HTTPS', [301, 302, 307, 308].includes(plain.status) && (plain.headers.get('location') ?? '').startsWith('https://'), String(plain.status))
  }

  const adminA = await who('admin-a')
  const doctorA = await who('doctor-a')
  const nurseA = await who('nurse-a')
  const patientA = await who('patient-a')
  const adminB = await who('admin-b')
  const doctorB = await who('doctor-b')
  const patientB = await who('patient-b')

  const cookieLines = patientA.loginCookies
  const sessionCookie = cookieLines.find((line) => line.startsWith('myvita_session='))
  if (base.startsWith('https://')) check('session cookie is Secure + HttpOnly', /;\s*secure/i.test(sessionCookie ?? '') && /;\s*httponly/i.test(sessionCookie ?? ''))
  else check('session cookie is HttpOnly', /;\s*httponly/i.test(sessionCookie ?? ''))
  check('CSRF cookie issued and not HttpOnly', cookieLines.some((l) => l.startsWith('myvita_csrf=') && !/httponly/i.test(l)))

  check('identity roles', adminA.me.role === 'clinic_admin' && doctorA.me.role === 'staff' && patientA.me.role === 'patient')
  check('tenant ids differ', adminA.me.clinic_id !== adminB.me.clinic_id)

  const staff = await doctorA.request('GET', '/api/v1/staff')
  const findStaff = (prefix) => (Array.isArray(staff.json) ? staff.json.find((s) => s.full_name.startsWith(prefix)) : undefined)
  const doctorStaff = findStaff('Doctor A')
  const nurseStaff = findStaff('Nurse A')
  if (!check('doctor lists clinic staff', staff.status === 200 && doctorStaff !== undefined && nurseStaff !== undefined, `${staff.status} ${staff.text.slice(0, 120)}`)) {
    throw new Error('cannot continue the clinical checks without the clinician staff ids')
  }

  // Clinical access needs an active care assignment, made by the clinic admin (idempotent: 409 if it exists).
  // doctor-b is deliberately never assigned, so the same-clinic refusal stays testable on every run.
  const unassigned = await doctorB.request('GET', `/api/v1/patients/${patientB.me.patient_id}/medical-records`)
  check('doctor without care assignment refused (same clinic)', unassigned.status === 403 && !unassigned.headers.get('x-account-action-required'), String(unassigned.status))
  for (const [label, member] of [['doctor', doctorStaff], ['nurse', nurseStaff]]) {
    const assigned = await adminA.request('POST', `/api/v1/patients/${patientA.me.patient_id}/care-team`, { staff_id: member.id })
    check(`admin assigns ${label} to the patient care team`, [201, 409].includes(assigned.status), `${assigned.status} ${assigned.text.slice(0, 120)}`)
  }
  const appointment = await doctorA.request('POST', '/api/v1/appointments', {
    patient_id: patientA.me.patient_id, staff_id: doctorStaff.id, scheduled_at: slot, reason: 'staging check',
  })
  check('doctor creates appointment', appointment.status === 201, appointment.text.slice(0, 120))
  const noCsrf = await doctorA.request('POST', '/api/v1/appointments', {}, { csrf: false })
  check('missing CSRF token rejected', noCsrf.status === 403, String(noCsrf.status))
  const record = await doctorA.request('POST', `/api/v1/patients/${patientA.me.patient_id}/medical-records`, { title: 'Synthetic', content: 'synthetic staging content' })
  check('doctor creates medical record', record.status === 201, record.text.slice(0, 120))
  const medication = await nurseA.request('POST', `/api/v1/patients/${patientA.me.patient_id}/medications`, { name: 'Synthetol', dosage: '5 mg', start_date: '2041-02-01' })
  check('nurse creates medication', medication.status === 201, medication.text.slice(0, 120))
  const consent = await patientA.request('POST', `/api/v1/patients/${patientA.me.patient_id}/consents`, { consent_type: 'treatment', purpose: `staging check ${runId}` })
  check('patient grants consent', consent.status === 201, consent.text.slice(0, 120))
  const myAppointments = (await patientA.request('GET', '/api/v1/appointments')).json
  check('patient sees own appointment', Array.isArray(myAppointments) && myAppointments.some((a) => a.id === appointment.json?.id))
  const notifications = (await patientA.request('GET', '/api/v1/notifications')).json
  check('patient has notifications', Array.isArray(notifications) && notifications.length > 0)
  if (Array.isArray(notifications) && notifications.length) check('patient marks notification read', (await patientA.request('POST', `/api/v1/notifications/${notifications[0].id}/read`)).status === 200)

  check('patient cannot list patients', (await patientA.request('GET', '/api/v1/patients')).status === 403)
  const nurseCreatesStaff = await nurseA.request('POST', '/api/v1/staff', {})
  check('nurse cannot create staff (authorization, not account gate)', nurseCreatesStaff.status === 403 && !nurseCreatesStaff.headers.get('x-account-action-required'), String(nurseCreatesStaff.status))
  check('A cannot read B patient', (await doctorA.request('GET', `/api/v1/patients/${patientB.me.patient_id}`)).status === 404)
  check('A cannot read B record list', (await doctorA.request('GET', `/api/v1/patients/${patientB.me.patient_id}/medical-records`)).status === 404)
  check('B cannot read A record', (await doctorB.request('GET', `/api/v1/medical-records/${record.json?.id}`)).status === 404)
  check('B cannot read A appointment', (await adminB.request('GET', `/api/v1/appointments/${appointment.json?.id}`)).status === 404)
  check('patient A cannot read patient B', (await patientA.request('GET', `/api/v1/patients/${patientB.me.patient_id}`)).status === 404)

  // Logout bumps token_epoch, so every earlier session of this user must die too.
  const staleCookies = new Map(patientA.jar)
  check('logout succeeds', (await patientA.request('POST', '/api/v1/auth/logout')).status === 204)
  const replay = new Session()
  replay.jar = staleCookies
  check('old session rejected after logout', (await replay.request('GET', '/api/v1/auth/me')).status === 401)

  const doctorEmail = `doctor-a@${domain}`
  const bad = await new Session().request('POST', '/api/v1/auth/login', { email: doctorEmail, password: `${passwordFor(doctorEmail)}x` }, { csrf: false })
  check('wrong password rejected without detail', bad.status === 401 && !/traceback|sql/i.test(bad.text), String(bad.status))
} catch (error) {
  if (error instanceof Blocked) {
    console.log(`BLOCKED  ${error.message}`)
    console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed before the block`)
    process.exit(3)
  }
  check('acceptance run completed', false, error.message)
}

const failed = results.filter((ok) => !ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
