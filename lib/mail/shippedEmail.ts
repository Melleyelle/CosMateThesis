// เทมเพลตอีเมล "จัดส่งชุดแล้ว"
import { BRAND, MUTED, emailLayout, escapeHtml, orderUrlOf, row } from './layout';

export type ShippedEmailData = {
  customerName: string;
  orderNumber: string;
  orderId: string;
  carrierName: string;
  trackingNo: string;
  productNames: string[];
  returnBy: string | null; // วันที่ต้องส่งคืน (จัดรูปแบบแล้ว)
  goods?: string[]; // สินค้าซื้อขาด (Step 44) เช่น "เน็ตคลุมผม × 2" · ไม่ต้องคืน
  // ส่งด่วนไรเดอร์ (Step 53): ไม่มีเลขพัสดุ · ลูกค้าจ่ายค่าส่งกับไรเดอร์
  rider?: { app: string | null; ref: string | null; feeNote: string };
};

export function shippedEmail(d: ShippedEmailData) {
  const orderUrl = orderUrlOf(d.orderId);
  const goods = d.goods ?? [];
  // ซื้ออย่างเดียว: ไม่มีชุด ไม่มีวันคืน
  const goodsOnly = d.productNames.length === 0 && goods.length > 0;
  const subject = d.rider
    ? `CosMate: ไรเดอร์กำลังนำ${goodsOnly ? 'สินค้า' : 'ชุด'}ออเดอร์ ${d.orderNumber} ไปส่ง`
    : `CosMate: จัดส่ง${goodsOnly ? 'สินค้า' : 'ชุด'}ออเดอร์ ${d.orderNumber} แล้ว`;
  const riderUrl = d.rider?.ref && /^https?:\/\/\S+$/i.test(d.rider.ref.trim()) ? d.rider.ref.trim() : null;

  const items = d.productNames.map((n) => `<li style="margin:0 0 4px">${escapeHtml(n)}</li>`).join('');
  const goodsItems = goods.map((n) => `<li style="margin:0 0 4px">${escapeHtml(n)}</li>`).join('');
  const html = emailLayout({
    heading: goodsOnly ? 'สินค้าของคุณออกเดินทางแล้ว' : 'ชุดของคุณออกเดินทางแล้ว',
    intro: goodsOnly
      ? `สวัสดีคุณ ${escapeHtml(d.customerName)} ร้านจัดส่งสินค้าในออเดอร์ของคุณแล้ว
        ถ้าสินค้าชำรุดหรือส่งผิด แจ้งร้านพร้อมรูปภายใน 7 วันหลังได้รับ`
      : `สวัสดีคุณ ${escapeHtml(d.customerName)} ร้านจัดส่งชุดในออเดอร์ของคุณแล้ว
        เมื่อได้รับ <b>ลองใส่ทันที</b> ถ้าไซส์ไม่ได้หรือชุดมีปัญหา แจ้งร้านภายในวันนั้น`,
    rows: d.rider
      ? [
          row('เลขออเดอร์', escapeHtml(d.orderNumber)),
          row('จัดส่งโดย', escapeHtml(`ไรเดอร์${d.rider.app ? ` (${d.rider.app})` : ''}`)),
          riderUrl
            ? row('ติดตามไรเดอร์', `<a href="${escapeHtml(riderUrl)}" style="color:${BRAND}">เปิดลิงก์ติดตาม</a>`)
            : d.rider.ref
              ? row('เลขอ้างอิง', escapeHtml(d.rider.ref))
              : '',
          row('ค่าส่ง', escapeHtml(d.rider.feeNote)),
          d.returnBy ? row('ส่งชุดคืนภายใน', escapeHtml(d.returnBy)) : '',
        ]
      : [
          row('เลขออเดอร์', escapeHtml(d.orderNumber)),
          row('ขนส่ง', escapeHtml(d.carrierName)),
          row('เลขพัสดุ', `<span style="color:${BRAND};font-size:17px">${escapeHtml(d.trackingNo)}</span>`),
          d.returnBy ? row('ส่งชุดคืนภายใน', escapeHtml(d.returnBy)) : '',
        ],
    after:
      (items
        ? `<p style="margin:16px 0 6px;font-size:14px;color:${MUTED}">ชุดในออเดอร์นี้</p><ul style="margin:0;padding-left:20px;font-size:15px">${items}</ul>`
        : '') +
      (goodsItems
        ? `<p style="margin:16px 0 6px;font-size:14px;color:${MUTED}">สินค้าซื้อขาด (ไม่ต้องส่งคืน)</p><ul style="margin:0;padding-left:20px;font-size:15px">${goodsItems}</ul>`
        : ''),
    orderUrl,
    buttonLabel: d.rider ? 'ดูออเดอร์' : 'ดูออเดอร์และติดตามพัสดุ',
  });

  const text = [
    `สวัสดีคุณ ${d.customerName}`,
    `ร้านจัดส่ง${goodsOnly ? 'สินค้า' : 'ชุด'}ออเดอร์ ${d.orderNumber} แล้ว`,
    ...(d.rider
      ? [
          `จัดส่งโดยไรเดอร์${d.rider.app ? ` (${d.rider.app})` : ''}`,
          d.rider.ref ? `ติดตาม: ${d.rider.ref}` : '',
          d.rider.feeNote,
        ]
      : [`ขนส่ง: ${d.carrierName}`, `เลขพัสดุ: ${d.trackingNo}`]),
    d.returnBy ? `ส่งชุดคืนภายใน: ${d.returnBy}` : '',
    d.productNames.length ? `ชุด: ${d.productNames.join(', ')}` : '',
    goods.length ? `สินค้า (ไม่ต้องส่งคืน): ${goods.join(', ')}` : '',
    orderUrl ? `ดูออเดอร์: ${orderUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}
