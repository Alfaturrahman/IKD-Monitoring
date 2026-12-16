import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import pg from 'pg'

const { Pool } = pg
const required = ['DATABASE_URL', 'SESSION_SECRET', 'ADMIN_PASSWORD_HASH', 'NIK_ENCRYPTION_KEY']
for (const name of required) if (!process.env[name]) throw new Error(`${name} wajib dikonfigurasi.`)

const app = express()
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const nikKey = Buffer.from(process.env.NIK_ENCRYPTION_KEY, 'base64')
if (nikKey.length !== 32) throw new Error('NIK_ENCRYPTION_KEY wajib berukuran 32 byte.')

app.set('trust proxy', 1)
app.disable('x-powered-by')
app.use(express.json({ limit: '5mb' }))
app.use((_, response, next) => {
  response.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  })
  next()
})

await pool.query(`
  CREATE TABLE IF NOT EXISTS disability_people (
    id BIGSERIAL PRIMARY KEY,
    source_hash TEXT NOT NULL UNIQUE,
    nik_hash TEXT,
    nik_encrypted TEXT,
    nik_valid BOOLEAN NOT NULL DEFAULT FALSE,
    name TEXT NOT NULL,
    birth_place TEXT NOT NULL DEFAULT '',
    birth_date TEXT NOT NULL DEFAULT '',
    gender TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    disability TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`)
await pool.query('CREATE INDEX IF NOT EXISTS disability_people_name_idx ON disability_people (LOWER(name))')
await pool.query(`
  CREATE TABLE IF NOT EXISTS elderly_people (
    id BIGSERIAL PRIMARY KEY,
    source_hash TEXT NOT NULL UNIQUE,
    nik_hash TEXT NOT NULL UNIQUE,
    nik_encrypted TEXT NOT NULL,
    name TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    birth_date TEXT NOT NULL DEFAULT '',
    age INTEGER,
    gender TEXT NOT NULL DEFAULT '',
    phone_encrypted TEXT,
    health_notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`)
await pool.query('CREATE INDEX IF NOT EXISTS elderly_people_name_idx ON elderly_people (LOWER(name))')
await pool.query(`
  CREATE TABLE IF NOT EXISTS applicants (
    id BIGSERIAL PRIMARY KEY,
    nik_encrypted TEXT NOT NULL,
    name TEXT NOT NULL,
    village TEXT NOT NULL,
    service TEXT NOT NULL,
    service_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL DEFAULT 'Menunggu' CHECK (status IN ('Menunggu','Dalam Proses','Selesai')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`)
await pool.query(`
  CREATE TABLE IF NOT EXISTS home_visits (
    id BIGSERIAL PRIMARY KEY,
    nik_encrypted TEXT NOT NULL,
    name TEXT NOT NULL,
    age INTEGER NOT NULL,
    category TEXT NOT NULL,
    address TEXT NOT NULL,
    village TEXT NOT NULL,
    companion TEXT NOT NULL,
    phone_encrypted TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    schedule TEXT NOT NULL DEFAULT '',
    officer TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Menunggu Verifikasi' CHECK (status IN ('Menunggu Verifikasi','Dijadwalkan','Ditolak','Selesai')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`)

const hmac = (value) => crypto.createHmac('sha256', process.env.SESSION_SECRET).update(value).digest('base64url')
const safeEqual = (left, right) => {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
const cookies = (request) => Object.fromEntries((request.headers.cookie ?? '').split(';').filter(Boolean).map((part) => part.trim().split(/=(.*)/s).slice(0, 2).map(decodeURIComponent)))
const createSession = (username) => {
  const payload = Buffer.from(JSON.stringify({ username, expires: Date.now() + 8 * 60 * 60 * 1000 })).toString('base64url')
  return `${payload}.${hmac(payload)}`
}
const readSession = (request) => {
  const [payload, signature] = (cookies(request).ikd_session ?? '').split('.')
  if (!payload || !signature || !safeEqual(hmac(payload), signature)) return null
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString())
    return session.expires > Date.now() ? session : null
  } catch { return null }
}
const requireSession = (request, response, next) => readSession(request) ? next() : response.status(401).json({ error: 'Sesi tidak valid.' })
const verifyPassword = (password) => {
  const [salt, expected] = process.env.ADMIN_PASSWORD_HASH.split(':')
  if (!salt || !expected) return false
  const actual = crypto.scryptSync(password, salt, 64).toString('hex')
  return safeEqual(actual, expected)
}
const encryptNik = (nik) => {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', nikKey, iv)
  const encrypted = Buffer.concat([cipher.update(nik, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64')
}
const decryptNik = (value) => {
  const data = Buffer.from(value, 'base64')
  const decipher = crypto.createDecipheriv('aes-256-gcm', nikKey, data.subarray(0, 12))
  decipher.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
}
const nikHash = (nik) => crypto.createHmac('sha256', nikKey).update(nik).digest('hex')
const maskNik = (nik) => /^\d{16}$/.test(nik) ? `${nik.slice(0, 4)}••••••••${nik.slice(-4)}` : 'NIK perlu diperiksa'
const maskPhone = (phone) => phone ? `${phone.slice(0, 4)}••••${phone.slice(-3)}` : 'Tidak tersedia'
const clean = (value, max) => String(value ?? '').trim().slice(0, max)
const loginAttempts = new Map()
const eventClients = new Set()
const broadcast = (type) => {
  const message = `data: ${JSON.stringify({ type, at: Date.now() })}\n\n`
  for (const response of eventClients) response.write(message)
}

app.post('/api/auth/login', (request, response) => {
  const ip = request.ip
  const attempt = loginAttempts.get(ip) ?? { count: 0, reset: 0 }
  if (attempt.reset < Date.now()) Object.assign(attempt, { count: 0, reset: Date.now() + 15 * 60 * 1000 })
  if (attempt.count >= 10) return response.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi nanti.' })
  const username = clean(request.body?.username, 80)
  const password = String(request.body?.password ?? '')
  if (username !== (process.env.ADMIN_USERNAME ?? 'admin') || !verifyPassword(password)) {
    attempt.count++
    loginAttempts.set(ip, attempt)
    return response.status(401).json({ error: 'Username atau password tidak sesuai.' })
  }
  loginAttempts.delete(ip)
  response.cookie('ikd_session', createSession(username), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', maxAge: 8 * 60 * 60 * 1000, path: '/' })
  response.json({ authenticated: true })
})
app.get('/api/auth/me', (request, response) => response.json({ authenticated: Boolean(readSession(request)) }))
app.post('/api/auth/logout', (_, response) => { response.clearCookie('ikd_session', { path: '/' }); response.json({ authenticated: false }) })

app.get('/api/events', requireSession, (request, response) => {
  response.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' })
  response.flushHeaders()
  response.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`)
  eventClients.add(response)
  const heartbeat = setInterval(() => response.write(': active\n\n'), 25000)
  request.on('close', () => { clearInterval(heartbeat); eventClients.delete(response) })
})

app.get('/api/applicants', requireSession, async (_, response, next) => {
  try {
    const { rows } = await pool.query(`SELECT id, name, village, service, service_date AS date, status, nik_encrypted AS "nikEncrypted"
      FROM applicants ORDER BY created_at DESC`)
    response.json({ records: rows.map(({ nikEncrypted, ...row }) => ({ ...row, date: String(row.date).slice(0, 10), nikMasked: maskNik(decryptNik(nikEncrypted)) })) })
  } catch (error) { next(error) }
})

app.post('/api/applicants', requireSession, async (request, response, next) => {
  try {
    const nik = clean(request.body?.nik, 32)
    const name = clean(request.body?.name, 200)
    const village = clean(request.body?.village, 120)
    const service = clean(request.body?.service, 160)
    if (!/^\d{16}$/.test(nik) || !name || !village || !service) return response.status(400).json({ error: 'Data pemohon belum lengkap.' })
    const { rows } = await pool.query(`INSERT INTO applicants (nik_encrypted,name,village,service)
      VALUES ($1,$2,$3,$4) RETURNING id,name,village,service,service_date AS date,status`, [encryptNik(nik), name, village, service])
    broadcast('applicants')
    response.status(201).json({ record: { ...rows[0], date: String(rows[0].date).slice(0, 10), nikMasked: maskNik(nik) } })
  } catch (error) { next(error) }
})

app.patch('/api/applicants/:id', requireSession, async (request, response, next) => {
  try {
    const status = clean(request.body?.status, 30)
    if (!['Menunggu','Dalam Proses','Selesai'].includes(status)) return response.status(400).json({ error: 'Status pelayanan tidak valid.' })
    const result = await pool.query('UPDATE applicants SET status=$1,updated_at=NOW() WHERE id=$2', [status, request.params.id])
    if (!result.rowCount) return response.status(404).json({ error: 'Data pemohon tidak ditemukan.' })
    broadcast('applicants')
    response.json({ updated: true })
  } catch (error) { next(error) }
})

app.get('/api/visits', requireSession, async (_, response, next) => {
  try {
    const { rows } = await pool.query(`SELECT id,name,age,category,address,village,companion,note,schedule,officer,status,
      nik_encrypted AS "nikEncrypted",phone_encrypted AS "phoneEncrypted" FROM home_visits ORDER BY created_at DESC`)
    response.json({ records: rows.map(({ nikEncrypted, phoneEncrypted, ...row }) => ({ ...row, nikMasked: maskNik(decryptNik(nikEncrypted)), phoneMasked: maskPhone(decryptNik(phoneEncrypted)) })) })
  } catch (error) { next(error) }
})

app.post('/api/visits', requireSession, async (request, response, next) => {
  try {
    const nik = clean(request.body?.nik, 32)
    const phone = clean(request.body?.phone, 30).replace(/\D/g, '')
    const values = {
      name: clean(request.body?.name, 200), age: Number(request.body?.age), category: clean(request.body?.category, 100),
      address: clean(request.body?.address, 1000), village: clean(request.body?.village, 120), companion: clean(request.body?.companion, 200), note: clean(request.body?.note, 1000),
    }
    if (!/^\d{16}$/.test(nik) || phone.length < 10 || !values.name || !values.address || !values.village || !values.companion || !Number.isInteger(values.age) || values.age < 1 || values.age > 120) return response.status(400).json({ error: 'Data kunjungan belum lengkap.' })
    const { rows } = await pool.query(`INSERT INTO home_visits (nik_encrypted,name,age,category,address,village,companion,phone_encrypted,note)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,name,age,category,address,village,companion,note,schedule,officer,status`,
    [encryptNik(nik), values.name, values.age, values.category, values.address, values.village, values.companion, encryptNik(phone), values.note])
    broadcast('visits')
    response.status(201).json({ record: { ...rows[0], nikMasked: maskNik(nik), phoneMasked: maskPhone(phone) } })
  } catch (error) { next(error) }
})

app.patch('/api/visits/:id', requireSession, async (request, response, next) => {
  try {
    const status = clean(request.body?.status, 40)
    const schedule = clean(request.body?.schedule, 60)
    const officer = clean(request.body?.officer, 160)
    if (!['Menunggu Verifikasi','Dijadwalkan','Ditolak','Selesai'].includes(status)) return response.status(400).json({ error: 'Status kunjungan tidak valid.' })
    const result = await pool.query('UPDATE home_visits SET status=$1,schedule=$2,officer=$3,updated_at=NOW() WHERE id=$4', [status, schedule, officer, request.params.id])
    if (!result.rowCount) return response.status(404).json({ error: 'Data kunjungan tidak ditemukan.' })
    broadcast('visits')
    response.json({ updated: true })
  } catch (error) { next(error) }
})

app.get('/api/disabilities', requireSession, async (_, response, next) => {
  try {
    const { rows } = await pool.query(`SELECT id, name, birth_place AS "birthPlace", birth_date AS "birthDate", gender, address, disability,
      nik_valid AS "nikValid", nik_encrypted AS "nikEncrypted"
      FROM disability_people ORDER BY name`)
    const records = rows.map(({ nikEncrypted, nikValid, ...row }) => ({ ...row, nikMasked: nikValid ? maskNik(decryptNik(nikEncrypted)) : 'NIK perlu diperiksa' }))
    response.json({ records })
  } catch (error) { next(error) }
})

app.post('/api/disabilities/import', requireSession, async (request, response, next) => {
  const records = request.body?.records
  if (!Array.isArray(records) || !records.length || records.length > 5000) return response.status(400).json({ error: 'Jumlah data tidak valid.' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    let invalidNik = 0
    for (const item of records) {
      const name = clean(item.name, 200)
      if (!name) continue
      const nik = clean(item.nik, 32)
      const validNik = /^\d{16}$/.test(nik)
      if (!validNik) invalidNik++
      const values = {
        name,
        birthPlace: clean(item.birthPlace, 120),
        birthDate: clean(item.birthDate, 30),
        gender: clean(item.gender, 40),
        address: clean(item.address, 1000),
        disability: clean(item.disability, 250),
      }
      const sourceHash = nikHash(JSON.stringify({ nik, ...values }))
      await client.query(`INSERT INTO disability_people
        (source_hash, nik_hash, nik_encrypted, nik_valid, name, birth_place, birth_date, gender, address, disability)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT (source_hash) DO UPDATE SET name=EXCLUDED.name, birth_place=EXCLUDED.birth_place, birth_date=EXCLUDED.birth_date,
          gender=EXCLUDED.gender, address=EXCLUDED.address, disability=EXCLUDED.disability, updated_at=NOW()`,
      [sourceHash, validNik ? nikHash(nik) : null, validNik ? encryptNik(nik) : null, validNik, values.name, values.birthPlace, values.birthDate, values.gender, values.address, values.disability])
    }
    await client.query('COMMIT')
    broadcast('disabilities')
    response.json({ imported: records.length, invalidNik })
  } catch (error) { await client.query('ROLLBACK'); next(error) } finally { client.release() }
})

app.get('/api/elderly', requireSession, async (_, response, next) => {
  try {
    const { rows } = await pool.query(`SELECT id, name, address, birth_date AS "birthDate", age, gender,
      nik_encrypted AS "nikEncrypted", phone_encrypted AS "phoneEncrypted", health_notes AS "healthNotes"
      FROM elderly_people ORDER BY name`)
    const records = rows.map(({ nikEncrypted, phoneEncrypted, ...row }) => ({
      ...row,
      nikMasked: maskNik(decryptNik(nikEncrypted)),
      phoneMasked: phoneEncrypted ? maskPhone(decryptNik(phoneEncrypted)) : 'Tidak tersedia',
    }))
    response.json({ records })
  } catch (error) { next(error) }
})

app.post('/api/elderly/import', requireSession, async (request, response, next) => {
  const records = request.body?.records
  if (!Array.isArray(records) || !records.length || records.length > 5000) return response.status(400).json({ error: 'Jumlah data tidak valid.' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    let skipped = 0
    for (const item of records) {
      const name = clean(item.name, 200)
      const nik = clean(item.nik, 32)
      if (!name || !/^\d{16}$/.test(nik)) { skipped++; continue }
      const values = {
        name,
        address: clean(item.address, 1000),
        birthDate: clean(item.birthDate, 30),
        age: Number.isInteger(Number(item.age)) ? Math.min(150, Math.max(0, Number(item.age))) : null,
        gender: clean(item.gender, 40),
        phone: clean(item.phone, 30).replace(/\D/g, ''),
        healthNotes: clean(item.healthNotes, 1000),
      }
      const sourceHash = nikHash(JSON.stringify({ nik, ...values }))
      await client.query(`INSERT INTO elderly_people
        (source_hash, nik_hash, nik_encrypted, name, address, birth_date, age, gender, phone_encrypted, health_notes)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT (nik_hash) DO UPDATE SET source_hash=EXCLUDED.source_hash, nik_encrypted=EXCLUDED.nik_encrypted, name=EXCLUDED.name, address=EXCLUDED.address, birth_date=EXCLUDED.birth_date,
          age=EXCLUDED.age, gender=EXCLUDED.gender, phone_encrypted=EXCLUDED.phone_encrypted, health_notes=EXCLUDED.health_notes, updated_at=NOW()`,
      [sourceHash, nikHash(nik), encryptNik(nik), values.name, values.address, values.birthDate, values.age, values.gender, values.phone ? encryptNik(values.phone) : null, values.healthNotes])
    }
    await client.query('COMMIT')
    broadcast('elderly')
    response.json({ imported: records.length - skipped, skipped })
  } catch (error) { await client.query('ROLLBACK'); next(error) } finally { client.release() }
})

app.get('/api/health', async (_, response) => { await pool.query('SELECT 1'); response.json({ status: 'ok' }) })

const root = path.dirname(fileURLToPath(import.meta.url))
app.use(express.static(path.join(root, 'dist'), { index: false, maxAge: '1h' }))
app.get('*path', (_, response) => response.sendFile(path.join(root, 'dist', 'index.html')))
app.use((error, _, response, __) => { console.error(error); response.status(500).json({ error: 'Terjadi kesalahan pada server.' }) })

const port = Number(process.env.PORT || 3000)
app.listen(port, '0.0.0.0', () => console.log(`IKD server aktif pada port ${port}`))
