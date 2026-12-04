import ForgotPasswordForm from './ForgotPasswordForm'

// ?email= มาจากลิงก์ "ลืมรหัสผ่าน?" ในหน้าล็อกอิน (เติมอีเมลที่พิมพ์ค้างไว้ให้)
export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { email } = await searchParams
  return <ForgotPasswordForm initialEmail={typeof email === 'string' ? email : ''} />
}
