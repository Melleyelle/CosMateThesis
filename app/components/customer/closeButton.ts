// ปุ่มปิด (X) ของป๊อปอัปฝั่งลูกค้า · ปุ่มกลมขาวขอบ ink ลอยที่มุมขวาบนนอกกล่อง (แบบควิซ/กาชา)
// ต้องวางไว้นอกส่วนที่เลื่อนได้ (overflow) ของกล่อง ไม่งั้นส่วนที่ยื่นออกนอกกล่องจะถูกตัด
//   · CLOSE_SHEET  = มือถือเป็นแผ่นเลื่อนขึ้นจากล่าง → ปุ่มลอยเหนือแผ่น · จอใหญ่ทับมุมขวาบน
//   · CLOSE_CENTER = กล่องอยู่กลางจอทุกขนาด → ทับมุมขวาบน

const BASE =
  'lift focus-ring absolute z-10 flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-ink bg-surface text-ink disabled:cursor-not-allowed disabled:opacity-40'

export const CLOSE_SHEET = `${BASE} -top-14 right-3 sm:-right-4 sm:-top-4`
export const CLOSE_CENTER = `${BASE} -right-4 -top-4`
