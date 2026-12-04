import ResetPasswordForm from './ResetPasswordForm'

// ลิงก์ในอีเมลตั้งรหัสผ่านใหม่: /reset-password?token_hash=... (สร้างที่ POST /api/auth/forgot-password)
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { token_hash } = await searchParams
  return <ResetPasswordForm tokenHash={typeof token_hash === 'string' ? token_hash : ''} />
}
