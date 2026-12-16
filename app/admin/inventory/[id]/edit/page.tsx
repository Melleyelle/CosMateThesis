'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeftIcon, ArrowSquareOutIcon } from '@phosphor-icons/react'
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
import ItemConditionCard from '@/app/components/admin/costume-form/ItemConditionCard'
import PairingsCard from '@/app/components/admin/costume-form/PairingsCard'
import { PageHeader, secondaryButtonClass } from '@/app/components/admin/ui'
import { EMPTY_FORM_DATA, type CostumeFormData } from '@/app/components/admin/costume-form/types'
import { fetchCostumeForEdit } from '@/utils/fetchCostumeForEdit'
import { saveInclusionPrices } from '@/utils/saveInclusionPrices'
import { retagItemCodes } from '@/utils/skuPrefix'
import { saveSizeDetails } from '@/utils/sizeDefaults'

// แก้ไขชุดเดิม — ใช้การ์ดฟอร์มชุดเดียวกับหน้า "เพิ่มชุดใหม่" ทั้งหมด ต่างกันแค่:
// 1) โหลดข้อมูลเดิมมาใส่ฟอร์มก่อน (id ของไซส์/ตัวชุดเป็น id จริงจาก DB)
// 2) ตอนบันทึกจะแยกว่าอันไหน "เดิม" (มี id อยู่ในฐานข้อมูลตั้งแต่โหลดมา) กับอันไหน "ใหม่ที่เพิ่งเพิ่ม"
//    แล้วส่งไปให้ update_costume() จัดการ อัปเดต/เพิ่ม/ลบ ให้ตรงกับที่กรอกในฟอร์ม
// 3) มีการ์ด "สภาพชุดแต่ละตัว" เพิ่ม — บันทึกทันทีแยกจากฟอร์ม (admin_set_item_condition)
function translateSaveError(message: string) {
  if (message.includes('NOT_ADMIN')) return 'บัญชีนี้ไม่มีสิทธิ์แอดมิน'
  if (message.includes('PRODUCT_NOT_FOUND')) return 'ไม่พบชุดนี้ในระบบแล้ว อาจถูกลบไปก่อนหน้านี้'
  if (message.includes('NAME_REQUIRED')) return 'กรุณากรอกชื่อชุด'
  if (message.includes('SKU_PREFIX_REQUIRED')) return 'กรุณากรอกรหัสอ้างอิงชุด'
  if (message.includes('products_sku_prefix_format')) {
    return 'รหัสอ้างอิงชุดต้องเป็น ชื่อย่อ (A–Z, 0–9 ยาว 2–6 ตัว) ตามด้วยสี เช่น GANYU-BLUE'
  }
  if (message.includes('AT_LEAST_ONE_VARIANT')) return 'กรุณาเลือกอย่างน้อย 1 ไซส์'
  if (message.includes('foreign key') || message.includes('23503')) {
    return 'ไม่สามารถลบไซส์/ตัวชุดนี้ได้ เพราะมีประวัติการเช่าผูกอยู่ ถ้าไม่ใช้ตัวนั้นแล้ว ให้ตั้งสภาพเป็น "ปลดระวาง" แทนการลบ'
  }
  if (message.includes('duplicate key') && message.includes('item_code')) {
    return 'มีรหัสชุดจริงซ้ำกับที่มีอยู่แล้วในระบบ กรุณาแก้รหัสในส่วนไซส์และสต็อก'
  }
  if (message.includes('duplicate key') && message.includes('sku_prefix')) {
    return 'รหัสอ้างอิงชุด (SKU Prefix) นี้ถูกใช้แล้ว กรุณาตั้งชื่ออื่น'
  }
  return message
}

export default function EditCostumePage() {
  const params = useParams<{ id: string }>()
  const productId = params.id
  const router = useRouter()
  const supabase = createClient()

  const [formData, setFormData] = useState<CostumeFormData>(EMPTY_FORM_DATA)
  const { tiers, settings: pricingSettings, error: pricingConfigError } = usePricingConfig()
  const [originalVariantIds, setOriginalVariantIds] = useState<Set<string>>(new Set())
  const [originalItemIds, setOriginalItemIds] = useState<Set<string>>(new Set())
  // รหัสอ้างอิงที่บันทึกไว้ — รหัสรูปแบบเดิม (ไม่มีสี) ใช้ต่อได้ถ้าไม่ได้เปลี่ยน
  const [originalSku, setOriginalSku] = useState('')
  const [hadCost, setHadCost] = useState(false)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // เปลี่ยนชุดที่แก้ → กลับเป็นสถานะกำลังโหลด (ปรับ state ระหว่าง render ตามแนวทางของ React แทนการใช้ effect)
  const [loadedFor, setLoadedFor] = useState(productId)
  if (loadedFor !== productId) {
    setLoadedFor(productId)
    setLoading(true)
    setLoadError(null)
  }

  useEffect(() => {
    let cancelled = false

    fetchCostumeForEdit(productId).then(({ data, error }) => {
      if (cancelled) return
      if (error || !data) {
        setLoadError(error ?? 'ไม่พบชุดนี้ในระบบ')
      } else {
        setFormData(data)
        setOriginalVariantIds(new Set(data.variants.map((v) => v.id)))
        setOriginalItemIds(new Set(data.items.map((i) => i.id)))
        setOriginalSku(data.basicInfo.skuPrefix)
        setHadCost(data.pricing.costPrice.trim() !== '')
      }
      setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [productId])

  // กดบันทึกตอนยังไม่ครบ → แสดงสิ่งที่ขาดบนการ์ดและในแถบความคืบหน้า
  const [showErrors, setShowErrors] = useState(false)
  // รหัสรูปแบบเดิมที่ไม่ได้แก้ผ่าน · เปลี่ยนรหัสแล้วต้องเป็นรูปแบบใหม่ (ชื่อย่อ-สี) — ฐานข้อมูลก็บังคับเหมือนกัน
  // ต้นทุนที่เคยกรอกแล้วล้างไม่ได้ (Step 47) · ชุดเดิมที่ยังไม่มีต้นทุนบันทึกแบบว่างได้
  const problems = sectionProblems(formData, { originalSku, pricingConfigError, requireCost: hadCost })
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

    const { basicInfo, coverImage, images, inclusions, variants, items } = formData

    const payload = {
      p_product_id: productId,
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
      // ส่ง id เดิมไปด้วย ให้ update_costume (Step 41) แก้แถวเดิมแทนการสร้างใหม่ — id ชิ้นที่การจองอ้างอิงจะไม่เปลี่ยน
      // แถวใหม่ในฟอร์มมี id ชั่วคราวที่ไม่ตรงกับแถวไหน ฐานข้อมูลจึงสร้างแถวใหม่ให้
      p_inclusions: inclusions.map((inc, index) => ({
        id: inc.id,
        name: inc.name,
        image_url: inc.imageUrl,
        display_order: index,
      })),
      p_variants: variants.map((v) => ({
        id: originalVariantIds.has(v.id) ? v.id : null,
        size: v.size,
        // ราคาเท่ากันทุกไซส์ (Step 25)
        package_price: formData.pricing.price,
        package_days: v.packageDays || 1, // เลิกใช้แล้ว (v2) — คงค่าเดิมของไซส์ที่มีอยู่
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
          .map((item) => ({
            id: originalItemIds.has(item.id) ? item.id : null,
            item_code: item.itemCode.trim(),
          })),
      })),
    }

    const { error } = await supabase.rpc('update_costume', payload)

    if (error) {
      setSaving(false)
      setSaveError(translateSaveError(error.message))
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    const sizeError = await saveSizeDetails(productId, basicInfo.sizeSystem, variants)
    const priceError = await saveInclusionPrices(productId, inclusions)
    // ต้นทุน ค่าเช่า มัดจำกำหนดเอง (Step 25/43) — บันทึกทุกครั้งเพื่อให้ลบค่าเดิมออกได้
    const pricingError = await saveProductPricing(productId, formData.pricing)
    setSaving(false)
    const followUpError = [sizeError, priceError, pricingError].filter(Boolean).join(' · ')
    if (followUpError) {
      // ข้อมูลชุดบันทึกแล้ว กดบันทึกซ้ำได้อย่างปลอดภัย
      setSaveError(`บันทึกข้อมูลชุดแล้ว แต่${followUpError}`)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    router.push('/admin/inventory')
    router.refresh()
  }

  const backLink = (
    <Link
      href="/admin/inventory"
      className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#5B6472] transition hover:text-[#263544]"
    >
      <ArrowLeftIcon size={16} />
      คลังชุด
    </Link>
  )

  if (loading) {
    return (
      <AdminLayout>
        <div className="px-5 py-7 sm:px-8">
          <div className="h-8 w-48 animate-pulse rounded-lg bg-white" />
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="h-96 animate-pulse rounded-2xl bg-white lg:col-span-2" />
            <div className="h-96 animate-pulse rounded-2xl bg-white" />
          </div>
        </div>
      </AdminLayout>
    )
  }

  if (loadError) {
    return (
      <AdminLayout>
        <div className="px-5 py-7 sm:px-8">
          {backLink}
          <p role="alert" className="rounded-xl bg-[#FDE8E8] px-4 py-6 text-center text-sm text-[#B42318]">
            {loadError}
          </p>
        </div>
      </AdminLayout>
    )
  }

  return (
    <AdminLayout>
      <div className="px-5 pb-28 pt-7 sm:px-8 lg:pb-10">
        {backLink}
        <PageHeader
          title={formData.basicInfo.name || 'แก้ไขชุด'}
          description="แก้ข้อมูลแล้วกด “บันทึกการแก้ไข” ด้านล่าง ส่วนสภาพชุดแต่ละตัวบันทึกทันทีที่เปลี่ยน"
          actions={
            <Link href={`/costumes/${productId}`} target="_blank" className={secondaryButtonClass}>
              <ArrowSquareOutIcon size={16} />
              ดูหน้าชุดบนหน้าร้าน
            </Link>
          }
        />

        {saveError && (
          <p role="alert" className="mb-6 rounded-xl bg-[#FDE8E8] px-4 py-3 text-sm text-[#B42318]">
            {saveError}
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          {/* ฟอร์มคอลัมน์เดียว เรียงตามลำดับการกรอก (ลำดับเดียวกับ FORM_SECTIONS) */}
          <div className="min-w-0 space-y-6">
            <FormSection id="info" required error={errorOf('info')}>
              <GeneralInfoCard
                value={formData.basicInfo}
                productId={productId}
                originalSku={originalSku}
                // เปลี่ยนรหัสอ้างอิง → เปลี่ยนตามเฉพาะชุดที่เพิ่งเพิ่ม (ชุดที่บันทึกแล้วติดป้ายไปแล้ว)
                onChange={(basicInfo) =>
                  setFormData((f) => ({
                    ...f,
                    basicInfo,
                    items: retagItemCodes(f.items, f.basicInfo.skuPrefix, basicInfo.skuPrefix, (i) => !originalItemIds.has(i.id)),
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
            {/* บันทึกทันทีแยกจากฟอร์ม — วางต่อจากไซส์เพราะเป็นชุดชุดเดียวกัน */}
            <FormSection id="conditions">
              <ItemConditionCard productId={productId} />
            </FormSection>
            <FormSection id="pricing" required error={errorOf('pricing')}>
              <PricingCard
                pricing={formData.pricing}
                onChange={(p) => setFormData((f) => ({ ...f, pricing: p }))}
                tiers={tiers}
                settings={pricingSettings}
                requireCost={hadCost}
                configError={pricingConfigError}
              />
            </FormSection>
            <FormSection id="inclusions" error={errorOf('inclusions')}>
              <InclusionsCard
                excludeProductId={productId}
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
            {/* บันทึกด้วยปุ่มในการ์ดเอง (Step 45) */}
            <FormSection id="pairings">
              <PairingsCard productId={productId} />
            </FormSection>
          </div>

          <FormProgress
            problems={problems}
            filled={(id) => sectionFilled(formData, id)}
            showErrors={showErrors}
            saving={saving}
            saveLabel="บันทึกการแก้ไข"
            onSave={handleSave}
            cancelHref="/admin/inventory"
            extra={[
              { id: 'conditions', label: 'สภาพชุดแต่ละตัว', after: 'sizes' },
              { id: 'pairings', label: 'ซื้อคู่กัน', after: 'tags' },
            ]}
          />
        </div>
      </div>
    </AdminLayout>
  )
}