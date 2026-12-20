'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/utils/client'
import AdminLayout from '@/app/components/admin/AdminLayout'
import GeneralInfoCard from '@/app/components/admin/costume-form/Generalinfocard'
import TagsCard from '@/app/components/admin/costume-form/Tagscard'
import ImagesCard from '@/app/components/admin/costume-form/Imagescard'
import InclusionsCard from '@/app/components/admin/costume-form/Inclusionscard'
import SizesStockCard from '@/app/components/admin/costume-form/Sizesstockcard'
import PricingCard from '@/app/components/admin/costume-form/PricingCard'
import { FormSection } from '@/app/components/admin/costume-form/Sectioncard'
import FormProgress, { jumpTo } from '@/app/components/admin/costume-form/FormProgress'
import { firstProblem, sectionFilled, sectionProblems } from '@/app/components/admin/costume-form/formChecks'
import { DEFAULT_DEPOSIT_RETURN_HOURS } from '@/utils/customer/bookingSettings'
import { saveProductPricing, usePricingConfig, variantDepositOf } from '@/utils/rentalTiers'
import { EMPTY_FORM_DATA, type CostumeFormData } from '@/app/components/admin/costume-form/types'
import { findProductIdBySku, isPieceOpen, saveInclusionPrices } from '@/utils/saveInclusionPrices'
import { finalizeSkuPrefix, reserveSkuNumber, retagItemCodes } from '@/utils/skuPrefix'
import { saveSizeDetails } from '@/utils/sizeDefaults'

// หน้าเดียวจบ: คอลัมน์เดียวเรียงตามลำดับการกรอก (ข้อมูลชุด → รูป → ไซส์ → ราคา → ของในชุด → แท็ก)
// ข้างขวาเป็นแถบความคืบหน้า + ปุ่มบันทึก (จอเล็กเป็นแถบล่าง) · ช่องที่ต้องกรอกมี * ช่องอื่นข้ามได้
function translateSaveError(message: string) {
  if (message.includes('NOT_ADMIN')) return 'บัญชีนี้ไม่มีสิทธิ์แอดมิน'
  if (message.includes('NAME_REQUIRED')) return 'กรุณากรอกชื่อชุด'
  if (message.includes('SKU_PREFIX_REQUIRED')) return 'ยังไม่มีรหัสอ้างอิงชุด ลองกดบันทึกอีกครั้ง'
  if (message.includes('products_sku_prefix_format')) {
    return 'รหัสอ้างอิงชุดไม่ถูกต้อง (ต้องเป็น หมวด-เลขรัน-สี เช่น CP-0042-BLACK) ลองเลือกหมวดหมู่และสีใหม่'
  }
  if (message.includes('AT_LEAST_ONE_VARIANT')) return 'กรุณาเลือกอย่างน้อย 1 ไซส์'
  if (message.includes('duplicate key') && message.includes('item_code')) {
    return 'มีรหัสชุดจริงซ้ำกับที่มีอยู่แล้วในระบบ กรุณาแก้รหัสในส่วนไซส์และสต็อก'
  }
  if (message.includes('duplicate key') && message.includes('sku_prefix')) {
    return 'รหัสอ้างอิงชุดซ้ำกับชุดอื่น ลองกดบันทึกอีกครั้ง ระบบจะออกเลขใหม่ให้'
  }
  return message
}

export default function NewCostumePage() {
  const router = useRouter()
  const supabase = createClient()

  const [formData, setFormData] = useState<CostumeFormData>(EMPTY_FORM_DATA)
  const { tiers, settings: pricingSettings, error: pricingConfigError } = usePricingConfig()
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  // กดบันทึกตอนยังไม่ครบ → แสดงสิ่งที่ขาดบนการ์ดและในแถบความคืบหน้า (ก่อนหน้านั้นไม่ขึ้นแดงใส่ระหว่างกรอก)
  const [showErrors, setShowErrors] = useState(false)

  // ชุดใหม่ต้องมีต้นทุน (Step 47) — ใช้คิดว่าชุดจริงแต่ละตัวคืนทุนหรือยัง
  const problems = sectionProblems(formData, { pricingConfigError, requireCost: true })
  const errorOf = (id: keyof typeof problems) => (showErrors ? problems[id] : null)

  async function handleSave() {
    setSaveError(null)

    const first = firstProblem(problems)
    if (first) {
      setShowErrors(true)
      jumpTo(first)
      return
    }

    if (!supabase) {
      setSaveError('Supabase ยังไม่ได้ถูกตั้งค่าใน environment ของโปรเจค')
      return
    }

    setSaving(true)

    const { basicInfo: draftInfo, coverImage, images, inclusions, variants, items: draftItems } = formData

    // ขอเลขรันจากฐานข้อมูล (ไม่ซ้ำแน่นอน) แล้วใส่แทน XXXX · บันทึกไม่สำเร็จ เลขนี้จะข้ามไป ไม่เป็นไร
    const { n, error: reserveError } = await reserveSkuNumber()
    if (n === null) {
      setSaving(false)
      setSaveError(translateSaveError(reserveError ?? 'ขอเลขรันของรหัสไม่สำเร็จ'))
      return
    }
    const skuPrefix = finalizeSkuPrefix(draftInfo.skuPrefix, n)
    const basicInfo = { ...draftInfo, skuPrefix }
    const items = retagItemCodes(draftItems, draftInfo.skuPrefix, skuPrefix)

    const payload = {
      p_product: {
        sku_prefix: basicInfo.skuPrefix,
        name: basicInfo.name,
        character_name: basicInfo.characterName,
        series_name: basicInfo.seriesName,
        franchise_type: basicInfo.franchiseType,
        costume_category: basicInfo.costumeCategory,
        gender_tag: basicInfo.genderTag,
        color_tags: basicInfo.colorTags,
        theme_tags: basicInfo.themeTags,
        crossplay_friendly: basicInfo.crossplayFriendly,
        is_group_set: basicInfo.isGroupSet,
        cover_image_url: coverImage?.uploadedUrl ?? '',
      },
      p_images: images
        .filter((img) => img.uploadedUrl)
        .map((img, index) => ({ url: img.uploadedUrl, display_order: index })),
      p_inclusions: inclusions.map((inc, index) => ({
        name: inc.name,
        image_url: inc.imageUrl,
        display_order: index,
      })),
      p_variants: variants.map((v) => ({
        size: v.size,
        // ราคาเท่ากันทุกไซส์ (Step 25)
        package_price: formData.pricing.price,
        package_days: v.packageDays || 1, // เลิกใช้แล้ว (v2) ลูกค้าเลือกจำนวนวันเอง
        deposit_amount: variantDepositOf(formData.pricing, tiers),
        deposit_return_hours: DEFAULT_DEPOSIT_RETURN_HOURS, // คอลัมน์เลิกใช้แล้ว (Step 32) RPC ยังรับค่านี้อยู่
        laundry_fee: v.laundryFee || '0',
        chest_in: v.chestIn,
        waist_in: v.waistIn,
        hip_in: v.hipIn,
        length_in: v.lengthIn,
        recommended_height_min: v.recommendedHeightMin,
        recommended_height_max: v.recommendedHeightMax,
        items: items
          .filter((item) => item.variantId === v.id)
          .map((item) => ({ item_code: item.itemCode.trim() })),
      })),
    }

    const { data: created, error } = await supabase.rpc('create_costume', payload)

    if (error) {
      setSaving(false)
      setSaveError(translateSaveError(error.message))
      return
    }

    const productId = typeof created === 'string' ? created : await findProductIdBySku(basicInfo.skuPrefix)
    const followUpErrors: string[] = []

    // ประเภทไซส์ + ค่าสูงสุดของช่วง + ความยาวเท้า (Step 18) — create_costume รู้จักแค่ค่าต่ำสุด
    const sizeError = productId
      ? await saveSizeDetails(productId, basicInfo.sizeSystem, variants)
      : 'บันทึกช่วงไซส์ไม่สำเร็จ: หาชุดที่เพิ่งสร้างไม่พบ'
    if (sizeError) followUpErrors.push(sizeError)

    // ต้นทุน ค่าเช่า มัดจำกำหนดเอง (Step 25/43)
    const pricingError = productId
      ? await saveProductPricing(productId, formData.pricing)
      : 'บันทึกราคาไม่สำเร็จ: หาชุดที่เพิ่งสร้างไม่พบ'
    if (pricingError) followUpErrors.push(pricingError)

    if (inclusions.some(isPieceOpen)) {
      const priceError = productId
        ? await saveInclusionPrices(productId, inclusions)
        : 'บันทึกราคาแยกชิ้นไม่สำเร็จ: หาชุดที่เพิ่งสร้างไม่พบ'
      if (priceError) followUpErrors.push(priceError)
    }
    if (followUpErrors.length > 0) {
      // ชุดถูกสร้างแล้ว อย่าให้กดบันทึกซ้ำ (จะได้ชุดซ้ำ) → แจ้งแล้วไปหน้าคลัง ให้แก้ในหน้าแก้ไขชุด
      window.alert(`สร้างชุดแล้ว แต่${followUpErrors.join('\n')}\nแก้ได้ในหน้าแก้ไขชุด`)
    }
    setSaving(false)

    router.push('/admin/inventory')
    router.refresh()
  }

  return (
    <AdminLayout>
      <div className="mx-auto max-w-6xl px-5 pb-28 pt-8 sm:px-8 lg:pb-8">
        <div className="mb-6">
          <Link
            href="/admin/inventory"
            className="mb-2 inline-block text-sm font-medium text-gray-500 hover:text-gray-700"
          >
            ← กลับไปคลังชุด
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">เพิ่มชุดใหม่</h1>
          <p className="text-sm text-gray-500">กรอกข้อมูลแล้วกดบันทึกได้เลย ระบบจะเก็บเป็นฉบับร่างก่อน</p>
        </div>

        {saveError && (
          <p role="alert" className="mb-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">
            {saveError}
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          {/* ฟอร์มคอลัมน์เดียว เรียงตามลำดับการกรอก (ลำดับเดียวกับ FORM_SECTIONS) */}
          <div className="min-w-0 space-y-6">
            <FormSection id="info" required error={errorOf('info')}>
              <GeneralInfoCard
                value={formData.basicInfo}
                // รหัสอ้างอิงเปลี่ยน (รวมตอนเติมอัตโนมัติ) → รหัสชุดจริงที่ตั้งไว้แล้วเปลี่ยนตาม
                onChange={(basicInfo) =>
                  setFormData((f) => ({
                    ...f,
                    basicInfo,
                    items: retagItemCodes(f.items, f.basicInfo.skuPrefix, basicInfo.skuPrefix),
                  }))
                }
              />
            </FormSection>
            <FormSection id="images" required error={errorOf('images')}>
              <ImagesCard
                coverImage={formData.coverImage}
                onCoverImageChange={(coverImage) => setFormData((f) => ({ ...f, coverImage }))}
                images={formData.images}
                onImagesChange={(images) => setFormData((f) => ({ ...f, images }))}
              />
            </FormSection>
            <FormSection id="sizes" required error={errorOf('sizes')}>
              <SizesStockCard
                skuPrefix={formData.basicInfo.skuPrefix}
                sizeSystem={formData.basicInfo.sizeSystem}
                onSizeSystemChange={(sizeSystem) =>
                  setFormData((f) => ({ ...f, basicInfo: { ...f.basicInfo, sizeSystem } }))
                }
                variants={formData.variants}
                onVariantsChange={(variants) => setFormData((f) => ({ ...f, variants }))}
                items={formData.items}
                onItemsChange={(items) => setFormData((f) => ({ ...f, items }))}
              />
            </FormSection>
            <FormSection id="pricing" required error={errorOf('pricing')}>
              <PricingCard
                pricing={formData.pricing}
                onChange={(p) => setFormData((f) => ({ ...f, pricing: p }))}
                tiers={tiers}
                settings={pricingSettings}
                requireCost
                configError={pricingConfigError}
              />
            </FormSection>
            <FormSection id="inclusions" error={errorOf('inclusions')}>
              <InclusionsCard
                inclusions={formData.inclusions}
                onChange={(inclusions) => setFormData((f) => ({ ...f, inclusions }))}
              />
            </FormSection>
            <FormSection id="tags">
              <TagsCard
                value={formData.basicInfo}
                onChange={(basicInfo) => setFormData((f) => ({ ...f, basicInfo }))}
              />
            </FormSection>
          </div>

          <FormProgress
            problems={problems}
            filled={(id) => sectionFilled(formData, id)}
            showErrors={showErrors}
            saving={saving}
            saveLabel="บันทึกชุดนี้"
            onSave={handleSave}
            cancelHref="/admin/inventory"
          />
        </div>
      </div>
    </AdminLayout>
  )
}