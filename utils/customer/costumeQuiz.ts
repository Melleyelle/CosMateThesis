import type { CatalogCostume } from '@/utils/customer/fetchCatalog'
import type { Measurements } from '@/utils/customer/account'
import { fitSizesOf, hasBodyMeasurements } from '@/utils/customer/sizeFit'

// ควิซช่วยเลือกชุด (ป๊อปอัปหน้าหลัก) — 6 ข้อ แล้วแนะนำ 1 ชุด
//
// แต่ละตัวเลือกให้ "น้ำหนัก" กับข้อมูลที่ชุดมีอยู่แล้ว (ที่มา หมวด ธีม สี เพศ ราคา)
// ชุดไหนตรงหลายข้อได้คะแนนมาก · ไม่มีข้อไหนตัดชุดทิ้งเด็ดขาด ยกเว้นชุดที่ไม่มีตัวพร้อมเช่า และหมวดพร็อพ/รองเท้า
// เหตุผลที่แสดงในหน้าผลลัพธ์มาจากข้อที่ตรงจริงเท่านั้น

type Weights = {
  franchises?: string[]
  categories?: string[]
  themes?: string[]
  colors?: string[]
  gender?: 'male' | 'female'
  maxPrice?: number
}

export type QuizOption = {
  id: string
  label: string
  hint?: string
  weights: Weights
  /** สีตัวอย่างบนปุ่ม (ข้อโทนสี) */
  swatches?: string[]
  /** ข้อความเหตุผลเมื่อชุดตรงกับตัวเลือกนี้ */
  reason?: string
}

export type QuizQuestion = { id: string; title: string; note?: string; options: QuizOption[] }

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'source',
    title: 'ช่วงนี้กำลังติดอะไรอยู่?',
    options: [
      { id: 'anime', label: 'อนิเมะ / มังงะ', weights: { franchises: ['anime', 'manga'], themes: ['anime'] }, reason: 'เป็นตัวละครจากอนิเมะ/มังงะ' },
      { id: 'game', label: 'เกม', weights: { franchises: ['game'], themes: ['game'] }, reason: 'เป็นตัวละครจากเกม' },
      { id: 'screen', label: 'หนัง / ซีรีส์', weights: { franchises: ['movie', 'series'], themes: ['movie', 'series'] }, reason: 'มาจากหนังหรือซีรีส์' },
      {
        id: 'none',
        label: 'ไม่ได้ตามเรื่องไหน',
        weights: { franchises: ['original', 'other'], categories: ['fancy'] },
        reason: 'ใส่ได้เลยโดยไม่ต้องรู้จักเรื่อง',
      },
    ],
  },
  {
    id: 'occasion',
    title: 'จะใส่ไปลุยที่ไหน?',
    options: [
      { id: 'event', label: 'งานคอส / อีเวนต์การ์ตูน', weights: { categories: ['cosplay'] }, reason: 'เหมาะกับงานคอสเพลย์' },
      { id: 'party', label: 'ปาร์ตี้ธีม / ฮาโลวีน', weights: { categories: ['fancy'], themes: ['horror', 'fantasy'] }, reason: 'เข้ากับปาร์ตี้ธีม' },
      { id: 'school', label: 'กิจกรรมโรงเรียน / ที่ทำงาน', weights: { categories: ['fancy'], themes: ['school', 'historical'] }, reason: 'ใส่ไปกิจกรรมได้ไม่เกินงาน' },
      { id: 'photo', label: 'ถ่ายรูปเก็บไว้', weights: { themes: ['fantasy', 'idol', 'historical'] }, reason: 'ถ่ายรูปออกมาสวย' },
    ],
  },
  {
    id: 'mood',
    title: 'อยากออกมาลุคไหน?',
    options: [
      { id: 'cute', label: 'น่ารัก สดใส', weights: { themes: ['idol', 'school'], colors: ['pink', 'yellow', 'white'] }, reason: 'ลุคน่ารักสดใส' },
      { id: 'cool', label: 'เท่ มั่นใจ', weights: { themes: ['sci_fi'], colors: ['black', 'red'] }, reason: 'ลุคเท่' },
      { id: 'elegant', label: 'สวยแบบในนิยาย', weights: { themes: ['fantasy', 'historical'], colors: ['white', 'purple'] }, reason: 'ลุคแฟนตาซี' },
      { id: 'dark', label: 'ลึกลับ หลอนนิด ๆ', weights: { themes: ['horror'], colors: ['black', 'purple', 'gray'] }, reason: 'ลุคลึกลับ' },
    ],
  },
  {
    id: 'color',
    title: 'ชอบสีโทนไหนเป็นพิเศษ?',
    options: [
      { id: 'dark', label: 'โทนเข้ม', hint: 'ดำ เทา ม่วง น้ำตาล', swatches: ['#181818', '#8a8a8a', '#6b3fa0', '#7a4a2a'], weights: { colors: ['black', 'gray', 'purple', 'brown'] }, reason: 'โทนสีเข้มตามที่ชอบ' },
      { id: 'soft', label: 'โทนอ่อน', hint: 'ขาว ชมพู', swatches: ['#ffffff', '#f8c8dc'], weights: { colors: ['white', 'pink'] }, reason: 'โทนสีอ่อนตามที่ชอบ' },
      {
        id: 'bright',
        label: 'สีสด',
        hint: 'แดง ส้ม เหลือง เขียว น้ำเงิน',
        swatches: ['#e03131', '#f76707', '#fcc419', '#2f9e44', '#1c7ed6'],
        weights: { colors: ['red', 'orange', 'yellow', 'green', 'blue'] },
        reason: 'สีสดตามที่ชอบ',
      },
      { id: 'any', label: 'สีไหนก็ได้', weights: {} },
    ],
  },
  {
    id: 'gender',
    title: 'อยากแปลงร่างเป็นตัวละครแบบไหน?',
    options: [
      { id: 'female', label: 'ตัวละครหญิง', weights: { gender: 'female' } },
      { id: 'male', label: 'ตัวละครชาย', weights: { gender: 'male' } },
      { id: 'any', label: 'แบบไหนก็ได้', weights: {} },
    ],
  },
  {
    id: 'budget',
    title: 'งบค่าเช่าสักเท่าไหร่ดี?',
    note: 'ดูจากราคาเริ่มต้นของชุด ยังไม่รวมมัดจำ',
    options: [
      { id: '500', label: 'ไม่เกิน ฿500', weights: { maxPrice: 500 }, reason: 'ค่าเช่าอยู่ในงบ' },
      { id: '1000', label: 'ไม่เกิน ฿1,000', weights: { maxPrice: 1000 }, reason: 'ค่าเช่าอยู่ในงบ' },
      { id: '1500', label: 'ไม่เกิน ฿1,500', weights: { maxPrice: 1500 }, reason: 'ค่าเช่าอยู่ในงบ' },
      { id: 'any', label: 'ยังไม่ได้คิดเลย', weights: {} },
    ],
  },
]

/** questionId → optionId */
export type QuizAnswers = Record<string, string>

export type QuizPick = {
  costume: CatalogCostume
  score: number
  reasons: string[]
  fitSizes: string[]
}

const POINTS = {
  franchise: 3,
  category: 2,
  theme: 2, // ต่อธีมที่ตรง (นับสูงสุด 2)
  color: 1.5, // ต่อสีที่ตรง (นับสูงสุด 2)
  genderMatch: 2,
  genderUnisex: 1,
  genderMismatch: -5, // ไม่ตัดทิ้ง เผื่อร้านมีชุดน้อย แต่แทบไม่มีทางขึ้นมาก่อนชุดที่ตรง
  inBudget: 2,
  overBudget: -4,
  fits: 3,
}

function overlap(a: string[], b: string[]) {
  return a.filter((x) => b.includes(x)).length
}

function scoreOne(c: CatalogCostume, options: QuizOption[], m: Measurements | null): QuizPick {
  let score = 0
  const reasons: string[] = []
  const addReason = (r?: string) => {
    if (r && !reasons.includes(r)) reasons.push(r)
  }

  for (const o of options) {
    const w = o.weights
    let matched = false
    if (w.franchises && c.franchiseType && w.franchises.includes(c.franchiseType)) {
      score += POINTS.franchise
      matched = true
    }
    if (w.categories && c.costumeCategory && w.categories.includes(c.costumeCategory)) {
      score += POINTS.category
      matched = true
    }
    if (w.themes) {
      const n = Math.min(overlap(w.themes, c.themeKeys), 2)
      score += n * POINTS.theme
      if (n > 0) matched = true
    }
    if (w.colors) {
      const n = Math.min(overlap(w.colors, c.colorKeys), 2)
      score += n * POINTS.color
      if (n > 0) matched = true
    }
    if (w.gender) {
      if (c.genderTag === w.gender) score += POINTS.genderMatch
      else if (c.genderTag === 'unisex' || !c.genderTag) score += POINTS.genderUnisex
      else score += POINTS.genderMismatch
    }
    if (w.maxPrice != null) {
      if (c.minPrice != null && c.minPrice <= w.maxPrice) {
        score += POINTS.inBudget
        matched = true
      } else score += POINTS.overBudget
    }
    if (matched) addReason(o.reason)
  }

  const fitSizes = fitSizesOf(c, m)
  if (fitSizes.length > 0) {
    score += POINTS.fits
    reasons.push(`ไซส์ ${fitSizes.join(', ')} พอดีกับสัดส่วนของคุณ`)
  }

  return { costume: c, score, reasons, fitSizes }
}

/**
 * เรียงชุดจากเหมาะที่สุด — ชุดแรกคือผลลัพธ์ ที่เหลือใช้กับปุ่ม "ขอชุดอื่น"
 * คะแนนเท่ากัน: รีวิวดีกว่าก่อน แล้วชุดใหม่กว่าก่อน
 */
export function rankCostumes(catalog: CatalogCostume[], answers: QuizAnswers, m: Measurements | null): QuizPick[] {
  const options = QUIZ_QUESTIONS.map((q) => q.options.find((o) => o.id === answers[q.id])).filter(
    (o): o is QuizOption => !!o,
  )
  const measured = hasBodyMeasurements(m) ? m : null

  return catalog
    .filter((c) => c.costumeCategory !== 'props_shoes' && c.rentableVariants.length > 0)
    .map((c) => scoreOne(c, options, measured))
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.costume.avgRating ?? 0) - (a.costume.avgRating ?? 0) ||
        b.costume.createdAt.localeCompare(a.costume.createdAt),
    )
}
