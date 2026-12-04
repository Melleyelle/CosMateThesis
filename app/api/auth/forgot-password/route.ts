// POST /api/auth/forgot-password { email } → ส่งลิงก์ตั้งรหัสผ่านใหม่ทางอีเมลของร้าน (SMTP)
// สร้าง token กู้คืนด้วย service role (generateLink) แล้วส่งเมลเอง แทนอีเมลของ Supabase
// → ไม่ติดโควตาเมลของ Supabase · เมลเป็นภาษาไทยหน้าตาเดียวกับเมลอื่นของร้าน · ลิงก์เปิดจากเบราว์เซอร์ไหนก็ได้
// ตอบ { ok: true } เหมือนกันเสมอไม่ว่าจะมีบัญชีหรือไม่ กันคนนอกใช้เดาว่าอีเมลไหนสมัครไว้
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendMail } from '@/lib/mail/mailer';
import { resetPasswordEmail } from '@/lib/mail/resetPasswordEmail';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COOLDOWN_MS = 60_000;
// กันกดส่งรัว ๆ ต่ออีเมล — อยู่ในหน่วยความจำของ instance เดียว (บน serverless รีเซ็ตได้) จึงเป็นแค่ด่านแรก
const lastSent = new Map<string, number>();

// โดเมนของลิงก์ในเมลมาจาก SITE_URL เท่านั้นตอน production
// ห้ามใช้ Host ของ request เพราะคนส่ง request ปลอม Host ให้ลิงก์ (พร้อม token) ชี้ไปเว็บอื่นได้
function siteUrlOf(req: Request): string | null {
  const fromEnv = (process.env.SITE_URL ?? '').replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  return process.env.NODE_ENV === 'production' ? null : new URL(req.url).origin;
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'INVALID_EMAIL' }, { status: 400 });
  }

  const now = Date.now();
  if (now - (lastSent.get(email) ?? 0) < COOLDOWN_MS) {
    return NextResponse.json({ error: 'TOO_SOON' }, { status: 429 });
  }
  lastSent.set(email, now);

  const siteUrl = siteUrlOf(req);
  if (!siteUrl) {
    console.error('forgot-password: missing SITE_URL');
    return NextResponse.json({ error: 'NOT_CONFIGURED' }, { status: 500 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email });
  // ไม่มีบัญชีนี้ (หรือสร้างลิงก์ไม่ได้) → ตอบเหมือนส่งสำเร็จ
  if (error || !data.properties?.hashed_token) return NextResponse.json({ ok: true });

  const resetUrl = `${siteUrl}/reset-password?token_hash=${encodeURIComponent(data.properties.hashed_token)}`;
  try {
    await sendMail({ to: email, ...resetPasswordEmail({ email, resetUrl }) });
  } catch (e) {
    console.error('forgot-password: send failed', e);
    lastSent.delete(email); // ส่งไม่ออก → ให้ลองใหม่ได้ทันที
    return NextResponse.json({ error: 'SEND_FAILED' }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
