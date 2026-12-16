// POST /api/orders/[id]/notify-shipped → ส่งอีเมลแจ้งลูกค้าว่าจัดส่งชุดแล้ว
// แอดมินเรียกหลัง admin_ship_order() / admin_ship_rider() (Step 53) สำเร็จ
import { NextResponse } from 'next/server';
import { adminOrError, mailCustomer } from '@/lib/mail/notifyRoute';
import { shippedEmail } from '@/lib/mail/shippedEmail';
import { formatThaiDateLong } from '@/utils/dateUtils';
import { shipCarrierName } from '@/utils/tracking';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type OrderRow = {
  id: string;
  user_id: string;
  order_number: string;
  status: string;
  ship_name: string | null;
  ship_carrier: string | null;
  ship_tracking_no: string | null;
  delivery_method: string | null;
  order_items: { end_date: string; product_variants: { products: { name: string } | null } | null }[] | null;
  order_purchases?: { name: string; qty: number }[] | null; // Step 44
};

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: orderId } = await params;
  const admin = await adminOrError();
  if (admin instanceof NextResponse) return admin;

  // ออเดอร์ต้องอยู่ในสถานะจัดส่งแล้ว และมีเลขพัสดุ
  const base = 'id, user_id, order_number, status, ship_name, ship_carrier, ship_tracking_no, delivery_method, order_items ( end_date, product_variants ( products ( name ) ) )';
  // รวมสินค้าซื้อขาด (Step 44) · ฐานข้อมูลที่ยังไม่รัน Step 44 ดึงแบบเดิม
  const first = await admin.from('orders').select(`${base}, order_purchases ( name, qty )`).eq('id', orderId).maybeSingle();
  const { data } = first.error && /order_purchases/.test(first.error.message)
    ? await admin.from('orders').select(base).eq('id', orderId).maybeSingle()
    : first;
  const order = data as unknown as OrderRow | null;
  if (!order) return NextResponse.json({ error: 'ORDER_NOT_FOUND' }, { status: 404 });
  const isRider = order.delivery_method === 'rider';
  if (order.status !== 'shipped' || (!isRider && !order.ship_tracking_no)) {
    return NextResponse.json({ error: 'ORDER_NOT_SHIPPED' }, { status: 409 });
  }

  // ไรเดอร์: แอป/ลิงก์ที่ร้านกรอก + ช่วงค่าส่งที่ลูกค้าจ่ายไรเดอร์ (Step 53)
  let rider: { app: string | null; ref: string | null; feeNote: string } | undefined;
  if (isRider) {
    const [{ data: info }, { data: fees }] = await Promise.all([
      admin.from('orders').select('rider_app, rider_ref').eq('id', orderId).maybeSingle(),
      admin.from('app_settings').select('key, value').in('key', ['rider_fee_estimate_min', 'rider_fee_estimate_max']),
    ]);
    const fee = (k: string) => Number(fees?.find((f) => f.key === k)?.value ?? 0);
    const min = fee('rider_fee_estimate_min');
    const max = Math.max(min, fee('rider_fee_estimate_max'));
    const row = info as { rider_app: string | null; rider_ref: string | null } | null;
    rider = {
      app: row?.rider_app ?? null,
      ref: row?.rider_ref ?? null,
      feeNote: `ชำระค่าส่งกับไรเดอร์ตอนรับของ ประมาณ ${min === max ? min : `${min}–${max}`} บาทตามระยะทาง (ไม่หักจากมัดจำ)`,
    };
  }

  const items = order.order_items ?? [];
  const returnBy = items.map((i) => i.end_date).sort().slice(-1)[0] ?? null;
  const mail = shippedEmail({
    customerName: order.ship_name ?? 'ลูกค้า',
    orderNumber: order.order_number,
    orderId: order.id,
    carrierName: shipCarrierName(order.ship_carrier),
    trackingNo: order.ship_tracking_no ?? '',
    productNames: [...new Set(items.map((i) => i.product_variants?.products?.name).filter((n): n is string => !!n))],
    returnBy: returnBy ? formatThaiDateLong(returnBy) : null,
    goods: (order.order_purchases ?? []).map((p) => `${p.name} × ${p.qty}`),
    rider,
  });
  return mailCustomer(admin, order.user_id, mail, 'notify-shipped');
}
