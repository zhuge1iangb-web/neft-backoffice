import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

// Vercel Cron เรียก endpoint นี้วันละครั้ง (ดู vercel.json) กัน Supabase free tier
// auto-pause หลังไม่มี activity ~7 วัน
//
// ต้อง bypass Next.js Data Cache: supabase-js ใช้ global fetch ที่ Next patch ไว้
// ถ้าไม่ใส่ no-store, SELECT ถูก cache แล้ว cron ได้ ok:true ทุกวันโดยไม่แตะ DB จริง
// (สาเหตุที่ DB ถูก pause ซ้ำในปี 2026 ทั้งที่มี cron) — และเขียน heartbeat ด้วย
// upsert เพื่อให้มี activity จริงแน่นอน + ตรวจย้อนหลังได้ว่า cron รันล่าสุดเมื่อไร:
//   select updated_at from app_data where key = 'keepalive'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const noStoreFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, cache: 'no-store' })

async function sendAlert(reason: string) {
  const host = process.env.SMTP_HOST
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS
  const to = process.env.ALERT_EMAIL || process.env.SMTP_FROM || user
  if (!host || !user || !pass || !to) return 'smtp not configured'
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
    const nodemailer = require('nodemailer')
    const port = parseInt(process.env.SMTP_PORT || '587')
    const transporter = nodemailer.createTransport({
      host, port, secure: port === 465, auth: { user, pass },
    })
    await transporter.sendMail({
      from: process.env.SMTP_FROM || user,
      to,
      subject: '[NEFT Backoffice] ฐานข้อมูลเชื่อมต่อไม่ได้ — ต้องตรวจสอบด่วน',
      text:
        `Keep-alive ตรวจพบว่าเชื่อมต่อ Supabase ไม่ได้\n\nสาเหตุ: ${reason}\n\n` +
        `ถ้า project ถูก pause ให้เข้า https://supabase.com/dashboard แล้วกด Restore project\n` +
        `ระหว่างนี้ผู้ใช้จะเซฟ/อ่านข้อมูลในระบบไม่ได้`,
    })
    return 'sent'
  } catch (e) {
    return `send failed: ${(e as Error).message}`
  }
}

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) {
    return NextResponse.json({ ok: false, reason: 'supabase env not configured' }, { status: 500 })
  }
  const supabase = createClient(url, key, {
    global: { fetch: noStoreFetch },
    auth: { persistSession: false },
  })
  const now = new Date().toISOString()
  try {
    const { error } = await supabase
      .from('app_data')
      .upsert({ key: 'keepalive', value: { lastPing: now }, updated_at: now })
    if (error) throw new Error(error.message)
  } catch (e) {
    const reason = (e as Error).message
    const alert = await sendAlert(reason)
    return NextResponse.json({ ok: false, error: reason, alert }, { status: 500 })
  }
  return NextResponse.json({ ok: true, ts: now })
}
