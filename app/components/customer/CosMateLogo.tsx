import Image from 'next/image'

// โลโก้หลักจาก public/images/logo-v4.png ใช้ร่วมกันทั้งฝั่งลูกค้าและหลังร้าน
export default function CosMateLogo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' | 'responsive' }) {
  // responsive: มือถือเล็กลงให้ปุ่มบน navbar พอดีจอ 360–390px
  const height = size === 'lg' ? 'h-10' : size === 'sm' ? 'h-7' : size === 'responsive' ? 'h-7 sm:h-8' : 'h-8'
  return <Image src="/images/logo-v4.png" alt="CosMate" width={1144} height={274} priority className={`${height} w-auto`} />
}
