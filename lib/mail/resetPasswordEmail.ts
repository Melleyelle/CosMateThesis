// เทมเพลตอีเมล "ตั้งรหัสผ่านใหม่" — ส่งจาก POST /api/auth/forgot-password
import { emailLayout, escapeHtml, MUTED, row } from './layout';

export function resetPasswordEmail(d: { email: string; resetUrl: string }) {
  const subject = 'CosMate: ลิงก์ตั้งรหัสผ่านใหม่';

  const html = emailLayout({
    heading: 'ตั้งรหัสผ่านใหม่',
    intro: 'มีคำขอตั้งรหัสผ่านใหม่สำหรับบัญชี CosMate ของคุณ กดปุ่มด้านล่างเพื่อตั้งรหัสผ่านใหม่',
    rows: [row('บัญชี', escapeHtml(d.email))],
    after: `<p style="margin:12px 0 0;font-size:14px;line-height:1.6;color:${MUTED}">
      ลิงก์ใช้ได้ครั้งเดียวและหมดอายุภายใน 1 ชั่วโมง
      หากคุณไม่ได้ขอตั้งรหัสผ่านใหม่ ไม่ต้องทำอะไร รหัสผ่านเดิมยังใช้ได้ตามปกติ
    </p>`,
    orderUrl: d.resetUrl,
    buttonLabel: 'ตั้งรหัสผ่านใหม่',
  });

  const text = [
    'มีคำขอตั้งรหัสผ่านใหม่สำหรับบัญชี CosMate ของคุณ',
    `ตั้งรหัสผ่านใหม่: ${d.resetUrl}`,
    'ลิงก์ใช้ได้ครั้งเดียวและหมดอายุภายใน 1 ชั่วโมง',
    'หากคุณไม่ได้ขอตั้งรหัสผ่านใหม่ ไม่ต้องทำอะไร รหัสผ่านเดิมยังใช้ได้ตามปกติ',
  ].join('\n');

  return { subject, html, text };
}
